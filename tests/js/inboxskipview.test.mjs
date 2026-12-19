// Tests for when the notification center itself takes a terminal's news (src/Termilly.Desktop/wwwroot/js/inbox.js): what
// counts as in focus, and that a request left unanswered comes in once the user leaves.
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
  getElementById: stub, createElement: stub, hasFocus: () => pageFocused, defaultView: globalThis.window });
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
const { AGENT_STATE, SETTING_VALUES } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { HOST } = await import('../../src/Termilly.Desktop/wwwroot/js/protocol.js');
const { onHost } = await import('../../src/Termilly.Desktop/wwwroot/js/host.js');
const { setWindowState } = await import('../../src/Termilly.Desktop/wwwroot/js/windowshown.js');

// As main.js notes the window's state: after the center's own handler, which must read the new state all the same.
onHost(HOST.windowState, m => setWindowState(m));

const { centerWhen } = SETTING_VALUES;
const WS = 'w1';
const OTHER_WS = 'w2';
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
/** @param {string} when one of centerWhen */
function takeWhen(when) {
  state.settings.notifications.centerWhen = when;
  emit(EVENTS.settings);
}
/** The focus has had the time to move to another of Termilly's windows. */
const FOCUS_MOVED_MS = 1000;
const settle = () => mock.timers.tick(FOCUS_MOVED_MS);
const leaveWindow = () => fromHost(JSON.stringify({ type: HOST.windowState, minimized: false, active: false, maximized: false }));
/** Puts a terminal in a window of its own. @param {string} id @param {() => boolean} hasFocus */
const detach = (id, hasFocus) => Object.assign(tab(id), { detached: true, view: { el: { ownerDocument: { hasFocus } } } });

beforeEach(() => {
  clear(null);
  pageFocused = true;
  setFront(null);
  group.active = 't1';
  state.workspaces = /** @type {any} */ ([{ id: WS, name: 'Work', root: group, focusId: 't1' }, { id: OTHER_WS, name: 'Other', root: { kind: NODE.leaf, tabId: 't3' }, focusId: 't3' }]);
  state.activeId = WS;
  state.tabs = new Map([['t1', WS], ['t2', WS], ['t3', OTHER_WS]].map(([id, wsId]) => [id, /** @type {any} */ ({ id, wsId, name: id })]));
  fromHost(JSON.stringify({ type: HOST.windowState, minimized: false, active: true, maximized: false }));
  takeWhen(centerWhen.terminal);
});

/** Which of the terminals' finishes come in: the one in focus, its neighbour, one in another workspace. */
function finishesIn() {
  return ['t1', 't2', 't3'].filter(id => {
    agentSays(id, AGENT_STATE.done);
    return inCenter(id);
  });
}

test('Always: everything comes in', () => {
  takeWhen(centerWhen.always);
  assert.deepEqual(finishesIn(), ['t1', 't2', 't3']);
});

test('When the terminal isn’t in focus: only the one in focus stays out', () => {
  assert.deepEqual(finishesIn(), ['t2', 't3']);
});

test('When the workspace isn’t in focus: only other workspaces come in', () => {
  takeWhen(centerWhen.workspace);
  assert.deepEqual(finishesIn(), ['t3']);
});

test('When Termilly isn’t in focus: nothing comes in until it’s left', () => {
  takeWhen(centerWhen.app);
  assert.deepEqual(finishesIn(), []);
  leaveWindow();
  assert.deepEqual(finishesIn(), ['t1', 't2', 't3']);
});

test('a terminal that always sends notifications comes in whatever is in focus', () => {
  tab('t1').alwaysNotify = true;
  for (const when of centerWhen.all) {
    takeWhen(when);
    agentSays('t1', AGENT_STATE.done);
    assert.equal(inCenter('t1'), true, when);
  }
});

test('a terminal in a window of its own is in focus with that window, and so is its workspace', () => {
  let focused = true;
  detach('t2', () => focused);
  leaveWindow();
  assert.deepEqual(finishesIn(), ['t1', 't3']);
  takeWhen(centerWhen.workspace);
  assert.deepEqual(finishesIn(), ['t3']);
  focused = false;
  assert.deepEqual(finishesIn(), ['t1', 't2', 't3']);
});

test('a hidden terminal is never the one in focus, even as the one its workspace had', () => {
  tab('t1').setAside = 1;
  agentSays('t1', AGENT_STATE.done);
  assert.equal(inCenter('t1'), true);
});

test('an unanswered request comes in when another terminal is focused', () => {
  agentSays('t1', AGENT_STATE.needsInput);
  assert.equal(inCenter('t1'), false);
  state.workspaces[0].focusId = 't2';
  emit(EVENTS.focus, tab('t2'));
  assert.equal(inCenter('t1'), true);
});

test('an unanswered request comes in when another workspace is shown', () => {
  takeWhen(centerWhen.workspace);
  agentSays('t1', AGENT_STATE.needsInput);
  assert.equal(inCenter('t1'), false);
  state.activeId = OTHER_WS;
  emit(EVENTS.workspaces);
  assert.equal(inCenter('t1'), true);
});

for (const when of [centerWhen.terminal, centerWhen.workspace, centerWhen.app]) {
  test(`an unanswered request comes in when the window is left (${when})`, () => {
    takeWhen(when);
    agentSays('t1', AGENT_STATE.needsInput);
    leaveWindow();
    settle();
    assert.equal(inCenter('t1'), true);
  });
}

test('an unanswered request comes in when the page loses focus', () => {
  agentSays('t1', AGENT_STATE.needsInput);
  pageFocused = false;
  for (const fn of listeners.blur ?? []) fn();
  settle();
  assert.equal(inCenter('t1'), true);
});

test("an unanswered request comes in when a team run's page covers the workspace", () => {
  agentSays('t1', AGENT_STATE.needsInput);
  setFront({ focus() {}, leave() {} });
  emit(EVENTS.teamPage);
  assert.equal(inCenter('t1'), true);
});

test('a finish kept out stays out when the setting is changed', () => {
  agentSays('t1', AGENT_STATE.done);
  takeWhen(centerWhen.always);
  assert.equal(inCenter('t1'), false);
  agentSays('t1', AGENT_STATE.error);
  assert.equal(inCenter('t1'), true);
});
