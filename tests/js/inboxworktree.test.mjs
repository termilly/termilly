// Tests for an agent's work in a worktree in the notification center (src/Termilly.Desktop/wwwroot/js/worktreeasks.js,
// inbox.js): while its done card asks where the work goes, it needs the user, whether or not the terminal was on screen.
// Run with: node --test tests/js/inboxworktree.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load: every element is a stand-in that takes any call.
/** @returns {any} */
const stub = () => new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : stub()),
  apply: () => stub(),
  set: () => true,
});
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: stub(), body: stub(), addEventListener() {}, hasFocus: () => true, querySelector: stub, querySelectorAll: () => [], getElementById: stub, createElement: stub });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
globalThis.matchMedia = stub;
globalThis.devicePixelRatio = 1;
// Fake timers: the modules' own intervals don't keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const { state, emit, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { allNotes, needsCount, notesForPhone, clear } = await import('../../src/Termilly.Desktop/wwwroot/js/inbox.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');

const AT = 1000;
/** A terminal whose agent finished in a worktree with the user looking, its card asking. @param {string} id @param {object} [extra] */
function finished(id, extra = {}) {
  const ask = { work: 'h1:0', at: AT, turn: `${id}:done:${AT}`, says: '3 commits ready. Where does the work go?', open: true };
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, compactView: 'minimal', agent: { state: 'done', at: AT, unread: false, source: 'hooks', kind: 'claude' },
    worktree: { repo: '/r', path: '/w', branch: 'agent/x', ask }, ...extra });
  state.tabs.set(id, tab);
  emit(EVENTS.agent, tab);
  emit(EVENTS.tab, tab);
  return tab;
}
const rows = () => allNotes().notes.map(n => ({ tabId: n.tabId, status: n.status, detail: n.detail }));
const reset = () => { for (const tab of [...state.tabs.values()]) { state.tabs.delete(tab.id); emit(EVENTS.tabClosed, tab); } clear(null); };

test('a finish the user watched needs them while its work waits for a place, in one row', () => {
  finished('t1');
  assert.equal(needsCount(), 1);
  assert.deepEqual(rows(), [{ tabId: 't1', status: STATUS.needs, detail: '3 commits ready. Where does the work go?' }]);
  assert.equal(notesForPhone().length, 1);
  reset();
});

test('answered, the finish is back under Done and nothing needs the user', () => {
  const tab = finished('t2');
  tab.worktree.ask.open = false;
  emit(EVENTS.tab, tab);
  assert.equal(needsCount(), 0);
  assert.deepEqual(rows().map(r => r.status), [STATUS.done]);
  reset();
});

test('Acknowledge puts it away for good', () => {
  const tab = finished('t3');
  clear(allNotes().notes[0].key);
  assert.equal(needsCount(), 0);
  assert.equal(tab.worktree.ask.open, false);
  reset();
});

test('looking at the terminal does not answer it, and Clear all leaves it', () => {
  const tab = finished('t4');
  emit(EVENTS.seen, tab);
  tab.agent.state = 'idle';
  emit(EVENTS.tab, tab);
  clear(null);
  assert.equal(needsCount(), 1);
  reset();
});

test('nothing waits while the agent works, or in a terminal that shows no Chat', () => {
  const tab = finished('t5');
  tab.agent = { ...tab.agent, state: 'working' };
  emit(EVENTS.tab, tab);
  assert.equal(needsCount(), 0);
  reset();
  finished('t6', { compactView: undefined });
  assert.equal(needsCount(), 0);
  reset();
});

test("a worker's work waits in its starter's chat, once it reported", () => {
  finished('t7', { worktree: null });
  const worker = { parent: 't7', agent: 'codex', job: 'the tests', state: 'working' };
  const tab = finished('t8', { compactView: undefined, worker });
  assert.equal(needsCount(), 0);
  tab.worker = { ...worker, state: 'done' };
  emit(EVENTS.tab, tab);
  const note = allNotes().notes.find(n => n.status === STATUS.needs);
  assert.equal(note?.tabId, 't7');
  assert.equal(note?.detail, 'Codex · the tests: 3 commits ready. Where does the work go?');
  reset();
});
