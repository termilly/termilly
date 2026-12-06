// Tests for Skip terminals in view in the notification center itself (src/Termilly.Desktop/wwwroot/js/inbox.js): which
// terminals count as on screen, and that a request left unanswered comes in once its terminal isn't.
// Run with: node --test tests/js/inboxskipview.test.mjs
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load: every element is a stand-in that takes any call.
/** @returns {any} */
const stub = () => new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : stub()),
  apply: () => stub(),
  set: () => true,
});
/** The page's own listeners (blur), and the host's messages coming in. */
const listeners = /** @type {Record<string, (() => void)[]>} */ ({});
let fromHost = /** @type {(text: string) => void} */ (() => {});
let pageFocused = true;
globalThis.window = /** @type {any} */ ({
  addEventListener: (/** @type {string} */ type, /** @type {() => void} */ fn) => (listeners[type] ??= []).push(fn),
  external: { receiveMessage: (/** @type {(text: string) => void} */ fn) => { fromHost = fn; }, sendMessage() {} },
});
globalThis.document = /** @type {any} */ ({ documentElement: stub(), body: stub(), addEventListener() {}, querySelector: stub, querySelectorAll: () => [],
  getElementById: stub, createElement: stub, hasFocus: () => pageFocused });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
globalThis.matchMedia = stub;
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 0;
// Fake timers: the modules' own intervals don't keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const { allNotes, clear } = await import('../../src/Termilly.Desktop/wwwroot/js/inbox.js');
const { state, emit, agentChanged, EVENTS, NODE } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { setFront } = await import('../../src/Termilly.Desktop/wwwroot/js/panes.js');
const { AGENT_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { HOST } = await import('../../src/Termilly.Desktop/wwwroot/js/protocol.js');
const { onHost } = await import('../../src/Termilly.Desktop/wwwroot/js/host.js');
const { setWindowState } = await import('../../src/Termilly.Desktop/wwwroot/js/windowshown.js');

// As main.js notes the window's state: after the center's own handler, which must read the new state all the same.
onHost(HOST.windowState, m => setWindowState(m));

const WS = 'w1';
/** Two terminals in one tab group of the active workspace; the group shows t1. */
const group = { kind: NODE.tabs, items: [{ kind: NODE.leaf, tabId: 't1' }, { kind: NODE.leaf, tabId: 't2' }], active: 't1' };
let at = 0;

/** @param {string} id */
const tab = id => /** @type {any} */ (state.tabs.get(id));
/** @param {string} id @param {string} agentState */
function agentSays(id, agentState) {
  tab(id).agent = { state: agentState, at: ++at };
  agentChanged(tab(id));
}
/** Whether the center holds what a terminal's agent says now. @param {string} id */
const inCenter = id => allNotes().notes.some(n => n.key === `${id}:${tab(id).agent.state}:${tab(id).agent.at}`);
/** @param {boolean} on */
function skipInView(on) {
  state.settings.notifications.skipInView = on;
  emit(EVENTS.settings);
}
const settle = () => new Promise(resolve => queueMicrotask(() => resolve(undefined)));

beforeEach(() => {
  clear(null);
  pageFocused = true;
  setFront(null);
  group.active = 't1';
  state.workspaces = /** @type {any} */ ([{ id: WS, name: 'Work', root: group, focusId: 't1' }]);
  state.activeId = WS;
  state.tabs = new Map(['t1', 't2'].map(id => [id, /** @type {any} */ ({ id, wsId: WS, name: id })]));
  fromHost(JSON.stringify({ type: HOST.windowState, minimized: false, active: true, maximized: false }));
  skipInView(true);
});

test('news from the tab its group shows stays out', () => {
  agentSays('t1', AGENT_STATE.done);
  assert.equal(inCenter('t1'), false);
  agentSays('t1', AGENT_STATE.needsInput);
  assert.equal(inCenter('t1'), false);
});

test('a hidden tab in the active workspace: its finish, its error and its request come in', () => {
  agentSays('t2', AGENT_STATE.done);
  assert.equal(inCenter('t2'), true);
  agentSays('t2', AGENT_STATE.error);
  assert.equal(inCenter('t2'), true);
  agentSays('t2', AGENT_STATE.needsInput);
  assert.equal(inCenter('t2'), true);
});

test('an unanswered request comes in when another tab is shown', () => {
  agentSays('t1', AGENT_STATE.needsInput);
  group.active = 't2';
  emit(EVENTS.focus, tab('t2'));
  assert.equal(inCenter('t1'), true);
});

test('an unanswered request comes in when the window is left', async () => {
  agentSays('t1', AGENT_STATE.needsInput);
  fromHost(JSON.stringify({ type: HOST.windowState, minimized: false, active: false, maximized: false }));
  await settle();
  assert.equal(inCenter('t1'), true);
});

test('an unanswered request comes in when the page loses focus', async () => {
  agentSays('t1', AGENT_STATE.needsInput);
  pageFocused = false;
  for (const fn of listeners.blur ?? []) fn();
  await settle();
  assert.equal(inCenter('t1'), true);
});

test("an unanswered request comes in when a team run's page covers the workspace", () => {
  agentSays('t1', AGENT_STATE.needsInput);
  setFront({ focus() {}, leave() {} });
  emit(EVENTS.teamPage);
  assert.equal(inCenter('t1'), true);
});

test('a finish kept out stays out when the setting is turned off', () => {
  agentSays('t1', AGENT_STATE.done);
  skipInView(false);
  assert.equal(inCenter('t1'), false);
  agentSays('t1', AGENT_STATE.error);
  assert.equal(inCenter('t1'), true);
});
