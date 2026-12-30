// @ts-check
// Tests for a workspace's balloon in Agentic (js/agenticpane.js) and what is noted for its time line (js/workspacenews.js).
// Run with: node --test tests/js/agenticpane.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { receiveFromHost: hostSays } = await import(`${js}/host.js`);
const { state, emit, agentChanged, EVENTS } = await import(`${js}/store.js`);
const { balloonHtml, onAgenticClick } = await import(`${js}/agenticpane.js`);
const { setFold } = await import(`${js}/agenticparts.js`);
const { partMenuItems } = await import(`${js}/agenticshows.js`);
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
/** @param {object} [look] */
const html = (look = {}) => balloonHtml(ws, { front: true, keys: '', waiting: 0, rowHtml: (/** @type {any} */ t, /** @type {any[]} */ folded) => `<row ${t.id} ${folded.length}>`, rest: () => '<rest>', ...look });
/** The sub terminals: each one's name and how it stands. @param {string} [part] */
const subs = (part = html()) => [...part.matchAll(/<div class="ag-sub[^"]*">.*?class="name"[^>]*>([^<]*)<\/span><span class="ag-chev.*?<\/span>(?:<small class="(\w+)">)?/gs)].map(m => `${m[1]} ${m[2] ?? ''}`.trim());
/** @param {string} label */
const tick = label => /** @type {any} */ (partMenuItems(ws).find((/** @type {any} */ item) => item.label === label)).action();
const events = (/** @type {string} */ part) => [...part.matchAll(/<button class="ag-event ([\w ]+)".*?<\/button>/gs)].map(([row, cls]) =>
  `${cls}: ${/class="name">([^<]*)/.exec(row)?.[1]}${/class="ag-did">/.test(row) ? ` ${/class="ag-did">([^<]*)/.exec(row)?.[1]}` : ''}`);
const timeLine = () => events(html().split('class="ag-line"')[1] ?? '');
/** A click on something with these attributes. @param {Record<string, string>} attrs */
const click = attrs => onAgenticClick(/** @type {any} */ ({ target: { closest: (/** @type {string} */ sel) => {
  const el = { getAttribute: (/** @type {string} */ name) => attrs[name] ?? null, dataset: { ws: 'w' } };
  if (sel === '[data-ws]' || sel === '.balloon') return el;
  return Object.keys(attrs).some(name => sel === `[${name}]`) ? el : null;
} } }), { render: () => {}, menu: () => {} });
const openSub = (/** @type {string} */ id) => click({ 'data-ag-fold': `sub:${id}`, 'aria-expanded': 'false' });
/** The lines of an opened one's thread. */
const thread = () => [...html().matchAll(/class="closed-step-text"[^>]*>([^<]*)</g)].map(m => m[1]);

beforeEach(() => { state.sidebar.agenticByTime = true; state.sidebar.agenticParts = undefined; setFold('w', 'time', true); state.profiles = /** @type {any} */ ([{ id: 'claude', name: 'Claude', icon: 'claude', startCommand: 'claude' }]); });

test('the sub terminals stand by what they do, what needs the user first, with its question on top', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }), tab('b', { openedBy: 'chat' }), tab('c', { openedBy: 'chat' }), tab('d', { openedBy: 'chat' }));
  agent('a', 'working');
  agent('b', 'working');
  agent('b', 'needs-input');
  agent('c', 'working');
  agent('c', 'done');
  assert.deepEqual(subs(), ['b needs', 'a', 'd idle', 'c done']);
  assert.match(html(), /class="balloon front asks".*class="ws-name">one<.*<b>b needs you<\/b>.*class="ag-sub.*<rest>.*class="ag-foot" data-tab="chat"/s);
  assert.deepEqual(timeLine().toSorted(), ['ask named: b asked you', 'done named: c done', 'start named: a started', 'start named: d started', 'start: Started', 'start: Started']);
});

test('one that isn’t in front is a line, with its question; its chat’s too', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }));
  agent('a', 'working');
  const small = html({ front: false });
  assert.match(small, /class="balloon small".*class="working">Working</s);
  assert.doesNotMatch(small, /ag-sub|ag-foot|ag-line|<rest>/);
  agent('chat', 'working');
  agent('chat', 'needs-input');
  assert.match(html({ front: false }), /class="balloon small asks".*<b>chat needs you<\/b>/s);
  assert.doesNotMatch(html(), /<b>chat needs you/, 'the open one’s chat asks in the chat');
});

test('five sub terminals show, and the rest on a click', () => {
  open(tab('chat'), ...[1, 2, 3, 4, 5, 6].map(i => tab(`k${i}`, { openedBy: 'chat' })));
  assert.equal(subs().length, 6, 'more than one is hidden, or none');
  open(tab('chat'), ...[1, 2, 3, 4, 5, 6, 7].map(i => tab(`k${i}`, { openedBy: 'chat' })));
  assert.equal(subs().length, 5);
  assert.match(html(), />2 more</);
  click({ 'data-ag-fold': 'subs:all', 'aria-expanded': 'false' });
  assert.equal(subs().length, 7);
  click({ 'data-ag-fold': 'subs:all', 'aria-expanded': 'true' });
});

test('a tick hides a part everywhere, or in one workspace alone', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat', worktree: { repo: '/r', path: '/a', branch: 'agent/a' } }));
  assert.match(html(), /class="ag-sub-tree".*agent\/a/s);
  tick('Worktree');
  assert.doesNotMatch(html(), /ag-sub-tree/);
  assert.deepEqual(state.sidebar.agenticParts, { tree: false });
  tick('Only in this workspace');
  tick('Sub terminals');
  assert.deepEqual([subs(), state.sidebar.agenticParts], [[], { tree: false }]);
  tick('Only in this workspace');
  assert.deepEqual(subs(), ['a idle']);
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

test('one that goes only by its agent’s name is called by its prompt, else by its branch', () => {
  const only = { openedBy: 'chat', name: 'Claude' };
  open(tab('chat', { sentPrompts: [{ id: 'a', prompt: 'Fix the scrollbar', at: 1, agent: 'claude', name: 'Claude', branch: '' }] }),
    tab('a', only), tab('b', { ...only, worktree: { repo: '/r', path: '/b', branch: 'agent/wider-menu' } }), tab('c', only));
  assert.deepEqual(timeLine().toSorted(), ['start named: Claude started', 'start named: Fix the scrollbar started', 'start named: Wider menu started']);
});

const SESSION = '22222222-2222-4222-8222-222222222222';
/** Answers what was asked of the host since. @param {string} type @param {string} as @param {object} found */
async function answer(type, as, found) {
  mock.timers.tick(2000);
  const asked = sentToHost.filter((/** @type {any} */ m) => m.type === type);
  sentToHost.length = 0;
  for (const m of asked) hostSays({ type: as, requestId: m.requestId, found });
  await new Promise(resolve => setImmediate(resolve));
  return asked;
}
const STEPS = { total: 2, steps: [{ kind: 'prompt', text: 'Fix it\nnow', at: 2000 }, { kind: 'commit', text: 'Fixed', at: 4000 }, { kind: 'reply', text: 'It is **done**', at: 5000 }] };

test('a click on a sub terminal opens its thread: where it came from, prompts, questions, commits, how it stands', async () => {
  setFold('w', 'time', false);
  open(tab('chat'), tab('e', { openedBy: 'chat' }));
  ws.news = [{ kind: 'ask', at: 3000, tab: 'e', chat: 'chat', profile: 'claude' }, { kind: 'answer', at: 3500, tab: 'e', chat: 'chat', profile: 'claude' }];
  state.tabs.get('e').agent = { state: 'working', kind: 'claude', session: SESSION, hadTurn: true };
  sentToHost.length = 0;
  assert.equal(openSub('e'), true);
  assert.equal(state.workspaces[0].focusId, 'chat', 'the chat stays');
  assert.deepEqual(thread(), ['Split from chat', 'Loading…', 'Asked you', 'You answered', 'Working']);
  const [asked] = await answer('conversations:stepsread', 'conversations:steps', STEPS);
  assert.equal(asked.talk, true);
  assert.deepEqual(thread(), ['Split from chat', 'Fix it', 'Asked you', 'You answered', 'Fixed', 'Working']);
  assert.match(html(), /data-ag-go="e">Look inside/);
  tick('Prompts and replies');
  assert.match(html(), /class="ag-words you"[^>]*>Fix it\nnow<.*class="ag-words reply"[^>]*>It is done</s);
  tick('Files it changed');
  html();
  await answer('conversations:previewread', 'conversations:preview', { commits: [{ text: 'Fixed', files: [{ path: 'a/b.js', added: 3, removed: 1 }] }] });
  assert.match(html(), /title="a\/b.js"><span>b.js<\/span><i class="added">\+3<\/i><i class="removed">-1</);
  click({ 'data-ag-fold': 'sub:e', 'aria-expanded': 'true' });
  assert.deepEqual(thread(), []);
});

test('the closed ones it started are folded under them, each with its thread and Reopen', async () => {
  open(tab('chat'));
  html();
  emit(EVENTS.history);
  html();
  hostSays({ type: 'history', entries: [
    { id: 'old', name: 'Old one', profile: 'claude', agentKind: 'codex', agentSession: SESSION, startedAt: 1000, closedAt: 61000, startedBy: { id: 'chat', name: 'chat' }, terminals: ['old-tab'], ended: 'merged', worktree: { repo: '/r', path: '/o', branch: 'agent/old' } },
    { id: 'other', name: 'Another chat’s', profile: 'claude', agentKind: 'claude', agentSession: SESSION, closedAt: 2, startedBy: { id: 'x', name: 'x' } },
  ] });
  assert.match(html(), />Closed 1</);
  assert.deepEqual(subs(), []);
  click({ 'data-ag-fold': 'subs:closed', 'aria-expanded': 'false' });
  assert.deepEqual(subs(), ['Old one']);
  ws.news = [{ kind: 'ask', at: 3000, tab: 'old-tab', chat: 'chat', profile: 'claude' }];
  sentToHost.length = 0;
  openSub('old');
  html();
  await answer('conversations:stepsread', 'conversations:steps', STEPS);
  assert.deepEqual(thread(), ['Split from chat', 'Fix it', 'Asked you', 'Fixed', 'Merged']);
  assert.match(html(), /data-group-reopen="old">Reopen<\/button><small>1 min</);
  hostSays({ type: 'history', entries: [] });
});

test('a finished one took until it finished, also once that news is no longer kept', () => {
  setFold('w', 'time', false);
  open(tab('chat'), tab('h', { openedBy: 'chat', startedAt: 60000, agent: { state: 'done', kind: 'claude', hadTurn: true, at: 180000 } }));
  ws.news = [];
  openSub('h');
  assert.deepEqual(subs(), ['h done']);
  assert.match(html(), /<small>2 min<\/small>/);
});

test('a conversation that wasn’t found is looked for again when its terminal is opened again', async () => {
  setFold('w', 'time', false);
  open(tab('chat'), tab('g', { openedBy: 'chat', agent: { state: 'idle', kind: 'claude', session: SESSION } }));
  openSub('g');
  html();
  assert.equal((await answer('conversations:stepsread', 'conversations:steps', /** @type {any} */ (null))).length, 1);
  html();
  assert.equal((await answer('conversations:stepsread', 'conversations:steps', STEPS)).length, 0);
  click({ 'data-ag-fold': 'sub:g', 'aria-expanded': 'true' });
  openSub('g');
  html();
  assert.equal((await answer('conversations:stepsread', 'conversations:steps', STEPS)).length, 1);
});

test('the name, the agent and a list’s own row stay the list’s', () => {
  open(tab('chat'));
  assert.equal(click({ 'data-tab': 'chat' }), false);
});

test('with more chats, the one in front shows its agents and only their news; the others keep a row', () => {
  open(tab('chat'), tab('a', { openedBy: 'chat' }), tab('two'), tab('b', { openedBy: 'two' }));
  assert.deepEqual(subs(), ['a idle']);
  assert.match(html(), /<row two 1>.*data-tab="chat"/s);
  assert.deepEqual(timeLine(), ['start named: a started']);
  ws.focusId = 'b';
  assert.deepEqual(subs(), ['b idle']);
  assert.match(html(), /ag-sub front.*<row chat 1>.*class="ag-foot" data-tab="two"/s);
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
  setFold('v', 'time', true);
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
