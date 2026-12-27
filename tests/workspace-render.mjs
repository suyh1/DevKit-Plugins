import contract from '../scripts/workspace-exports.json' with { type: 'json' };
import assert from 'node:assert/strict';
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
  // Happy DOM does not have a top layer. Exercise the menu's actual toggle and focus handlers.
  if (!window.HTMLElement.prototype.showPopover) {
    const prototype = window.HTMLElement.prototype;
    const nativeMatches = prototype.matches;
    const open = new WeakSet();
    prototype.matches = function (selector) {
      return selector === ':popover-open' ? open.has(this) : nativeMatches.call(this, selector);
    };
    prototype.showPopover = function () {
      open.add(this);
      this.dispatchEvent(new window.Event('toggle'));
    };
    prototype.hidePopover = function () {
      open.delete(this);
      this.dispatchEvent(new window.Event('toggle'));
    };
  }
  const globals = { window, IS_REACT_ACT_ENVIRONMENT: true };
  for (const key of ['document', 'location', 'innerWidth', 'innerHeight', 'localStorage', 'sessionStorage', 'HTMLElement', 'HTMLInputElement',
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
  const list = { value: [], refresh: noop, error: '' };
  // Match the React surface of Workspace V1, including in component tests.
  return {
    react: Object.fromEntries(contract.react.map(key => [key, react[key]])), 'react/jsx-runtime': jsx,
    'devkit:v1/Confirmation': { useBeforeUnload: noop, useConfirmation: () => async () => false },
    'devkit:v1/useInputSeed': { useInputSeed: noop },
    'devkit:v1/useDirectoryDetail': { useDirectoryDetail: () => ({ open: noop, reset: noop, returnToList: noop }) },
    'devkit:v1/useNarrowWorkspace': { useNarrowWorkspace: () => false },
    'devkit:v1/tools': { tools: [] },
    'devkit:v1/catalog': { workspaceModules: [] },
    'devkit:v1/operations': { opsRequest: unavailable, isOpsDesktop: () => false },
    'devkit:v1/PathSummary': { pathSuffix: path => path.split(/[\\/]/).filter(Boolean).slice(-2).join('/') },
    'devkit:v1/clipboard': { copyText: unavailable },
    'devkit:v1/navigation': { useWorkspaceResource: noop, ResourceLink: empty, workspaceHash: () => '#' },
    'devkit:v1/card': { useCardLight: noop },
    'devkit:v1/Motion': { MotionButton: ({ busy, outcome, trackBusy, ...props }) => h('button', props) },
    'devkit:v1/TextControl': {
      TextInput: ({ embedded, ...props }) => h('input', props),
      TextArea: ({ embedded, ...props }) => h('textarea', props),
    },
    'devkit:v1/OpsEditor': { OpsEditor: children, EditorAction: children, EditorTextArea: 'textarea', EditorInput: 'input' },
    'devkit:v1/forms': { Field: children, Modal: children, ModalCancel: empty, OptionalPanel: children,
      ModalForm: ({ children, footer, ...props }) => h('form', props, children, footer) },
    'devkit:v1/SegmentedControl': { default: ({ options, onChange }) => options.map(({ value, label }) =>
      h('button', { key: value, onClick: () => onChange(value) }, label)) },
    'devkit:v1/Skeleton': { default: ({ label }) => label },
    'devkit:v1/FloatingDetails': { default: children },
    'devkit:v1/ToastStack': { ToastStack: empty },
    'devkit:v1/related': { useWorkspaceFeedback: () => noop, useRelatedCreation: () => noop, RelatedLink: children, useWorkspaceGuard: () => () => true, workspaceRestriction: noop },
    'devkit:v1/SessionDock': { DockButton: empty, DockTools: children, SessionDock: children, SessionToolGroup: children, SessionTools: children },
    'devkit:v1/collaboration': { isCollabDesktop: () => false, collab: unavailable, useCollabList: () => list, useLive: () => list, useOperation: () => ({ run: noop, clear: noop }) },
    'devkit:v1/remote': { workspaceUrl: (page, action) => '/api/' + page + '/' + action, remoteAccess: noop, remoteRequest: unavailable, remoteResponse: unavailable },
    'devkit:v1/connections': { lanRequest: unavailable, hasDesktopConnections: () => false, desktopPlatform: noop },
  };
}

const bundles = new Map();
async function bundle(spec) {
  if (spec.components) return (await buildWorkspace(spec))['ui.js'];
  const { buildPlugin } = await import('../plugins/' + spec.id + '/build.mjs');
  return (await buildPlugin())['ui.js'];
}

async function component(spec, name, overrides) {
  const host = { ...bindings(), 'react-dom': await import('react-dom') };
  const mod = await import('data:text/javascript;base64,' + Buffer.from(bundles.get(spec.id)).toString('base64'));
  for (const [key, replacements] of Object.entries(overrides)) host[key] = { ...host[key], ...replacements };
  for (const key of mod.bindings) host[key] ??= {};
  const panels = await mod.createWorkspace(host);
  return spec.components ? panels[name || spec.components[0]] : Object.values(panels)[0];
}

// Exercise the built package, including its actual React hooks. External effects use host doubles.
export async function mountWorkspace(t, id, props = {}, overrides = {}, name) {
  const spec = specs.find(item => item.id === id);
  if (!bundles.has(spec.id)) {
    // Vite sets NODE_ENV during package builds. React and its renderer must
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
