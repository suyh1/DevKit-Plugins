import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Window } from 'happy-dom';
import * as react from 'react';
import * as jsx from 'react/jsx-runtime';
import { descriptors } from '../scripts/descriptors.mjs';
import { buildWorkspace } from '../scripts/build-workspace.mjs';

const { createElement: h, act } = react;
const specs = await descriptors();
const noop = () => {};
const children = ({ children }) => children;
const empty = () => null;
const unavailable = async () => { throw Error('测试主机暂时不可用'); };

// Install a fresh document before loading React DOM so its event probes run in a browser.
function browser() {
  const window = new Window({ url: 'https://localhost/' });
  // Paint a noVNC cursor without opening a display or a network connection.
  window.isSecureContext = true;
  window.HTMLCanvasElement.prototype.getContext = () => ({ clearRect: noop, putImageData: noop });
  const globals = { window, IS_REACT_ACT_ENVIRONMENT: true };
  for (const key of ['document', 'location', 'localStorage', 'sessionStorage', 'HTMLElement', 'HTMLInputElement',
    'HTMLTextAreaElement', 'HTMLSelectElement', 'Element', 'Node', 'MutationObserver', 'ResizeObserver', 'CustomEvent',
    'ImageData', 'Event', 'MouseEvent', 'KeyboardEvent', 'FormData', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle'])
    globals[key] = window[key];
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  return { window, close() {
    window.close();
    for (const key of Object.keys(globals)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else delete globalThis[key];
    }
  } };
}

function bindings() {
  const library = { name: '团队知识库', section: 'knowledge', request: unavailable };
  const list = { value: [], refresh: noop, error: '' };
  return {
    react, 'react/jsx-runtime': jsx,
    './Confirmation': { useBeforeUnload: noop, useConfirmation: () => async () => false },
    './useInputSeed': { useInputSeed: noop },
    './useDirectoryDetail': { useDirectoryDetail: () => ({ open: noop, reset: noop, returnToList: noop }) },
    './useNarrowWorkspace': { useNarrowWorkspace: () => false },
    './catalog': { workspaceModules: [] },
    './ops-api': { opsRequest: unavailable, isOpsDesktop: () => false },
    './git-api': { gitRequest: unavailable, useGitRead: () => ({ loading: false }) },
    './knowledge-api': { DocumentSectionContext: react.createContext('knowledge'), useDocumentLibrary: () => library, templates: [] },
    './workspace-links': { useWorkspaceResource: noop, ResourceLink: empty, workspaceHash: () => '#' },
    './tool-card-motion': { useCardLight: noop },
    './Motion': { MotionButton: ({ busy, outcome, trackBusy, ...props }) => h('button', props) },
    './TextControl': { TextInput: 'input', TextArea: 'textarea' },
    './OpsEditor': { OpsEditor: children, EditorAction: children, EditorTextArea: 'textarea', EditorInput: 'input' },
    './project-components': { Field: children, Modal: children, ModalCancel: empty, OptionalPanel: children,
      ModalForm: ({ children, footer, ...props }) => h('form', props, children, footer) },
    './SegmentedControl': { default: ({ options, onChange }) => options.map(({ value, label }) =>
      h('button', { key: value, onClick: () => onChange(value) }, label)) },
    './Skeleton': { default: ({ label }) => label },
    './FloatingDetails': { default: children },
    './ToastStack': { ToastStack: empty },
    './related-workspaces': { RelatedLink: children, useWorkspaceGuard: () => () => true, workspaceRestriction: noop },
    './SessionDock': { DockButton: empty, DockTools: children, SessionDock: children, SessionToolGroup: children, SessionTools: children },
    './SessionClipboard': { default: empty },
    './collab-api': { collab: unavailable, useCollabList: () => list, useLive: () => list, useOperation: () => ({ run: noop, clear: noop }) },
    './workspace-remote': { remoteAccess: noop, remoteRequest: unavailable, remoteResponse: unavailable },
    './lan-api': { lanRequest: unavailable },
    './remote-clipboard': { bindRemoteClipboard: () => ({ dispose: noop, reset: noop }) },
  };
}

const bundles = new Map();
async function bundle(spec) {
  if (spec.capability === 'workspace-ui-v1') return (await buildWorkspace(spec))['ui.js'];
  if (spec.id === 'project-archive') {
    const { buildPlugin } = await import('../plugins/project-archive/build.mjs');
    return (await buildPlugin())['ui.js'];
  }
  if (spec.id === 'project-todos') {
    const { buildTodoPlugin } = await import('../plugins/project-todos/build.mjs');
    const out = await mkdtemp(path.join(tmpdir(), 'devkit-todo-render-'));
    try {
      await buildTodoPlugin(out);
      return await readFile(path.join(out, 'ui.js'));
    } finally { await rm(out, { recursive: true, force: true }); }
  }
  throw Error('Missing workspace render fixture: ' + spec.id);
}

async function component(spec, name, overrides) {
  const host = { ...bindings(), 'react-dom': await import('react-dom') };
  const mod = await import('data:text/javascript;base64,' + Buffer.from(bundles.get(spec.id)).toString('base64'));
  for (const [key, replacements] of Object.entries(overrides)) host[key] = { ...host[key], ...replacements };
  if (spec.capability !== 'workspace-ui-v1') {
    return mod.createWorkspace(react, jsx, {
      ...host['./Confirmation'], ...host['./project-components'], ...host['./workspace-links'],
      ...host['./related-workspaces'], ...host['./workspace-remote'],
      Skeleton: host['./Skeleton'].default, SegmentedControl: host['./SegmentedControl'].default,
      useWorkspaceFeedback: () => noop, useRelatedCreation: () => noop, ...overrides.legacy,
    });
  }
  for (const key of mod.bindings) host[key] ??= {};
  const panels = await mod.createWorkspace(host);
  return panels[name || spec.components[0]];
}

// Exercise the built package, including its actual React hooks. External effects use host doubles.
export async function mountWorkspace(t, id, props = {}, overrides = {}, name) {
  const spec = specs.find(item => item.id === id);
  if (!bundles.has(spec.id)) {
    // Vite sets NODE_ENV during legacy builds. React and its renderer must
    // see the same mode, including when these tests run in isolation.
    const mode = process.env.NODE_ENV;
    try { bundles.set(spec.id, await bundle(spec)); }
    finally {
      if (mode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = mode;
    }
  }
  const { window, close } = browser();
  const container = window.document.body.appendChild(window.document.createElement('main'));
  let root;
  async function unmount() {
    if (!root) return;
    await act(async () => root.unmount());
    root = undefined;
  }
  t.after(async () => { try { await unmount(); } finally { close(); } });
  const { createRoot } = await import('react-dom/client');
  const Panel = await component(spec, name, overrides);
  assert.equal(typeof Panel, 'function');
  root = createRoot(container);
  let current = { active: true, ...props };
  async function render(next = {}) {
    current = { ...current, ...next };
    await act(async () => root.render(h(Panel, current)));
  }
  await render();
  return { container, window, render, unmount };
}
