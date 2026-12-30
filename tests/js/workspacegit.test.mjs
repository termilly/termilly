// @ts-check
// Tests for which repository a workspace's Git shows and is called by (js/gitstatus.js, js/gitwindow.js): its folder's,
// else the one its terminals work in; and Git pinned to a terminal's row, which opens on a page of its workspace.
// Run with: node --test tests/js/workspacegit.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
// Where a window of its own is put.
Object.assign(globalThis, { screenX: 0, screenY: 0, innerWidth: 1, innerHeight: 1 });
Object.assign(globalThis.window, { open: () => null });
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { PAGE } = await import(`${js}protocol.js`);
await import(`${js}gitwindow.js`);
const { hostOf } = await import(`${js}workspacetools.js`);
const { onRowPinClick } = await import(`${js}rowpins.js`);
const { seeChanges, openRepository, resolveInGit } = await import(`${js}worktreedoneacts.js`);

const REPO = 'D:\\code\\app', OTHER = 'D:\\code\\site', PLAIN = 'D:\\code', DEEP = 'D:\\deep';
const GIT = { kind: 'git' };
const named = (/** @type {any} */ ws) => hostOf('git').name(ws, GIT);
const inRepo = (/** @type {string} */ folder, /** @type {string} */ root, /** @type {string} */ branch) => ({ folder, state: { root, branch, changed: 2 } });

const view = () => ({
  el: globalThis.document.createElement('div'), body: globalThis.document.createElement('div'),
  term: { focus() {}, scrollToBottom() {}, buffer: { active: { viewportY: 0, baseY: 0, cursorY: 0 } } },
});

/** A workspace with a terminal in each folder. @param {string | null} cwd @param {(string | object)[]} terminals @returns {any} */
function workspace(cwd, ...terminals) {
  const tabs = terminals.map((t, i) => ({ id: `t${i}`, wsId: 'w', tags: [], profile: 'pwsh', view: view(), ...(typeof t === 'string' ? { cwd: t } : t) }));
  for (const tab of tabs) state.tabs.set(tab.id, /** @type {any} */ (tab));
  const leaves = tabs.map(tab => ({ kind: 'leaf', tabId: tab.id }));
  const root = leaves.reduce((/** @type {any} */ a, b) => (a ? { kind: 'split', dir: 'row', ratio: 0.5, a, b } : b), null);
  const ws = /** @type {any} */ ({ id: 'w', name: 'Visuals', cwd, root, tools: [GIT] });
  state.workspaces = [ws];
  return ws;
}

beforeEach(() => {
  state.tabs.clear();
  state.profiles = /** @type {any} */ ([{ id: 'pwsh' }, { id: 'box', source: 'ssh' }]);
  receiveFromHost({ type: 'git:status', states: [inRepo(REPO, REPO, 'feature/a'), inRepo(`${REPO}\\src`, REPO, 'feature/a'), inRepo(OTHER, OTHER, 'main'), { folder: PLAIN, state: null }] });
});

test('Git is called by the branch of the workspace\'s folder, whatever its terminals are in', () => assert.equal(named(workspace(REPO, OTHER)), 'feature/a'));

test('with no repository in the workspace\'s folder, or no folder, it\'s the one its terminals work in', () => {
  assert.equal(named(workspace(PLAIN, REPO, `${REPO}\\src`)), 'feature/a');
  assert.equal(named(workspace(null, REPO, PLAIN)), 'feature/a');
});

test('terminals in different repositories, or on a server, name none', () => {
  assert.equal(named(workspace(PLAIN, REPO, OTHER)), 'Git');
  assert.equal(named(workspace(PLAIN, { cwd: '/srv/app', remote: { git: { root: '/srv/app', branch: 'live' } } })), 'Git');
  assert.equal(named(workspace(null)), 'Git');
});

// ---- Git pinned to a terminal's row (js/rowpins.js) ----

/** A click on the Git button of a terminal's row. @param {string} id */
const clickGit = id => {
  const button = { dataset: { rowPin: 'git' }, closest: () => ({ dataset: { tab: id } }) };
  return onRowPinClick(/** @type {any} */ ({ target: { closest: () => button } }));
};
const windowOpen = () => hostOf('git').isOut();

test('a terminal\'s Git button opens a page of its workspace, not the window', () => {
  const ws = workspace(REPO, REPO);
  ws.tools = [];
  clickGit('t0');
  assert.deepEqual([ws.tools, ws.toolFront, state.activeId, windowOpen()], [[GIT], 'git', 'w', false]);
});

test('each repository has one page, whichever of its folders the terminals are in', () => {
  const ws = workspace(OTHER, `${REPO}\\src`, REPO, OTHER);
  ws.tools = [];
  for (const id of ['t0', 't1', 't2']) clickGit(id);
  assert.deepEqual(ws.tools, [{ kind: 'git', folder: REPO }, GIT]);
  assert.equal(ws.toolFront, 'git');
});

test('a page already there is kept as it is, with its width', () => {
  const ws = workspace(PLAIN, REPO);
  ws.tools = [{ kind: 'git', full: false }];
  clickGit('t0');
  assert.deepEqual([ws.tools, ws.toolFront], [[{ kind: 'git', full: false }], 'git']);
});

test('a repository known only by a folder in it has one page too', () => {
  const inside = `${DEEP}\\src`;
  receiveFromHost({ type: 'git:status', states: [inRepo(inside, DEEP, 'main')] });
  for (const cwd of [PLAIN, inside]) {
    const ws = workspace(cwd, inside);
    clickGit('t0');
    clickGit('t0');
    assert.deepEqual(ws.tools, [GIT]);
  }
});

test('a terminal on a server, and one in a tmux window, still open the window', () => {
  for (const [terminal, extra] of /** @type {[any, object][]} */ ([[{ cwd: '/srv/app', remote: { git: { root: '/srv/app', branch: 'live' } } }, {}], [{ cwd: REPO, profile: 'box' }, {}], [REPO, { tmux: {} }]])) {
    const ws = Object.assign(workspace(PLAIN, terminal), { tools: [] }, extra);
    clickGit('t0');
    assert.deepEqual([ws.tools, windowOpen()], [[], true]);
    hostOf('git').putAway();
  }
});

// ---- Open in Git on a worktree's done card (js/worktreedoneacts.js) ----

const TREE = 'D:\\code\\app.worktrees\\agent-x';
const WORKTREE = /** @type {any} */ ({ repo: REPO, path: TREE, branch: 'agent/x', base: 'feature/a' });
const WORK = /** @type {any} */ ({ commits: 2, from: 'a1', head: 'h1', files: [{ path: 'a.js', added: 1, removed: 0 }] });
const CHAT = 't0';
const chat = () => /** @type {any} */ (state.tabs.get(CHAT));

/** Answers what the page asks git, and gives the changes it asked for. @returns {Promise<any[]>} */
async function changesAsked() {
  const asked = /** @type {any[]} */ ([]);
  for (let i = 0; i < 20; i++) {
    for (const m of sentToHost.splice(0)) {
      if (m.type === PAGE.gitviewCommit) asked.push({ root: m.root, hash: m.hash, since: m.since });
      const data = m.type === PAGE.gitviewStatus ? { root: m.folder, name: 'app', branch: 'agent/x', staged: [], unstaged: [], untracked: [], conflicted: [] } : m.type === PAGE.gitviewLog ? [] : undefined;
      if (m.requestId) receiveFromHost({ type: 'gitview:reply', requestId: m.requestId, ...(data ? { data } : { error: 'Not here' }) });
    }
    await new Promise(resolve => setImmediate(resolve));
  }
  return asked;
}

test('the card opens its branch on a page of the chat\'s workspace, on everything the branch changed', async () => {
  const ws = workspace(REPO, TREE);
  ws.tools = [];
  sentToHost.length = 0;
  seeChanges(WORKTREE, WORK, undefined, chat());
  assert.deepEqual([ws.tools, ws.toolFront, windowOpen()], [[{ kind: 'git', folder: TREE }], `git:${TREE}`, false]);
  assert.deepEqual(await changesAsked(), [{ root: TREE, hash: 'h1', since: 'a1' }]);
});

test('its page already in front goes to the changes again, and there is still one', async () => {
  const ws = workspace(REPO, TREE);
  ws.tools = [];
  seeChanges(WORKTREE, WORK, undefined, chat());
  await changesAsked();
  seeChanges(WORKTREE, { ...WORK, head: 'h2' }, 'a.js', chat());
  assert.deepEqual(ws.tools, [{ kind: 'git', folder: TREE }]);
  assert.deepEqual(await changesAsked(), [{ root: TREE, hash: 'h2', since: 'a1' }]);
});

test('what is in a merge\'s way opens on the workspace\'s own Git page', () => {
  const ws = workspace(REPO, TREE);
  ws.tools = [];
  openRepository(WORKTREE, chat());
  assert.deepEqual([ws.tools, windowOpen()], [[GIT], false]);
});

test('from a chat in a window of its own, the changes open in the Git window', () => {
  const ws = workspace(REPO, { cwd: TREE, detached: true });
  ws.tools = [];
  seeChanges(WORKTREE, WORK, undefined, chat());
  assert.deepEqual([ws.tools, windowOpen()], [[], true]);
  hostOf('git').putAway();
});

test('and also when the workspace has that branch on a page already', () => {
  const ws = workspace(REPO, { cwd: TREE, detached: true });
  ws.tools = [{ kind: 'git', folder: TREE }];
  seeChanges(WORKTREE, WORK, undefined, chat());
  assert.equal(windowOpen(), true);
  hostOf('git').putAway();
});

test('a commit asked for before the branch\'s changes, answered after them, does not take their place', async () => {
  const ws = workspace(REPO, TREE);
  ws.tools = [];
  seeChanges(WORKTREE, WORK, undefined, chat());
  await changesAsked();
  const { showCommit } = await import(`${js}gitdetails.js`);
  const { gw } = await import(`${js}gitwindowstate.js`);
  const detail = (/** @type {string} */ subject) => ({ hash: 'h1', short: 'h1', subject, body: '', author: 'A', email: '', date: '', parents: [], refs: [], files: [] });
  const first = showCommit('h1'), second = showCommit('h1', { since: 'a1', title: 'On agent/x' });
  const [one, all] = sentToHost.splice(0).filter(m => m.type === PAGE.gitviewCommit);
  receiveFromHost({ type: 'gitview:reply', requestId: all.requestId, data: detail('all') });
  await second.catch(() => {}); // the stub page can't draw the diffs, which come after
  receiveFromHost({ type: 'gitview:reply', requestId: one.requestId, data: detail('one') });
  await first.catch(() => {});
  assert.deepEqual([gw.currentCommit.subject, gw.currentCommit.since], ['all', 'a1']);
});

// ---- Resolve in Git ----

/** Presses it, with a merge that stops at a conflict, and gives the file the resolver asked for. @returns {Promise<string[]>} */
async function resolverAsked() {
  const asked = /** @type {string[]} */ ([]), file = (/** @type {string} */ path) => ({ path, status: 'M' });
  const status = { root: TREE, name: 'app', branch: 'agent/x', staged: [file('a.js')], unstaged: [], untracked: [], conflicted: [file('z.js')], merge: { kind: 'merge' } };
  sentToHost.length = 0;
  void resolveInGit(WORKTREE, 'feature/a', chat(), globalThis.document);
  for (let i = 0; i < 20; i++) {
    for (const m of sentToHost.splice(0)) {
      if (m.type === PAGE.gitviewConflict) asked.push(m.path);
      if (m.type === PAGE.worktreeUpdate) receiveFromHost({ type: 'worktree:reply', requestId: m.requestId, ok: true, updated: false });
      else if (m.requestId) receiveFromHost({ type: 'gitview:reply', requestId: m.requestId, ...(m.type === PAGE.gitviewStatus ? { data: status } : { error: 'Not here' }) });
    }
    await new Promise(resolve => setImmediate(resolve));
  }
  return asked;
}

test('Resolve in Git fills the chat’s workspace with the page, at the conflict, also with the conflicts folded', async () => {
  for (const view of ['tiles', 'focus', 'agentic']) {
    const ws = workspace(REPO, TREE);
    Object.assign(ws, { view, focusId: CHAT, tools: [{ kind: 'git', folder: TREE, full: false }] });
    state.settings.uiState.gitFolded = ['conflicted'];
    assert.deepEqual([...new Set(await resolverAsked())], ['z.js'], view);
    assert.deepEqual([ws.tools, ws.toolFront, windowOpen()], [[{ kind: 'git', folder: TREE, full: true }], `git:${TREE}`, false]);
    assert.equal(ws.view, view === 'tiles' ? 'focus' : view, 'Tiles would leave it a tile');
    assert.deepEqual(state.settings.uiState.gitFolded, []);
  }
});

test('Resolve in Git from a chat in a window of its own opens the Git window at the conflict', async () => {
  const ws = workspace(REPO, { cwd: TREE, detached: true });
  ws.tools = [];
  state.settings.uiState.gitFolded = ['conflicted'];
  assert.deepEqual([...new Set(await resolverAsked())], ['z.js']);
  assert.deepEqual([ws.tools, ws.view, windowOpen()], [[], undefined, true]);
  hostOf('git').putAway();
});

// ---- A branch named in a chat (js/compactlinks.js) ----

test('Git asked for a branch shows that branch, not the first; one deleted here shows origin’s, one gone the first', async () => {
  const branches = ['refs/heads/feature/a', 'refs/heads/main', 'refs/remotes/origin/fix/b'].map((ref, i) => ({ ref, name: ref, current: !i, remote: i === 2, short: 'a1', date: '', subject: '' }));
  const status = { root: REPO, name: 'app', branch: 'feature/a', staged: [], unstaged: [], untracked: [], conflicted: [] };
  /** @type {Record<string, any>} */
  const answers = { [PAGE.gitviewStatus]: status, [PAGE.gitviewBranches]: branches, [PAGE.gitviewLog]: [] };
  for (const [asked, shown] of [['refs/remotes/origin/fix/b', 'refs/remotes/origin/fix/b'], ['refs/heads/fix/b', 'refs/remotes/origin/fix/b'], ['refs/heads/gone', 'refs/heads/feature/a']]) {
    sentToHost.length = 0;
    emit(EVENTS.openGit, { folder: REPO, show: 'branches', branch: asked });
    const logs = [];
    for (let i = 0; i < 20; i++) {
      for (const m of sentToHost.splice(0)) {
        if (m.type === PAGE.gitviewLog) logs.push(m.ref);
        if (m.requestId) receiveFromHost({ type: 'gitview:reply', requestId: m.requestId, ...(answers[m.type] ? { data: answers[m.type] } : { error: 'Not here' }) });
      }
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.deepEqual(logs, [shown]);
  }
});
