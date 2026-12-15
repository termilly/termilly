// Tests for how an agent's turns and the done card's buttons raise and answer its Needs you row
// (src/Termilly.Desktop/wwwroot/js/worktreedone.js), with the host's answers about git made up.
// Run with: node --test tests/js/worktreedoneasks.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

/** What git says the branch holds. */
let work = {};
/** @type {(text: string) => void} */
let toPage = () => {};
/** The host: answers what the branch holds, and has no GitHub. @param {string} text */
function host(text) {
  const { type, requestId } = JSON.parse(text);
  if (requestId) queueMicrotask(() => toPage(JSON.stringify({ type: 'answer', requestId, ok: type === 'worktree:work', work, data: { available: false }, message: '' })));
}
// Just enough of a page for the modules to load: every element is a stand-in that takes any call.
/** @returns {any} */
const stub = () => new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : stub()),
  apply: () => stub(),
  set: () => true,
});
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage(/** @type {any} */ fn) { toPage = fn; }, sendMessage: host } });
globalThis.document = /** @type {any} */ ({ documentElement: stub(), body: stub(), addEventListener() {}, hasFocus: () => true, querySelector: stub, querySelectorAll: () => [], getElementById: stub, createElement: stub });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
globalThis.matchMedia = stub;
globalThis.devicePixelRatio = 1;
// Fake timers: the modules' own intervals don't keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const { state, emit, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { needsCount, allNotes } = await import('../../src/Termilly.Desktop/wwwroot/js/inbox.js');
const { heldWork } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreeasks.js');
const { wireDone } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreedone.js');

const branch = (/** @type {object} */ extra = {}) => ({ branch: 'agent/x', base: 'main', from: 'a', head: 'h1', commits: 1, files: [], uncommitted: 0, conflicts: [], exists: true, ...extra });
const settled = () => new Promise(resolve => setImmediate(() => setImmediate(resolve)));

/** A terminal with an agent in a worktree, its chat wired as compact.js does; click presses a button of its card. @param {string} id */
function open(id) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, compactView: 'minimal', agentTurns: 0, agent: null, worktree: { repo: '/r', path: `/${id}`, branch: 'agent/x', base: 'main' } });
  state.tabs.set(id, tab);
  /** @type {Record<string, (e: any) => void>} */
  const on = {};
  wireDone(tab, /** @type {any} */ ({ addEventListener: (/** @type {string} */ type, /** @type {any} */ fn) => { on[type] = fn; } }), () => {}, () => {});
  const within = (/** @type {Record<string, string>} */ has) => ({ closest: (/** @type {string} */ sel) => { const name = sel.slice(1, -1); return name in has ? { getAttribute: () => has[name] } : null; }, getAttribute: (/** @type {string} */ name) => has[name] ?? null });
  return {
    tab,
    async click(/** @type {string} */ action) { on.click({ target: within({ 'data-done': action }) }); await settled(); },
    async pick(/** @type {string} */ route) { on.change({ target: within({ 'data-done-route': route }) }); await settled(); },
  };
}
let clock = 1;
/** @param {any} tab @param {string} said */
async function says(tab, said) {
  tab.agent = { state: said, at: ++clock, unread: false, source: 'hooks', kind: 'claude' };
  emit(EVENTS.agent, tab);
  await settled();
}
/** The user's prompt, and the turn it takes. @param {any} tab */
async function turn(tab) {
  tab.agentTurns++;
  await says(tab, 'working');
  await says(tab, 'done');
}
const close = (/** @type {any} */ tab) => { state.tabs.delete(tab.id); emit(EVENTS.tabClosed, tab); };

test('opening the terminal asks nothing; a turn that ends with work does', async () => {
  work = branch();
  const { tab } = open('a1');
  await settled();
  assert.equal(needsCount(), 0);
  await turn(tab);
  assert.equal(needsCount(), 1);
  assert.equal(allNotes().notes[0].detail, '1 commit ready. Where does the work go?');
  close(tab);
});

test('a prompt answers it, and a turn that changed nothing does not ask again; one with new work does', async () => {
  work = branch();
  const { tab } = open('a2');
  await turn(tab);
  await turn(tab);
  assert.equal(needsCount(), 0);
  work = branch({ head: 'h2', commits: 2 });
  await turn(tab);
  assert.equal(needsCount(), 1);
  close(tab);
});

test('an agent that goes on by itself answers nothing: it waits again once it stops', async () => {
  work = branch();
  const { tab } = open('a3');
  await turn(tab);
  await says(tab, 'working');
  assert.equal(needsCount(), 0);
  await says(tab, 'done');
  assert.equal(needsCount(), 1);
  close(tab);
});

test('Keep working answers it; See the changes does not', async () => {
  work = branch();
  const { tab, click, pick } = open('a4');
  await turn(tab);
  await click('see');
  assert.equal(needsCount(), 1);
  await pick('keep');
  await click('go');
  assert.equal(needsCount(), 0);
  close(tab);
});

test('work that is gone from the branch (merged elsewhere) waits no more', async () => {
  work = branch();
  const { tab } = open('a5');
  await turn(tab);
  work = branch({ commits: 0 });
  await says(tab, 'done');
  assert.equal(needsCount(), 0);
  close(tab);
});

test('a prompt sent before git said what the turn left answers that work too', async () => {
  work = branch();
  const { tab } = open('a7');
  await settled();
  tab.agentTurns++;
  tab.agent = { state: 'done', at: ++clock, unread: false, source: 'hooks', kind: 'claude' };
  emit(EVENTS.agent, tab);
  tab.agentTurns++;
  tab.agent = { ...tab.agent, state: 'working', at: ++clock };
  emit(EVENTS.agent, tab);
  await settled();
  await says(tab, 'done');
  assert.equal(needsCount(), 0);
  close(tab);
});

test('a row hidden while its agent goes on by itself is still known, so it does not alert again', async () => {
  work = branch();
  const { tab } = open('a8');
  await turn(tab);
  const { key } = allNotes().notes[0];
  await says(tab, 'working');
  assert.deepEqual(heldWork(), [key]);
  await turn(tab);
  assert.deepEqual(heldWork(), []);
  close(tab);
});

test("a team member's work is its team's business", async () => {
  work = branch();
  const { tab } = open('a6');
  tab.team = { run: 'r', member: 'm' };
  await turn(tab);
  assert.equal(needsCount(), 0);
  close(tab);
});
