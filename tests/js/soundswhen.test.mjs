// Tests for when the sounds play (src/Termilly.Desktop/wwwroot/js/sounds.js): always, or only while the terminal, its
// workspace or Termilly isn't in focus (Settings › Notifications › Sounds).
// Run with: node --test tests/js/soundswhen.test.mjs
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load: every element is a stand-in that takes any call.
/** @returns {any} */
const stub = () => new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : stub()),
  apply: () => stub(),
  set: () => true,
});
let fromHost = /** @type {(text: string) => void} */ (() => {});
globalThis.window = /** @type {any} */ ({
  addEventListener() {},
  external: { receiveMessage: (/** @type {(text: string) => void} */ fn) => { fromHost = fn; }, sendMessage() {} },
});
globalThis.document = /** @type {any} */ ({ documentElement: stub(), body: stub(), addEventListener() {}, querySelector: stub, querySelectorAll: () => [],
  getElementById: stub, createElement: stub, hasFocus: () => true, defaultView: globalThis.window });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
globalThis.matchMedia = stub;
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 0;
/** The sounds played, by file. @type {string[]} */
const played = [];
globalThis.Audio = /** @type {any} */ (class { constructor(/** @type {string} */ src) { this.src = src; } play() { played.push(this.src); return Promise.resolve(); } });
// Fake timers, the clock too: the first quiet moments after start pass at once.
mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });

await import('../../src/Termilly.Desktop/wwwroot/js/sounds.js');
const { state, emit, agentChanged, EVENTS, NODE } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { AGENT_STATE, SETTING_VALUES } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { HOST } = await import('../../src/Termilly.Desktop/wwwroot/js/protocol.js');
const { onHost } = await import('../../src/Termilly.Desktop/wwwroot/js/host.js');
const { setWindowState } = await import('../../src/Termilly.Desktop/wwwroot/js/windowshown.js');

onHost(HOST.windowState, m => setWindowState(m));

const { soundWhen, centerWhen, sound } = SETTING_VALUES;
const WS = 'w1';
const OTHER_WS = 'w2';
/** After the quiet moments at start. */
const PAST_START_MS = 10000;
mock.timers.tick(PAST_START_MS);
let at = 0;

/** @param {string} id */
const tab = id => /** @type {any} */ (state.tabs.get(id));
/** @param {string} when one of soundWhen */
function playWhen(when) {
  state.settings.notifications.soundWhen = when;
  emit(EVENTS.settings);
}
const leaveWindow = () => fromHost(JSON.stringify({ type: HOST.windowState, minimized: false, active: false, maximized: false }));

beforeEach(() => {
  const group = { kind: NODE.tabs, items: [{ kind: NODE.leaf, tabId: 't1' }, { kind: NODE.leaf, tabId: 't2' }], active: 't1' };
  state.workspaces = /** @type {any} */ ([{ id: WS, name: 'Work', root: group, focusId: 't1' }, { id: OTHER_WS, name: 'Other', root: { kind: NODE.leaf, tabId: 't3' }, focusId: 't3' }]);
  state.activeId = WS;
  state.tabs = new Map([['t1', WS], ['t2', WS], ['t3', OTHER_WS]].map(([id, wsId]) => [id, /** @type {any} */ ({ id, wsId, name: id })]));
  state.settings.notifications.soundNeedsInput = sound.ping1;
  fromHost(JSON.stringify({ type: HOST.windowState, minimized: false, active: true, maximized: false }));
});

/** Which terminals ping when their agent needs the user: the one in focus, its neighbour, one in another workspace. */
function pingsFrom() {
  return ['t1', 't2', 't3'].filter(id => {
    const before = played.length;
    tab(id).agent = { state: AGENT_STATE.needsInput, at: ++at };
    agentChanged(tab(id));
    return played.length > before;
  });
}

test('until told otherwise, the sounds play while the workspace isn’t in focus, as before the setting', () => {
  assert.equal(soundWhen.default, centerWhen.workspace);
  playWhen(soundWhen.default);
  assert.deepEqual(pingsFrom(), ['t3']);
});

test('by default a hidden terminal, or one in a window of its own that isn’t in focus, still pings, as before', () => {
  playWhen(soundWhen.default);
  tab('t1').setAside = 1;
  Object.assign(tab('t2'), { detached: true, view: { el: { ownerDocument: { hasFocus: () => false } } } });
  assert.deepEqual(pingsFrom(), ['t1', 't2', 't3']);
});

test('Always: every terminal pings, the one in focus too', () => {
  playWhen(centerWhen.always);
  assert.deepEqual(pingsFrom(), ['t1', 't2', 't3']);
});

test('When the terminal isn’t in focus: only the one in focus stays quiet', () => {
  playWhen(centerWhen.terminal);
  assert.deepEqual(pingsFrom(), ['t2', 't3']);
});

test('When Termilly isn’t in focus: quiet until it’s left', () => {
  playWhen(centerWhen.app);
  assert.deepEqual(pingsFrom(), []);
  leaveWindow();
  assert.deepEqual(pingsFrom(), ['t1', 't2', 't3']);
});

test('a terminal that always sends notifications still goes by the sound setting', () => {
  tab('t1').alwaysNotify = true;
  playWhen(centerWhen.workspace);
  assert.deepEqual(pingsFrom(), ['t3']);
});

test('a terminal that allows everything never pings', () => {
  tab('t1').allowEverything = true;
  playWhen(centerWhen.always);
  assert.deepEqual(pingsFrom(), ['t2', 't3']);
});
