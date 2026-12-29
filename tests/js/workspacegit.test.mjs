// @ts-check
// Tests for which repository a workspace's Git shows and is called by (js/gitstatus.js, js/gitwindow.js): its folder's,
// else the one its terminals work in; and Git pinned to a terminal's row, which opens on a page of its workspace.
// Run with: node --test tests/js/workspacegit.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
// Where a window of its own is put.
Object.assign(globalThis, { screenX: 0, screenY: 0, innerWidth: 1, innerHeight: 1 });
Object.assign(globalThis.window, { open: () => null });
const { state } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
await import(`${js}gitwindow.js`);
const { hostOf } = await import(`${js}workspacetools.js`);
const { onRowPinClick } = await import(`${js}rowpins.js`);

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
