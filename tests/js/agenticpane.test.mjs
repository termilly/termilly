// @ts-check
// Tests for a workspace's item in Agentic (js/agenticpane.js) and what is noted for its time line (js/workspacenews.js).
// Run with: node --test tests/js/agenticpane.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, agentChanged, EVENTS } = await import(`${js}/store.js`);
const { agenticHtml, onAgenticClick } = await import(`${js}/agenticpane.js`);
const { familyInFront } = await import(`${js}/focusviewrules.js`);

/** @type {any} */ let ws;
/** @param {string} id @param {object} [more] */
const tab = (id, more = {}) => ({ id, wsId: 'w', name: id, profile: 'claude', cwd: '/r', tags: [], startedAt: 1000, view: null, ...more });
/** @param {string[]} ids @returns {any} */
const row = ids => ids.slice(1).reduce((/** @type {any} */ a, id) => ({ kind: 'split', dir: 'row', ratio: 0.5, a, b: { kind: 'leaf', tabId: id } }), { kind: 'leaf', tabId: ids[0] });
/** @param {any[]} tabs */
function open(...tabs) {
  state.tabs.clear();
  for (const t of tabs) state.tabs.set(t.id, t);
  ws = { id: 'w', name: 'one', color: '#58a6ff', cwd: null, view: 'agentic', focusId: tabs[0].id, root: row(tabs.map(t => t.id)) };
  state.workspaces = [ws];
  state.activeId = 'w';
  emit(EVENTS.workspaces);
}
/** @param {string} id @param {string} now */
function agent(id, now) {
  const t = state.tabs.get(id);
  t.agent = { ...t.agent, state: now, source: 'hook', kind: 'claude', hadTurn: true, at: Date.now() };
  agentChanged(t);
}
const html = () => agenticHtml(ws, (/** @type {any} */ t, /** @type {boolean} */ child, /** @type {any[]} */ folded) => `<row ${t.id}${child ? ' child' : ''} ${folded.length}>`);
const caps = () => [...html().matchAll(/class="ag-cap" data-ag-fold="(\w+)" aria-expanded="(\w+)"/g)].map(m => `${m[1]} ${m[2]}`);
const events = (/** @type {string} */ part) => [...part.matchAll(/class="ag-event ([\w ]+)"[^>]*>(?:<i[^>]*><\/i>)?(?:<span class="badge.*?<\/span>)?<span class="name">([^<]*)<\/span>(?:<span class="ag-did">([^<]*))?/g)].map(m => `${m[1]}: ${m[2]}${m[3] ? ` ${m[3]}` : ''}`);
const timeLine = () => events(html().split('class="ag-line"')[1] ?? '');
/** A click on something with these attributes. @param {Record<string, string>} attrs @param {string} [cls] */
const click = (attrs, cls = '') => onAgenticClick(/** @type {any} */ ({ target: { closest: (/** @type {string} */ sel) => {
  const el = { getAttribute: (/** @type {string} */ name) => attrs[name] ?? null, dataset: { ws: 'w' } };
  if (sel === '[data-ws]' || sel === '.ag-tree' || (cls && sel.includes(cls))) return el;
  return Object.keys(attrs).some(name => sel === `[${name}]`) ? el : null;
} } }), () => {}, '[data-stop]');

beforeEach(() => { state.profiles = /** @type {any} */ ([{ id: 'claude', name: 'Claude', icon: 'claude', startCommand: 'claude' }]); });

test('the agents stand in groups by what they do, then the time line', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }), tab('b', { openedBy: 'chat' }), tab('c', { openedBy: 'chat' }), tab('d', { openedBy: 'chat' }));
  agent('a', 'working');
  agent('b', 'working');
  agent('b', 'needs-input');
  agent('c', 'working');
  agent('c', 'done');
  assert.deepEqual(caps(), ['needs true', 'working true', 'idle true', 'done true', 'time true']);
  assert.match(html(), /^<row chat 0>/);
  const order = [...html().matchAll(/<row (\w) child/g)].map(m => m[1]);
  assert.deepEqual(order, ['b', 'a', 'd', 'c']);
  assert.deepEqual(timeLine().slice(0, 2).toSorted(), ['ask: b asked you', 'done: c done']);
  assert.match(timeLine().at(-1) ?? '', /start: 4 agents started/);
});

test('a row of several opens to each of them', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }), tab('b', { openedBy: 'chat' }));
  const key = /class="ag-event start" data-ag-fold="([^"]+)" aria-expanded="false"/.exec(html())?.[1] ?? '';
  assert.ok(click({ 'data-ag-fold': key, 'aria-expanded': 'false' }));
  assert.deepEqual(timeLine(), ['start: 2 agents started', 'start in: a', 'start in: b']);
});

test('a click on an agent shows what it did, and only that in the time line; again puts it back', () => {
  open(tab('chat'), tab('e', { openedBy: 'chat' }), tab('f', { openedBy: 'chat' }));
  agent('e', 'working');
  agent('e', 'error');
  assert.ok(click({ 'data-ag-kid': 'e' }, '.tab-row'));
  assert.equal(state.workspaces[0].focusId, 'chat', 'the chat stays');
  assert.match(html(), /ag-kid open" data-ag-kid="e"/);
  assert.deepEqual(timeLine(), ['error: Failed', 'start: Started']);
  click({ 'data-ag-kid': 'e' }, '.tab-row');
  assert.deepEqual(timeLine(), ['error: e failed', 'start: 2 agents started']);
});

test('a row’s own buttons stay the list’s', () => {
  open(tab('chat'), tab('g', { openedBy: 'chat' }));
  const target = { closest: (/** @type {string} */ sel) => (sel === '.ag-kid' || sel.includes('.ag-event') ? null : { getAttribute: () => 'g', dataset: { ws: 'w' } }) };
  target.closest = (/** @type {string} */ sel) => (['[data-ws]', '.ag-tree', '[data-ag-kid]'].includes(sel) || /tab-row|data-stop/.test(sel) ? /** @type {any} */ ({ getAttribute: () => 'g', dataset: { ws: 'w' } }) : null);
  assert.equal(onAgenticClick(/** @type {any} */ ({ target }), () => {}, '[data-stop]'), false);
});

test('with more chats, the one in front shows its agents and only their news', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }), tab('two'), tab('b', { openedBy: 'two' }));
  assert.match(html(), /<row chat 0>.*<row a child.*<row two 1>/s);
  assert.deepEqual(timeLine(), ['start: a started']);
  ws.focusId = 'b';
  assert.match(html(), /<row chat 1><row two 0>/);
  assert.deepEqual(timeLine(), ['start: b started']);
});

test('one closed since stays in its chat’s time line, and leads nowhere without a conversation', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }), tab('two'));
  const closed = state.tabs.get('a');
  state.tabs.delete('a');
  ws.root = row(['chat', 'two']);
  emit(EVENTS.tabClosed, closed);
  assert.deepEqual(timeLine(), ['closed: Claude closed', 'start: Claude started']);
  assert.match(html(), /class="ag-event closed"[^>]* disabled/);
  ws.focusId = 'two';
  assert.deepEqual(timeLine(), []);
});

test('nothing is noted of a terminal without history, a team’s, or one that was there at the start', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat', noHistory: true }), tab('b', { openedBy: 'chat', team: { run: 'r', member: 'm' } }), tab('c', { openedBy: 'chat', restored: true }));
  agent('a', 'working');
  agent('a', 'done');
  assert.equal(ws.news, undefined);
});

test('what was said is never kept', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  state.tabs.get('a').agent = { message: 'secret' };
  agent('a', 'needs-input');
  assert.doesNotMatch(JSON.stringify(ws.news), /secret/);
});

test('the chat in front is the one an agent’s terminal was started from', () => {
  const tabs = [tab('one'), tab('chat'), tab('a', { openedBy: 'chat' }), tab('b', { openedBy: 'a' })];
  assert.equal(familyInFront(tabs, 'b')?.tab.id, 'chat');
  assert.equal(familyInFront(tabs, null)?.tab.id, 'one');
  assert.equal(familyInFront([], null), null);
});

/** @param {any} t */
function close(t) {
  state.tabs.delete(t.id);
  ws.root = row(['chat']);
  emit(EVENTS.tabClosed, t);
}

test('one merged and closed at once is merged, then closed', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat', worktree: { repo: '/r', path: '/a', branch: 'a' } }));
  agent('a', 'working');
  const a = state.tabs.get('a');
  a.worktree.merged = { commit: 'c1', base: 'main', commits: 1 };
  close(a);
  assert.deepEqual(ws.news.map((/** @type {any} */ n) => n.kind), ['start', 'merged', 'closed']);
});

test('a finish held back for background work is news once that ends', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  agent('a', 'working');
  const a = state.tabs.get('a');
  a.agent = { ...a.agent, state: 'done', heldDone: true };
  emit(EVENTS.tab, a);
  assert.deepEqual(timeLine(), ['start: a started']);
  a.agent.heldDone = false;
  emit(EVENTS.agent, a);
  assert.deepEqual(timeLine().toSorted(), ['done: a done', 'start: a started']);
});

test('a reopened agent has what it did before, and doesn’t start again', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  const { news } = ws;
  open(tab('chat'), tab('a2', { startedAt: 9000, wasTerminals: ['a'], startedFrom: { parent: 'chat', name: 'chat', branch: '', at: 1000, knows: 'prompt' } }));
  assert.equal(ws.news, undefined);
  ws.news = news;
  assert.deepEqual(timeLine(), ['start: a2 started']);
});

test('one moved to another workspace has what it did in the first', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  const first = ws;
  first.root = row(['chat']);
  state.tabs.get('a').wsId = 'v';
  ws = { ...first, id: 'v', focusId: 'a', root: row(['a']), news: undefined };
  state.workspaces = [first, ws];
  assert.deepEqual(timeLine(), ['start: Started']);
});

test('conversations are read only of agents here that keep a history', () => {
  const asked = () => sentToHost.filter((/** @type {any} */ m) => m.type === 'conversations:stepsread').length;
  const has = { state: 'idle', kind: 'claude', session: '11111111-1111-4111-8111-111111111111' };
  sentToHost.length = 0;
  open(tab('chat', { noHistory: true, agent: has }), tab('a', { openedBy: 'chat', agent: { ...has, remote: true } }));
  html();
  mock.timers.tick(20);
  assert.equal(asked(), 0);
  state.tabs.get('chat').noHistory = false;
  html();
  html();
  mock.timers.tick(20);
  assert.equal(asked(), 1);
});

test('no name is saved: an agent can have made it from a prompt', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat', name: 'secret plan' }));
  assert.doesNotMatch(JSON.stringify(ws.news), /secret/);
});
