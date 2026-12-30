import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

async function workspace(t, id, props, request, confirm = async () => false) {
  const calls = [];
  const submit = async (page, action, payload) => {
    assert.equal(page, id);
    calls.push(action);
    if (action === 'browse-host-path') {
      assert.equal(payload.directory, '/host');
      assert.equal(payload.kind, 'directory');
      return { directory: '/host/projects' };
    }
    return request(action, payload);
  };
  const view = await mountWorkspace(t, id, { portal: true, ...props }, {
    'devkit:v1/remote': {
      remoteAccess: () => ({ visitor: 'user', remoteAdmin: true }),
      remoteRequest: submit,
    },
    'devkit:v1/operations': { opsRequest: submit },
    'devkit:v1/Confirmation': { useConfirmation: () => confirm },
    'devkit:v1/forms': { Modal: ({ children, footer }) => h('section', {}, children, footer) },
    'devkit:v1/HostPathPicker': {
      default: ({ request, select }) => h('button', {
        type: 'button', onClick: async () => select((await request('/host')).directory),
      }, '选择当前目录'),
    },
  });
  const button = (label) => [...view.container.querySelectorAll('button')]
    .find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label);
  const click = (label) => act(async () => {
    const target = button(label);
    assert.ok(target && !target.disabled, label);
    target.click();
  });
  return { ...view, button, click, calls };
}

test('a remote Git manager confirms each sharing change and cannot edit visitor policies', async t => {
  let list = [];
  const prompts = [];
  let approved = false;
  const { click, button, container, render, calls } = await workspace(t, 'git', { edit: true },
    async (action, payload) => {
      if (action === 'list') return list;
      if (action === 'register') {
        assert.equal(payload.root, '/host/projects');
        list = [{ id: 'a', root: payload.root, name: 'sample', published: false,
          sharing: { default: 'history', exceptions: ['edit'] }, access: { edit: true, worktree: true } }];
        return list;
      }
      if (action === 'remove' || action === 'publish') {
        list = action === 'remove' ? [] : [{ ...list[0], published: payload.published }];
        return list;
      }
      if (action === 'state') return {
        worktree: true, branch: 'main', revision: 'v1', head: '', files: [], commits: [], references: [], remotes: [],
      };
      assert.fail(action);
    }, async (prompt) => { prompts.push(prompt); return approved; });
  assert.ok(button('克隆仓库'));
  await click('登记仓库');
  await click('选择当前目录');
  assert.match(container.textContent, /未发布/);
  assert.ok(button('移除登记'));
  assert.ok(button('发布到网页') && !button('仓库访问权限'));
  assert.ok(calls.includes('register') && calls.includes('browse-host-path') && !calls.includes('choose'));
  await click('发布到网页');
  assert.equal(prompts[0].context, '/host/projects');
  assert.match(prompts[0].detail, /仅提交历史/);
  assert.match(prompts[0].detail, /工作区读写 1 人/);
  assert.ok(!calls.includes('publish'));
  approved = true;
  await click('发布到网页');
  await click('撤下共享');
  await click('发布到网页');
  await click('移除登记');
  assert.match(prompts.at(-1).detail, /失去.*共享访问/);
  assert.deepEqual(calls.filter(a => ['remove','publish'].includes(a)), ['publish','publish','publish','remove']);
  assert.equal(list.length, 0);
  await render({ edit: false });
  assert.ok(!button('登记仓库') && !button('克隆仓库'));
});

test('batch editor selects a personal host directory and scans without writing Git configuration', async t => {
  let roots = [];
  const { click, container, calls } = await workspace(t, 'git-remote-batch', { canModify: true },
    async (action, payload) => {
      if (action === 'get') return { roots, history: [], targets: [], rules: [] };
      if (action === 'add-root') {
        assert.equal(payload.path, '/host/projects');
        roots = [{ id: 'personal', personal: true, name: payload.path }];
        return 'personal';
      }
      if (action === 'scan') {
        assert.equal(payload.root, 'personal');
        return { rows: [] };
      }
      assert.fail(action);
    });
  await click('选择目录');
  await click('选择当前目录');
  assert.match(container.textContent, /个人 · /);
  assert.deepEqual(calls, ['get', 'browse-host-path', 'add-root', 'get', 'scan']);
});

test('the archive web manager selects host input and output folders without a desktop chooser', async t => {
  const { click, container, calls, window } = await workspace(t, 'project-archive',
    { access: { create: true, download: true }, recovery: {} },
    async (action, payload) => {
      if (action === 'get') return { jobs: [], presets: [], roots: [], hosts: [] };
      if (action === 'add-root') {
        assert.equal(payload.path, '/host/projects');
        return {
          id: 'personal', personal: true, label: 'projects', host: '共享主机',
          mode: 'local', hostId: '', platform: 'linux', path: payload.path,
        };
      }
      if (action === 'browse') return ['src'];
      assert.fail(action);
    });
  await click('选择主机目录');
  await click('浏览项目目录');
  await click('选择当前目录');
  const form = container.querySelector('.ar-create-form');
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(container.querySelector('.ar-project-path').textContent, '/host/projects');
  await click('下一步：打包设置');
  await click('浏览成品保存目录（可选）');
  await click('选择当前目录');
  assert.equal(container.querySelector('.ar-path-controls input').value, '/host/projects');
  assert.deepEqual(calls, ['get', 'browse-host-path', 'add-root', 'browse', 'browse-host-path']);
});
