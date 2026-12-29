// Tests for finishes that aren't news yet (src/Termilly.Desktop/wwwroot/js/newsheld.js, agentnews.js): an agent that still
// waits for its background work or its workers, or that a worker reports to, goes on by itself. The notification center,
// the desktop, the phones and the sounds hear of it once nothing goes on.
// Run with: node --test tests/js/newsheld.test.mjs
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
/** What the page sent the host. @type {any[]} */
let sent = [];
globalThis.window = /** @type {any} */ ({
  addEventListener() {},
  external: { receiveMessage: (/** @type {(text: string) => void} */ fn) => { fromHost = fn; }, sendMessage: (/** @type {string} */ text) => { sent.push(JSON.parse(text)); } },
});
globalThis.document = /** @type {any} */ ({ documentElement: stub(), body: stub(), addEventListener() {}, querySelector: stub, querySelectorAll: () => [],
  getElementById: stub, createElement: stub, hasFocus: () => true, defaultView: globalThis.window });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
globalThis.matchMedia = stub;
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 0;
/** @type {string[]} */
const played = [];
globalThis.Audio = /** @type {any} */ (class { constructor(/** @type {string} */ src) { this.src = src; } play() { played.push(this.src); return Promise.resolve(); } });
mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { allNotes, clear } = await import(`${js}inbox.js`);
await import(`${js}notify.js`);
await import(`${js}sounds.js`);
await import(`${js}backgroundtasks.js`);
await import(`${js}agentnews.js`);
const { state, on, emit, agentChanged, EVENTS } = await import(`${js}store.js`);
const { AGENT_STATE, TASK_STATE, SETTING_VALUES } = await import(`${js}constants.js`);
const { GOES_ON_MS } = await import(`${js}newsheld.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);

const QUIET_START_MS = 10_000;
mock.timers.tick(QUIET_START_MS);
/** Who else hears of an agent's change. @type {(tab: any) => void} */
let onAgent = () => {};
on(EVENTS.agent, (/** @type {any} */ tab) => onAgent(tab));
/** Its reports, so each finish has a time of its own. */
let at = 0;

/** A terminal out of sight, in another workspace. @param {string} id @param {object} [extra] */
function open(id, extra = {}) {
  const tab = /** @type {any} */ ({ id, wsId: 'w2', name: id, ...extra });
  state.tabs.set(id, tab);
  return tab;
}
/** @param {any} tab @param {string} agentState @param {string} [message] */
function says(tab, agentState, message) {
  tab.agent = { state: agentState, source: 'hooks', kind: 'claude', at: ++at, message };
  agentChanged(tab);
}
/** @param {any} tab @param {string} taskState */
const task = (tab, taskState) => fromHost(JSON.stringify({ type: HOST.agentTasks, id: tab.id, tasks: [{ id: 'k', state: taskState, startedAt: 1 }] }));
/** @param {any} tab @param {string} workerState */
function workerIs(tab, workerState) {
  tab.worker = { ...tab.worker, state: workerState };
  emit(EVENTS.workers, state.tabs.get(tab.worker.parent));
}
/** @param {string} id @param {any} parent @param {object} [extra] */
const openWorker = (id, parent, extra = {}) => open(id, { worker: { parent: parent.id, agent: 'codex', job: 'Review', state: 'working', ...extra } });

/** What was told of a terminal: its notes, the desktop's and the phones' alerts, and how many sounds played. @param {any} tab */
const told = tab => ({
  notes: allNotes().notes.filter((/** @type {any} */ n) => n.tabId === tab.id).map((/** @type {any} */ n) => n.detail),
  desktop: sent.filter(m => m.type === PAGE.notify && m.id === tab.id).map(m => m.body),
  phone: sent.filter(m => m.type === PAGE.phoneAlert && m.id === tab.id).map(m => m.body),
  sounds: played.length, unread: !!tab.agent.unread,
});
const NOTHING = { notes: [], desktop: [], phone: [], sounds: 0, unread: false };
/** @param {string} words */
const once = words => ({ notes: [words], desktop: [words], phone: [words], sounds: 1, unread: true });

beforeEach(() => {
  state.tabs = new Map();
  clear(null);
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'Work', root: null }, { id: 'w2', name: 'Other', root: null }]);
  state.activeId = 'w1';
  Object.assign(state.settings.notifications, { done: true, error: true, needsInput: true, soundDone: 'ping-1', soundError: 'ping-1', soundVolume: 50, centerWhen: SETTING_VALUES.centerWhen.always });
  sent = [];
  played.length = 0;
});

test('a finish with nothing under way is told at once', () => {
  const tab = open('plain');
  says(tab, AGENT_STATE.done, 'All done.');
  assert.deepEqual(told(tab), once('All done.'));
});

test('an agent that goes on once its background review ends is told of only when it is done with that', () => {
  const tab = open('review');
  task(tab, TASK_STATE.running);
  says(tab, AGENT_STATE.done, 'A review is running.');
  task(tab, TASK_STATE.done);
  assert.deepEqual(told(tab), NOTHING, 'the review ended, and the agent has yet to read it');
  mock.timers.tick(GOES_ON_MS - 1);
  says(tab, AGENT_STATE.working);
  mock.timers.tick(GOES_ON_MS);
  assert.deepEqual(told(tab), NOTHING);
  says(tab, AGENT_STATE.done, 'Reviewed and fixed.');
  assert.deepEqual(told(tab), once('Reviewed and fixed.'));
});

test('an agent that stays quiet after its background work is told of then', () => {
  const tab = open('quiet');
  task(tab, TASK_STATE.running);
  says(tab, AGENT_STATE.done, 'The server runs.');
  task(tab, TASK_STATE.done);
  mock.timers.tick(GOES_ON_MS);
  assert.deepEqual(told(tab), once('The server runs.'));
});

test('an agent whose worker is still at it is not told of, nor is the worker that reports to it', () => {
  const parent = open('parent');
  const worker = openWorker('worker', parent);
  says(parent, AGENT_STATE.done, 'Codex reviews it.');
  mock.timers.tick(GOES_ON_MS * 10);
  assert.deepEqual(told(parent), NOTHING);
  workerIs(worker, 'done');
  says(worker, AGENT_STATE.done, 'Reported.');
  says(parent, AGENT_STATE.working);
  mock.timers.tick(GOES_ON_MS);
  assert.deepEqual(told(worker), NOTHING, 'its report is in the chat of the agent that started it');
  says(parent, AGENT_STATE.done, 'Review read.');
  assert.deepEqual(told(parent), once('Review read.'));
});

test('an agent that does not go on with its last worker’s report is told of after a while', () => {
  const parent = open('stays');
  const [first, last] = [openWorker('first', parent), openWorker('last', parent)];
  says(parent, AGENT_STATE.done, 'Two are at it.');
  workerIs(first, 'done');
  mock.timers.tick(GOES_ON_MS);
  assert.deepEqual(told(parent), NOTHING, 'one is still at it');
  workerIs(last, 'stopped');
  mock.timers.tick(GOES_ON_MS);
  assert.deepEqual(told(parent), once('Two are at it.'));
});

test('a worker whose starter cannot hear it is told of as any agent', () => {
  const worker = openWorker('orphan', { id: 'gone' });
  says(worker, AGENT_STATE.done, 'Reported.');
  assert.deepEqual(told(worker), once('Reported.'));
});

test('a question or an error is told at once, also from a worker or while one is at it', () => {
  const parent = open('asks');
  const worker = openWorker('asker', parent);
  says(parent, AGENT_STATE.error, 'It broke.');
  assert.deepEqual(told(parent).notes, ['It broke.']);
  says(worker, AGENT_STATE.needsInput, 'Which one?');
  assert.deepEqual(told(worker).notes, ['Which one?']);
  assert.deepEqual(told(worker).desktop, ['Which one?']);
});

test('everyone else hears a finish as before: only its news waits', () => {
  const tab = open('others');
  /** @type {string[]} */
  const heard = [];
  const team = open('member', { team: { run: 'r1', member: 'm1' } });
  const parent = open('waits');
  openWorker('at-it', parent);
  for (const t of [tab, team, parent]) t.heard = heard;
  onAgent = t => { if (t.heard) heard.push(`${t.id}:${t.agent.state}`); };
  task(tab, TASK_STATE.running);
  says(tab, AGENT_STATE.done);
  assert.deepEqual(heard, [], 'held for its background work, as before');
  task(tab, TASK_STATE.done);
  task(team, TASK_STATE.running);
  says(team, AGENT_STATE.done);
  task(team, TASK_STATE.done);
  says(parent, AGENT_STATE.done);
  assert.deepEqual(heard, ['others:done', 'member:done', 'waits:done']);
  assert.ok(!team.agent.newsHeld, 'a team’s business is never held here');
  mock.timers.tick(GOES_ON_MS);
  assert.equal(heard.length, 3, 'the news is no second finish');
});

test('a worker’s finish comes out when its starter leaves before hearing it, and not when it had heard', () => {
  for (const [id, hears] of /** @type {[string, boolean][]} */ ([['deaf', false], ['heard', true]])) {
    const parent = open(id);
    const worker = openWorker(`${id}-w`, parent);
    says(parent, AGENT_STATE.needsInput, 'May I?');
    workerIs(worker, 'done');
    says(worker, AGENT_STATE.done, 'Reported.');
    if (hears) says(parent, AGENT_STATE.working);
    state.tabs.delete(parent.id);
    emit(EVENTS.tabClosed, parent);
    mock.timers.tick(GOES_ON_MS);
    assert.deepEqual(told(worker).notes, hears ? [] : ['Reported.'], id);
  }
});

test('more background work that starts while the agent may go on holds its finish again', () => {
  const tab = open('again');
  task(tab, TASK_STATE.running);
  says(tab, AGENT_STATE.done, 'Two steps.');
  task(tab, TASK_STATE.done);
  mock.timers.tick(GOES_ON_MS - 1);
  task(tab, TASK_STATE.running);
  mock.timers.tick(GOES_ON_MS * 2);
  assert.deepEqual(told(tab), NOTHING);
  task(tab, TASK_STATE.done);
  mock.timers.tick(GOES_ON_MS);
  assert.deepEqual(told(tab), once('Two steps.'));
});

test('a held finish said again with its session still waits', () => {
  const tab = open('session');
  task(tab, TASK_STATE.running);
  says(tab, AGENT_STATE.done, 'Runs.');
  task(tab, TASK_STATE.done);
  tab.agent = { ...tab.agent, session: 's' };
  agentChanged(tab);
  assert.deepEqual(told(tab), NOTHING);
  mock.timers.tick(GOES_ON_MS);
  assert.deepEqual(told(tab), once('Runs.'));
});

test('a finish let out late has the time it was let out, and its turn keeps its own', () => {
  const parent = open('late');
  const worker = openWorker('slow', parent);
  says(parent, AGENT_STATE.done, 'Waits.');
  const ended = parent.agent.at;
  workerIs(worker, 'stopped');
  mock.timers.tick(GOES_ON_MS);
  assert.equal(allNotes().notes.find((/** @type {any} */ n) => n.tabId === parent.id)?.at, Date.now());
  assert.equal(parent.agent.at, ended);
});
