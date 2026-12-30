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
const events = (/** @type {string} */ part) => [...part.matchAll(/<button class="ag-event ([\w ]+)".*?<\/button>/gs)].map(([row, cls]) =>
  `${cls}: ${/class="name">([^<]*)/.exec(row)?.[1]}${/class="ag-did">/.test(row) ? ` ${/class="ag-did">([^<]*)/.exec(row)?.[1]}` : ''}`);
const timeLine = () => events(html().split('class="ag-line"')[1] ?? '');
/** A click on something with these attributes. @param {Record<string, string>} attrs @param {string} [cls] */
const click = (attrs, cls = '') => onAgenticClick(/** @type {any} */ ({ target: { closest: (/** @type {string} */ sel) => {
  const el = { getAttribute: (/** @type {string} */ name) => attrs[name] ?? null, dataset: { ws: 'w' } };
  if (sel === '[data-ws]' || sel === '.ag-tree' || (cls && sel.includes(cls))) return el;
  return Object.keys(attrs).some(name => sel === `[${name}]`) ? el : null;
} } }), () => {}, '[data-stop]');

beforeEach(() => { state.sidebar.agenticByTime = true; state.profiles = /** @type {any} */ ([{ id: 'claude', name: 'Claude', icon: 'claude', startCommand: 'claude' }]); });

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
  assert.deepEqual(timeLine().toSorted(), ['ask named: b asked you', 'done named: c done', 'start named: a started', 'start named: d started', 'start: Started', 'start: Started']);
});

/** The groups by agent: the name, what a folded one says, and the events in an open one. */
const groups = () => html().split('class="ag-group"').slice(1).map(part => [/class="name">([^<]*)/.exec(part)?.[1], /class="ag-came \w+">.*?([A-Z][a-z ]+)<\/span>/.exec(part)?.[1] ?? null, ...events(part)]);

test('by agent, each has a group with its name once; the newest are open, the rest say how it went', () => {
  state.sidebar.agenticByTime = undefined;
  open(tab('chat'), ...['a', 'b', 'c', 'd'].map(id => tab(id, { openedBy: 'chat' })));
  ws.news = ['a', 'b', 'c', 'd'].flatMap((id, i) => ['start', 'done', 'closed'].map((kind, k) => ({ kind, at: 1000 * (10 - i) + k, tab: id, chat: 'chat', profile: 'claude' })));
  const did = ['closed: Closed', 'done: Done', 'start: Started'];
  assert.deepEqual(groups(), [['a', null, ...did], ['b', null, ...did], ['c', null, ...did], ['d', 'Done']]);
  assert.ok(click({ 'data-ag-fold': 'by:d', 'aria-expanded': 'false' }));
  assert.deepEqual(groups()[3], ['d', null, ...did]);
});

test('the switch shows the time line by time, and by agent again', () => {
  state.sidebar.agenticByTime = undefined;
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  assert.equal(groups().length, 1);
  assert.ok(click({ 'data-ag-by': 'time' }));
  assert.equal(groups().length, 0);
  assert.deepEqual(timeLine(), ['start named: a started']);
  assert.match(html(), /data-ag-by="time" class="on" aria-pressed="true"/);
  click({ 'data-ag-by': 'agent' });
  assert.equal(groups().length, 1);
});

test('git’s news has GitHub’s mark, the rest its agent’s icon', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  ws.news = ['start', 'merged', 'commit'].map((kind, at) => ({ kind, at, tab: 'a', chat: 'chat', profile: 'claude' }));
  for (const byTime of [true, undefined]) {
    state.sidebar.agenticByTime = byTime;
    const marks = [...html().matchAll(/class="ag-event (\w+).*?class="ag-icon"><span class="([\w-]+)/gs)].map(m => `${m[1]} ${m[2]}`);
    assert.deepEqual(marks, ['commit ag-git', 'merged ag-git', 'start badge']);
  }
});

test('what an agent did keeps its icon once the agent has exited', () => {
  open(tab('chat', { sentPrompts: [{ id: 'a', prompt: 'Look', at: 1, agent: 'codex', name: 'a', branch: '' }] }), tab('a', { openedBy: 'chat', profile: 'pwsh' }));
  assert.match(html().split('class="ag-line"')[1], /class="ag-event start.*?data-icon="codex"/s);
});

test('a round of work is noted for the time line beside the chat, and has no row in Agentic', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  for (const now of ['working', 'done', 'working', 'done']) agent('a', now);
  assert.deepEqual(ws.news.map((/** @type {any} */ n) => n.kind).filter((/** @type {string} */ k) => k !== 'start'), ['done', 'again', 'done']);
  assert.deepEqual(timeLine().map(row => row.split(':')[0].split(' ')[0]).toSorted(), ['done', 'done', 'start']);
  assert.match(html(), /Time line.*?<i>3 events</s);
});

test('one that goes only by its agent’s name is called by its prompt, else by its branch', () => {
  const only = { openedBy: 'chat', name: 'Claude' };
  open(tab('chat', { sentPrompts: [{ id: 'a', prompt: 'Fix the scrollbar', at: 1, agent: 'claude', name: 'Claude', branch: '' }] }),
    tab('a', only), tab('b', { ...only, worktree: { repo: '/r', path: '/b', branch: 'agent/wider-menu' } }), tab('c', only));
  assert.deepEqual(timeLine().toSorted(), ['start named: Claude started', 'start named: Fix the scrollbar started', 'start named: Wider menu started']);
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
  assert.deepEqual(timeLine().toSorted(), ['error named: e failed', 'start named: f started', 'start: Started']);
});

/** An open agent that finished with this answer; what is under its row. @param {string} reply @param {object} [more] */
function saidBy(reply, more = {}) {
  open(tab('chat'), tab('s', { openedBy: 'chat', ...more }));
  agent('s', 'working');
  Object.assign(state.tabs.get('s').agent, { message: reply.slice(0, 60), reply });
  agent('s', 'done');
  if (!html().includes('ag-kid open')) click({ 'data-ag-kid': 's' }, '.tab-row');
  return () => html().split('data-ag-kid="s"')[1].split('data-ag-fold="time"')[0];
}

test('what an agent said comes first, folded to its first sentence, in plain words', () => {
  const under = saidBy('**Terminal ID** now copies at once. The submenu is gone.\n\n- I added a test');
  assert.match(under(), /class="inbox-detail">Terminal ID now copies at once\.<\/span>/);
  assert.doesNotMatch(under(), /submenu|added a test/);
  assert.ok(under().indexOf('ag-said') < under().indexOf('ag-lane'), 'over what it did');
  assert.ok(click({ 'data-ag-fold': 'said:s', 'aria-expanded': 'false' }));
  assert.match(under(), /<strong>Terminal ID<\/strong>[\s\S]*submenu is gone[\s\S]*<li>I added a test/);
  assert.doesNotMatch(under(), /inbox-detail/);
  click({ 'data-ag-fold': 'said:s', 'aria-expanded': 'true' });
  assert.match(under(), /inbox-detail/);
});

test('a first sentence that is all bold ends there', () => {
  assert.match(saidBy('**Fixed.** It was the clock.')(), /class="inbox-detail">Fixed\.<\/span>/);
});

test('an answer of one sentence has nothing to open', () => {
  const under = saidBy('All `checks` passed.');
  assert.match(under(), /inbox-detail">All checks passed\.</);
  assert.doesNotMatch(under(), /data-ag-fold="said/);
});

test('one sentence with a link opens, so the link can be used', () => {
  const under = saidBy('See [the docs](https://termilly.com).');
  assert.match(under(), /inbox-detail">See the docs\.</);
  click({ 'data-ag-fold': 'said:s', 'aria-expanded': 'false' });
  assert.match(under(), /data-href="https:\/\/termilly\.com"/);
  click({ 'data-ag-fold': 'said:s', 'aria-expanded': 'true' });
});

test('stops and stars in the words themselves stay', () => {
  assert.match(saidBy('Use src/.* for hidden files. More.')(), /inbox-detail">Use src\/\.\* for hidden files\.</);
});

test('a worker’s report goes before its last answer', () => {
  assert.match(saidBy('Done.', { worker: { state: 'done', report: 'Two faults found. Both fixed.' } })(), /inbox-detail">Two faults found\.</);
});

test('a link in what an agent said opens in the browser', () => {
  saidBy('See [the page](https://termilly.com). More.');
  assert.ok(click({ 'data-href': 'https://termilly.com' }));
  assert.ok(sentToHost.some((/** @type {any} */ m) => JSON.stringify(m).includes('https://termilly.com')));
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
  assert.deepEqual(timeLine(), ['start named: a started']);
  ws.focusId = 'b';
  assert.match(html(), /<row chat 1><row two 0>/);
  assert.deepEqual(timeLine(), ['start named: b started']);
});

test('one closed since stays in its chat’s time line, and leads nowhere without a conversation', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }), tab('two'));
  const closed = state.tabs.get('a');
  state.tabs.delete('a');
  ws.root = row(['chat', 'two']);
  emit(EVENTS.tabClosed, closed);
  assert.deepEqual(timeLine(), ['closed named: Claude closed', 'start: Started']);
  assert.match(html(), /class="ag-event closed named"[^>]* disabled/);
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
  assert.deepEqual(timeLine(), ['start named: a started']);
  a.agent.heldDone = false;
  emit(EVENTS.agent, a);
  assert.deepEqual(timeLine().toSorted(), ['done named: a done', 'start: Started']);
});

test('a reopened agent has what it did before, and doesn’t start again', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  const { news } = ws;
  open(tab('chat'), tab('a2', { startedAt: 9000, wasTerminals: ['a'], startedFrom: { parent: 'chat', name: 'chat', branch: '', at: 1000, knows: 'prompt' } }));
  assert.equal(ws.news, undefined);
  ws.news = news;
  assert.deepEqual(timeLine(), ['start named: a2 started']);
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
