// Tests for how an agent's turns and the done card's buttons raise and answer its Needs you row
// (src/Termilly.Desktop/wwwroot/js/worktreedone.js), with the host's answers about git made up.
// Run with: node --test tests/js/worktreedoneasks.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

/** What git says the branch holds. */
let work = {};
/** How often git was asked. */
let looks = 0;
/** @type {(text: string) => void} */
let toPage = () => {};
/** The host: answers what the branch holds, and has no GitHub. @param {string} text */
function host(text) {
  const { type, requestId } = JSON.parse(text);
  if (type === 'worktree:work') looks++;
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
globalThis.requestAnimationFrame = () => 0;
globalThis.devicePixelRatio = 1;
globalThis.ResizeObserver = /** @type {any} */ (class { observe() {} unobserve() {} disconnect() {} });
globalThis.MutationObserver = /** @type {any} */ (class { observe() {} disconnect() {} });
// Fake timers: the modules' own intervals don't keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const { state, emit, agentChanged, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { needsCount, allNotes } = await import('../../src/Termilly.Desktop/wwwroot/js/inbox.js');
const { heldWork } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreeasks.js');
const { wireDone, doneHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreedone.js');
const { GOES_ON_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreebusy.js');
await import('../../src/Termilly.Desktop/wwwroot/js/backgroundtasks.js');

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

/** The host's list of a terminal's background tasks, this many of them running. @param {any} tab @param {number} running */
async function tasksRun(tab, running) {
  const tasks = [0, 1].map(i => ({ id: `t${i}`, state: i < running ? 'running' : 'done' }));
  toPage(JSON.stringify({ type: 'agent:tasks', id: tab.id, tasks }));
  await settled();
}
/** An agent's state as its hooks say it, through the store: a finish waits there for the tasks. @param {any} tab @param {string} said */
async function hooksSay(tab, said) {
  tab.agent = { state: said, at: ++clock, unread: false, source: 'hooks', kind: 'claude' };
  agentChanged(tab);
  await settled();
}
const QUESTION = /Where does the work go/;
/** A turn that ended with both its background tasks running. @param {string} id */
async function waiting(id) {
  work = branch();
  const opened = open(id);
  opened.tab.agentTurns++;
  await hooksSay(opened.tab, 'working');
  await tasksRun(opened.tab, 2);
  await hooksSay(opened.tab, 'done');
  return opened;
}

test('while background tasks run the card only says so, and nothing needs the user', async () => {
  const { tab } = await waiting('b1');
  assert.match(doneHtml(tab), /Waiting for 2 background tasks/);
  assert.doesNotMatch(doneHtml(tab), QUESTION);
  assert.doesNotMatch(doneHtml(tab), /<button/);
  assert.equal(needsCount(), 0);
  await tasksRun(tab, 1);
  assert.match(doneHtml(tab), /Waiting for 1 background task</);
  close(tab);
});

test('once the last task ended and the agent stays done, it asks, once, about what the branch holds then', async () => {
  const { tab } = await waiting('b2');
  work = branch({ head: 'h2', commits: 2 });
  await tasksRun(tab, 0);
  assert.doesNotMatch(doneHtml(tab), QUESTION, 'not yet: the agent may go on');
  mock.timers.tick(GOES_ON_MS);
  await settled();
  assert.match(doneHtml(tab), QUESTION);
  const notes = allNotes().notes.filter(n => n.tabId === tab.id && n.status === 'needs');
  assert.deepEqual(notes.map(n => n.detail), ['2 commits ready. Where does the work go?']);
  close(tab);
});

test('an agent that goes on after its tasks is waited for too', async () => {
  const { tab } = await waiting('b3');
  await tasksRun(tab, 0);
  await hooksSay(tab, 'working');
  mock.timers.tick(GOES_ON_MS);
  await settled();
  assert.doesNotMatch(doneHtml(tab), QUESTION);
  assert.equal(needsCount(), 0);
  await hooksSay(tab, 'done');
  assert.match(doneHtml(tab), QUESTION);
  assert.equal(needsCount(), 1);
  close(tab);
});

test('a row that waited already stays away, and known, while tasks run', async () => {
  work = branch();
  const { tab } = open('b4');
  await turn(tab);
  const { key } = allNotes().notes[0];
  await hooksSay(tab, 'working');
  await tasksRun(tab, 1);
  await hooksSay(tab, 'done');
  assert.equal(needsCount(), 0);
  assert.deepEqual(heldWork(), [key]);
  close(tab);
});

test('tasks that end after the agent failed leave no card stuck waiting', async () => {
  const { tab } = await waiting('b5');
  await hooksSay(tab, 'error');
  assert.match(doneHtml(tab), /Waiting for 2 background tasks/);
  await tasksRun(tab, 0);
  mock.timers.tick(GOES_ON_MS);
  await settled();
  assert.match(doneHtml(tab), QUESTION);
  close(tab);
});

test('git is asked once as the turn ends and once when the tasks are over, not for each task', async () => {
  work = branch();
  const { tab } = open('b6');
  await hooksSay(tab, 'working');
  await tasksRun(tab, 2);
  looks = 0;
  await hooksSay(tab, 'done');
  await tasksRun(tab, 1);
  await tasksRun(tab, 0);
  assert.equal(looks, 1);
  mock.timers.tick(GOES_ON_MS);
  await settled();
  assert.equal(looks, 2);
  close(tab);
});

test('work that only shows up as the last task ends is asked about too', async () => {
  work = branch({ commits: 0 });
  const { tab } = open('b7');
  await hooksSay(tab, 'working');
  await tasksRun(tab, 1);
  await hooksSay(tab, 'done');
  await tasksRun(tab, 0);
  work = branch();
  mock.timers.tick(GOES_ON_MS);
  await settled();
  assert.equal(needsCount(), 1);
  close(tab);
});

const { listActivityOf } = await import('../../src/Termilly.Desktop/wwwroot/js/listactivity.js');
/** Whether the workspace list shows a terminal as waiting for the user. @param {any} tab */
const dotted = tab => listActivityOf(tab)?.kind === 'needs';

test('a card that asks puts the Needs you dot on its terminal in the workspace list, until it is answered', async () => {
  work = branch();
  const { tab, click, pick } = open('c1');
  assert.equal(dotted(tab), false);
  await turn(tab);
  assert.equal(dotted(tab), true);
  assert.equal(listActivityOf(tab)?.title, '1 commit ready. Where does the work go?');
  // Looked at, it still waits: only an answer takes the dot away.
  tab.agent.state = 'idle';
  assert.equal(dotted(tab), true);
  await pick('keep');
  await click('go');
  assert.equal(dotted(tab), false);
  close(tab);
});

test('no dot while the agent or its background tasks work', async () => {
  const { tab } = await waiting('c2');
  assert.equal(dotted(tab), false);
  await tasksRun(tab, 0);
  mock.timers.tick(GOES_ON_MS);
  await settled();
  assert.equal(dotted(tab), true);
  await says(tab, 'working');
  assert.equal(listActivityOf(tab)?.kind, 'spin');
  close(tab);
});

test("a worker's card puts the dot on its starter, whose chat it is in", async () => {
  work = branch();
  const starter = open('c3').tab;
  const { tab } = open('c4');
  tab.worker = { parent: 'c3', agent: 'claude', job: 'Tests', state: 'done' };
  await turn(tab);
  assert.equal(dotted(starter), true);
  assert.equal(dotted(tab), false);
  close(tab);
  assert.equal(dotted(starter), false);
  close(starter);
});

test("a folded workspace's row shows the dot before another terminal's half moon", async () => {
  const { mostUrgentActivity } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
  work = branch();
  const { tab } = open('c5');
  await turn(tab);
  const asleep = /** @type {any} */ ({ id: 'c6', hibernated: { session: 's', at: 0, folder: null, kind: 'claude' } });
  assert.equal(mostUrgentActivity([asleep, tab], listActivityOf)?.kind, 'needs');
  assert.equal(mostUrgentActivity([tab, asleep], listActivityOf)?.kind, 'needs');
  assert.equal(mostUrgentActivity([asleep])?.kind, 'hibernated');
  close(tab);
});

test('switching to Native, where the card is not, takes the dot away at once', async () => {
  const { on } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
  const { showTerminalScreen } = await import('../../src/Termilly.Desktop/wwwroot/js/compact.js');
  work = branch();
  const { tab } = open('c7');
  await turn(tab);
  assert.equal(dotted(tab), true);
  /** What the list would draw each time it is told. */
  const drawn = /** @type {boolean[]} */ ([]);
  on(EVENTS.tab, t => { if (t === tab) drawn.push(dotted(tab)); });
  showTerminalScreen(tab);
  assert.deepEqual(drawn.slice(-1), [false]);
  close(tab);
});

const { rowsOf } = await import('../../src/Termilly.Desktop/wwwroot/js/sidebargrouprows.js');
const { acknowledgeWork } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreeasks.js');
/** Whose cards Waiting for you lists. */
const listed = () => rowsOf('waiting').map((/** @type {{ id: string }} */ row) => row.id);

test('Waiting for you lists every card in one chat, also once the notification center is cleared', async () => {
  work = branch();
  const chat = open('w0').tab;
  chat.agent = { state: 'idle', at: 1, unread: false, source: 'hooks', kind: 'claude' };
  chat.worktree = null;
  const cards = ['w1', 'w2', 'w3'].map(id => open(id));
  for (const { tab } of cards) {
    tab.worker = { parent: 'w0', agent: 'claude', job: tab.id, state: 'done' };
    await turn(tab);
  }
  assert.deepEqual(listed(), ['w1', 'w2', 'w3']);
  acknowledgeWork(new Set(allNotes().notes.map((/** @type {{ key: string }} */ n) => n.key)));
  assert.equal(needsCount(), 0);
  assert.deepEqual(listed(), ['w1', 'w2', 'w3']);
  await cards[0].pick('keep');
  await cards[0].click('go');
  assert.deepEqual(listed(), ['w2', 'w3']);
  work = branch({ commits: 0 });
  await says(cards[1].tab, 'done');
  assert.deepEqual(listed(), ['w3']);
  for (const { tab } of cards) close(tab);
  close(chat);
  assert.deepEqual(listed(), []);
});

test('a prompt that changed nothing leaves the card waiting, with no new notification; not while the agent works', async () => {
  work = branch();
  const { tab } = open('w4');
  await turn(tab);
  tab.agentTurns++;
  await says(tab, 'working');
  assert.deepEqual(listed(), []);
  await says(tab, 'done');
  assert.equal(needsCount(), 0);
  assert.deepEqual(listed(), ['w4']);
  close(tab);
});

test('after a restart, cleared work is listed before git has said anything', () => {
  const tab = /** @type {any} */ ({ id: 'w5', wsId: 'w1', name: 'w5', compactView: 'minimal', agent: null,
    worktree: { repo: '/r', path: '/w5', branch: 'agent/x', base: 'main', ask: { work: 'h1:0', at: 1, turn: '', says: '1 commit ready.', open: false, unplaced: true } } });
  state.tabs.set('w5', tab);
  assert.deepEqual(listed(), ['w5']);
  close(tab);
});
