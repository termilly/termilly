// Tests for the pull requests in the sidebar against the app's state (src/Termilly.Desktop/wwwroot/js/pullstatus.js,
// pullstatusrows.js): what GitHub is asked, and which row, line and group each answer lands in.
// Run with: node --test tests/js/pullstatus.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
/** @type {any[]} */
let asks = [];
/** What the host answers, by message. @type {Record<string, (m: any) => any>} */
let answers = {};
globalThis.window.external.sendMessage = /** @type {any} */ ((/** @type {string} */ text) => {
  const m = JSON.parse(text);
  if (!answers[m.type]) return;
  asks.push(m);
  queueMicrotask(() => {
    try { hear(JSON.stringify({ type: 'github:result', requestId: m.requestId, data: answers[m.type](m), error: null })); }
    catch (e) { hear(JSON.stringify({ type: 'github:result', requestId: m.requestId, data: null, error: /** @type {Error} */ (e).message })); }
  });
});
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { refreshPulls, listedPulls, inOwnWorktree } = await import(`${js}/pullstatus.js`);
const { tabPullChip, tabPullLine, workspacePullChip, workspacePullLine } = await import(`${js}/pullstatusrows.js`);
const { GROUP } = await import(`${js}/sidebargrouprules.js`);
const { groupsHtml } = await import(`${js}/sidebargroups.js`);
const { onPullClick } = await import(`${js}/pullcard.js`);
const { isOpen } = await import(`${js}/popups.js`);
const { HOST } = await import(`${js}/protocol.js`);

const pull = (/** @type {number} */ number, more = {}) => ({ number, title: `T${number} <b>`, state: 'open', url: 'u', branch: 'b', base: 'main', headCommit: 'c', conflicts: false,
  checkCount: 0, checkState: null, checks: [], review: null, reviewers: [], ...more });
const leaf = (/** @type {string} */ tabId) => ({ kind: 'leaf', tabId });
const terminal = (/** @type {string} */ id, /** @type {string} */ branch) => {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], profile: 'pwsh', cwd: `W:/trees/${id}`, worktree: { repo: 'W:/acme', path: `W:/trees/${id}`, branch } });
  state.tabs.set(id, tab);
  return tab;
};
const asked = () => asks.filter(m => m.type === 'github:branchPulls');
const ws = () => state.workspaces[0];

/** A row's pull request, as the sidebar draws it. @param {string} key @param {string} root */
function rowOf(key, root) {
  const row = globalThis.document.createElement('div');
  row.setAttribute('data-pull', key);
  row.setAttribute('data-pull-root', root);
  return row;
}
/** The card a click on it opens. @param {HTMLElement} row @returns {any} */
function cardOf(row) {
  onPullClick(/** @type {any} */ ({ target: { closest: () => row } }));
  return made.findLast(el => el.className.includes('pull-card'));
}

beforeEach(async () => {
  asks = [];
  state.tabs = new Map();
  state.sidebar = { open: true };
  state.settings.interface = { ...state.settings.interface, sidebarPulls: 'row' };
  terminal('one', 'fix-one');
  terminal('two', 'fix-two');
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'acme', color: '#fff', cwd: 'W:/acme', root: { kind: 'split', dir: 'row', ratio: 0.5, a: leaf('one'), b: leaf('two') } }]);
  hear(JSON.stringify({ type: HOST.gitStatus, states: [{ folder: 'W:/acme', state: { root: 'W:/acme', branch: 'main' } }] }));
  answers = {
    'github:origins': m => m.roots.map((/** @type {string} */ root) => ({ root, repo: 'a/acme' })),
    'github:branchPulls': () => ({ pulls: [pull(1, { checkState: 'failing', checkCount: 1, checks: [{ name: 'x', state: 'failing' }] }), pull(9)], mine: [9], branches: [{ root: 'W:/trees/one', branch: 'fix-one', number: 1 }] }),
  };
  await refreshPulls();
});

test('a repository is asked once, for every branch in it', () => {
  assert.equal(asked().length, 1);
  assert.deepEqual(asked()[0].places.map((/** @type {any} */ p) => p.branch), ['main', 'fix-one', 'fix-two']);
});

test('the number stands on the row of its terminal; the setting moves it under the row, or away', () => {
  const [one, two] = ['one', 'two'].map(id => state.tabs.get(id));
  assert.match(tabPullChip(one), /data-pull-status="failing".*#1/s);
  assert.ok(!tabPullChip(one).includes('<b>'), 'a title is escaped');
  assert.equal(tabPullChip(two), '', 'a branch with none keeps its branch mark');
  assert.equal(tabPullLine(one), '');
  state.settings.interface.sidebarPulls = 'line';
  assert.equal(tabPullChip(one), '');
  assert.match(tabPullLine(one), /#1 · 1 of 1 check failed/);
  state.settings.interface.sidebarPulls = 'off';
  assert.equal(tabPullChip(one) + tabPullLine(one), '');
});

test('a folded workspace shows its most urgent one, an open one only its own folder’s', () => {
  assert.equal(workspacePullChip(ws(), true), '');
  assert.match(workspacePullChip(ws(), false), /#1/);
  state.settings.interface.sidebarPulls = 'line';
  assert.match(workspacePullLine(ws(), false), /#1/);
});

test('a merged one of the folder’s own branch isn’t shown: the repository goes on', async () => {
  answers['github:branchPulls'] = () => ({ pulls: [pull(4, { state: 'merged' })], mine: [], branches: [{ root: 'W:/acme', branch: 'main', number: 4 }, { root: 'W:/trees/two', branch: 'fix-two', number: 4 }] });
  await refreshPulls();
  assert.equal(workspacePullChip(ws(), true), '');
  assert.match(tabPullChip(/** @type {any} */ (state.tabs.get('two'))), /data-pull-status="merged"/, 'its worktree waits to be cleaned up');
});

test('only the worktree made for a terminal is its to clean up', () => {
  const one = /** @type {any} */ (state.tabs.get('one'));
  assert.equal(inOwnWorktree(one), true);
  one.cwd = 'W:/other';
  hear(JSON.stringify({ type: HOST.gitStatus, states: [{ folder: 'W:/other', state: { root: 'W:/other', branch: 'fix-one', worktree: true } }] }));
  assert.equal(inOwnWorktree(one), false);
});

test('the group lists the user’s own and the rows’, the most urgent first', () => {
  assert.deepEqual(listedPulls().map(p => p.key), ['a/acme#1', 'a/acme#9']);
  state.sidebar.groups = { shown: [GROUP.pulls], folded: [], hideEmpty: true, order: [] };
  assert.match(groupsHtml(), /Pull requests<\/span><i>2<\/i>.*T1 &lt;b&gt;.*#1.*#9/s);
  state.sidebar.groups.byWorkspace = [GROUP.pulls];
  assert.match(groupsHtml(), /<i>2<\/i><\/button><\/div><div class="sg-place" data-group-workspace>[^<]+<\/div>.*#1.*#9/s, 'both in the workspace of their repository');
});

test('no answer for a moment keeps what was known', async () => {
  answers['github:branchPulls'] = () => { throw new Error('offline'); };
  await refreshPulls();
  assert.equal(listedPulls().length, 2);
});

test('one GitHub still works out is asked about again soon, once per commit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const later = async () => { t.mock.timers.tick(5000); await new Promise(r => setImmediate(r)); };
  answers['github:branchPulls'] = () => ({ pulls: [pull(9, { mergeUnknown: true })], mine: [9], branches: [] });
  await refreshPulls();
  asks = [];
  await later();
  assert.equal(asked().length, 1);
  await later();
  assert.equal(asked().length, 1, 'never endlessly');
});

test('an open card follows what GitHub says: no Merge while it works out the conflicts, then Merge', async () => {
  const says = (/** @type {object} */ more) => { answers['github:branchPulls'] = () => ({ pulls: [pull(9, more)], mine: [9], branches: [] }); return refreshPulls(); };
  await says({});
  const row = rowOf('a/acme#9', 'W:/acme');
  const card = cardOf(row);
  assert.match(card.innerHTML, /="merge"/);
  await says({ mergeUnknown: true });
  assert.match(card.innerHTML, /Checking for conflicts/);
  assert.doesNotMatch(card.innerHTML, /="merge"/);
  await says({});
  assert.match(card.innerHTML, /="merge"/);
});

test('a folder whose origin changed has the new repository’s pull requests, never the old one’s', async () => {
  const roots = asks.find(m => m.type === 'github:origins').roots;
  assert.deepEqual(roots, ['W:/acme', 'W:/trees/one', 'W:/trees/two']);
  answers['github:origins'] = m => m.roots.map((/** @type {string} */ root) => ({ root, repo: root === 'W:/trees/one' ? 'b/other' : 'a/acme' }));
  answers['github:branchPulls'] = m => (m.repo === 'b/other'
    ? { pulls: [pull(1, { title: 'Theirs' })], mine: [], branches: [{ root: 'W:/trees/one', branch: 'fix-one', number: 1 }] }
    : { pulls: [pull(1, { title: 'Ours' })], mine: [1], branches: [] });
  await refreshPulls();
  assert.match(tabPullChip(/** @type {any} */ (state.tabs.get('one'))), /b\/other#1.*Theirs/s);
  answers['github:origins'] = m => m.roots.map((/** @type {string} */ root) => ({ root, repo: root === 'W:/trees/one' ? null : 'a/acme' }));
  await refreshPulls();
  assert.equal(tabPullChip(/** @type {any} */ (state.tabs.get('one'))), '', 'no longer on GitHub');
});

test('the card works in the clone whose row was clicked', async () => {
  answers['github:branchPulls'] = () => ({ pulls: [pull(9)], mine: [9], branches: [{ root: 'W:/trees/one', branch: 'fix-one', number: 9 }, { root: 'W:/trees/two', branch: 'fix-two', number: 9 }] });
  await refreshPulls();
  assert.match(tabPullChip(/** @type {any} */ (state.tabs.get('two'))), /data-pull-root="W:\/trees\/two"/);
  /** @type {any[]} */
  const opened = [];
  on(EVENTS.openGit, (/** @type {any} */ m) => opened.push(m));
  const press = (/** @type {any} */ card) => card.dispatch('click', { target: { closest: () => ({ getAttribute: () => 'open' }) } });
  press(cardOf(rowOf('a/acme#9', 'W:/trees/two')));
  const waiting = cardOf(rowOf('a/acme#9', 'W:/trees/two'));
  answers['github:branchPulls'] = () => ({ pulls: [pull(9, { mergeUnknown: true })], mine: [9], branches: [] });
  await refreshPulls();
  press(waiting);
  assert.deepEqual(opened.map(m => m.folder), ['W:/trees/two', 'W:/trees/two'], 'also after news');
});

test('an open card lets go of a terminal that went to another branch, and closes when its folder is another repository’s', async () => {
  const one = /** @type {any} */ (state.tabs.get('one'));
  one.interactive = 'codex';
  const row = rowOf('a/acme#1', 'W:/trees/one');
  row.setAttribute('data-pull-tab', 'one');
  const card = cardOf(row);
  assert.match(card.innerHTML, /="ask"/);
  const failing = { checkState: 'failing', checkCount: 1, checks: [{ name: 'x', state: 'failing' }] };
  // Another clone still has it.
  answers['github:branchPulls'] = () => ({ pulls: [pull(1, failing), pull(9)], mine: [9], branches: [{ root: 'W:/trees/two', branch: 'fix-two', number: 1 }] });
  await refreshPulls();
  assert.doesNotMatch(card.innerHTML, /="ask"/);
  assert.equal(isOpen(card), true);
  answers['github:origins'] = m => m.roots.map((/** @type {string} */ root) => ({ root, repo: root === 'W:/trees/one' ? 'b/other' : 'a/acme' }));
  await refreshPulls();
  assert.equal(isOpen(card), false);
});

test('nothing is asked with the setting off and the group hidden', async () => {
  asks = [];
  state.settings.interface.sidebarPulls = 'off';
  state.sidebar.groups = { shown: [], folded: [], hideEmpty: true, order: [] };
  await refreshPulls();
  assert.equal(asked().length, 0);
});
