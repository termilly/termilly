// @ts-check
// Tests for the sidebar's Windows group (js/sidebarwindows.js): which windows it lists and what of them is in a
// workspace, its arrows and closes, its two settings, and a workspace's Git per worktree.
// Run with: node --test tests/js/sidebarwindows.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { HOST } = await import(`${js}protocol.js`);
const { WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
await import(`${js}gitwindow.js`);
const { gw } = await import(`${js}gitwindowstate.js`);
const { TOOL, toolsOf, toolKey, addTool, restoreTools, savedTools } = await import(`${js}workspacetoolrules.js`);
const tools = await import(`${js}workspacetools.js`);
const { registerWindow, WINDOW } = await import(`${js}windowlist.js`);
const { toolRowsHtml } = await import(`${js}workspacetoolrows.js`);
const { windowRowsHtml, windowCount, onWindowClick, windowMenuItems, toolsUnderTerminals } = await import(`${js}sidebarwindows.js`);
const { groupsHtml, onGroupClick } = await import(`${js}sidebargroups.js`);
const { GROUP } = await import(`${js}sidebargrouprules.js`);

/** What the stand-in windows were asked, in order. @type {string[]} */
let log = [];
/** @type {Set<string>} */
let open = new Set();
for (const kind of [WINDOW.notepad, WINDOW.todo, WINDOW.schedules]) {
  registerWindow(kind, { label: kind, icon: '<svg></svg>', isOpen: () => open.has(kind), open: () => log.push(`open ${kind}`), close: () => log.push(`close ${kind}`), count: () => (kind === WINDOW.todo ? 61 : 0) });
}
tools.registerTool(TOOL.notepad, /** @type {any} */ ({ label: 'Notepad', icon: '<svg></svg>', name: (/** @type {any} */ _, /** @type {any} */ tool) => state.notepad.pages.find((/** @type {any} */ p) => p.id === tool.page)?.name,
  lend() {}, giveBack() {}, focus() {}, isOut: () => false, putAway() {}, openOut: () => true, scrollers: () => [] }));

const REPO = 'W:/app', TREE = 'W:/app-worktrees/task-3', OTHER = 'W:/site';
const repo = (/** @type {string} */ root, /** @type {object} */ more) => ({ folder: root, state: { root, ...more } });
/** @type {any} */ let one;
/** @type {any} */ let two;
beforeEach(() => {
  log = [];
  open = new Set([WINDOW.notepad, WINDOW.schedules]);
  one = { id: 'one', name: 'Builder', color: '#58a6ff', cwd: REPO, view: WORKSPACE_VIEW.focus, root: null };
  two = { id: 'two', name: 'Website', color: '#58a6ff', cwd: OTHER, view: WORKSPACE_VIEW.focus, root: null };
  state.workspaces = [one, two];
  state.activeId = 'one';
  state.notepad.pages = /** @type {any} */ ([{ id: 'p1', name: '1.11.0 <status>', text: '' }]);
  state.sidebar = { open: true, groups: /** @type {any} */ ({ shown: [GROUP.windows], folded: [], hideEmpty: true, order: [] }) };
  Object.assign(state.settings.interface, { windowsUnderTerminals: true, windowPlaceInline: false });
  hear(JSON.stringify({ type: HOST.gitStatus, states: [repo(REPO, { branch: 'main', changed: 4 }), repo(TREE, { branch: 'agent/task-3', changed: 1, worktree: true }), repo(OTHER, { branch: 'live' })] }));
});

/** A click on what carries these attributes, by name. @param {Record<string, string>} on */
const at = on => /** @type {any} */ ({ target: { closest: (/** @type {string} */ sel) => {
  const name = sel.slice(1, -1);
  return name in on ? { getAttribute: (/** @type {string} */ a) => on[a] ?? null } : null;
} } });
const kid = (/** @type {any} */ ws, /** @type {any} */ tool) => ({ 'data-tool': toolKey(tool), 'data-tool-ws': ws.id });
const names = () => [...windowRowsHtml(false).matchAll(/<span class="name">([^<]+)</g)].map(m => m[1]);
const keys = (/** @type {any} */ ws) => toolsOf(ws).map(toolKey);
const git = { kind: TOOL.git }, tree = { kind: TOOL.git, folder: TREE }, page = { kind: TOOL.notepad, page: 'p1' };

test('it lists the windows that are open, and one that is closed while a workspace has something of it', () => {
  assert.deepEqual(names(), ['notepad', 'schedules']);
  addTool(one, git);
  assert.deepEqual(names(), ['notepad', 'Git', 'main', 'schedules']);
  assert.match(windowRowsHtml(false), /win-root open shut" data-window="git"/);
  assert.equal(windowCount(), 3, 'a closed window is not counted, what is under it is');
  assert.match(groupsHtml(), /<span>Windows<\/span><i>3<\/i>/);
});

test('Notepad pages, and Git per branch and worktree, stand under theirs with their workspace on a line of its own', () => {
  for (const tool of [page, git, tree]) addTool(one, tool);
  addTool(two, git);
  assert.deepEqual(names(), ['notepad', '1.11.0 &lt;status&gt;', 'Git', 'main', 'agent/task-3', 'live', 'schedules']);
  const html = windowRowsHtml(false);
  assert.match(html, /<span class="win-text"><span class="name">main<\/span><span class="sg-what">Builder<\/span><\/span><span class="sg-end">4</);
  assert.match(html, /agent\/task-3<\/span><span class="sg-what">Builder, worktree<\/span><\/span><span class="sg-end">1</);
  state.settings.interface.windowPlaceInline = true;
  assert.doesNotMatch(windowRowsHtml(false), /win-text/);
  assert.match(windowRowsHtml(false), /<\/span><span class="name">main<\/span><span class="sg-what">Builder<\/span>/);
});

test('by workspace, the open windows come first, then what each workspace has, without its name', () => {
  for (const tool of [page, git, tree]) addTool(one, tool);
  addTool(two, git);
  state.sidebar.groups = /** @type {any} */ ({ ...state.sidebar.groups, byWorkspace: [GROUP.windows] });
  const html = groupsHtml();
  assert.deepEqual([...html.matchAll(/data-group-workspace[^>]*>([^<]*)<|<span class="name">([^<]*)</g)].map(m => m[2] ?? `[${m[1]}]`),
    ['notepad', 'schedules', '[Builder]', '1.11.0 &lt;status&gt;', 'main', 'agent/task-3', '[Website]', 'live']);
  assert.deepEqual([...html.matchAll(/class="sg-what">([^<]*)</g)].map(m => m[1]), ['worktree']);
  assert.doesNotMatch(html, /data-window-fold/, 'nothing is under a window');
});

test('the arrow only folds, and it is kept; a click on the row opens the window', () => {
  addTool(one, page);
  const root = { 'data-window': WINDOW.notepad };
  assert.equal(onWindowClick(at({ ...root, 'data-window-fold': WINDOW.notepad })), true);
  assert.deepEqual(state.sidebar.foldedWindows, [WINDOW.notepad]);
  assert.deepEqual(names(), ['notepad', 'schedules']);
  assert.match(windowRowsHtml(false), /aria-expanded="false".*<span class="name">notepad<\/span><span class="sg-end">1</);
  assert.deepEqual(log, []);
  onWindowClick(at(root));
  assert.deepEqual(log, ['open notepad']);
  onWindowClick(at({ ...root, 'data-window-fold': WINDOW.notepad }));
  assert.deepEqual(state.sidebar.foldedWindows, []);
});

test('the x closes a window and leaves what workspaces have of it; on one of those it takes only that out', () => {
  for (const tool of [page, git]) addTool(one, tool);
  onWindowClick(at({ 'data-window': WINDOW.notepad, 'data-window-close': '' }));
  assert.deepEqual([log, keys(one)], [['close notepad'], ['notepad:p1', 'git']]);
  onWindowClick(at({ ...kid(one, page), 'data-window-close': '' }));
  assert.deepEqual([log, keys(one), state.notepad.pages.length], [['close notepad'], ['git'], 1]);
});

test('a click elsewhere on what a workspace has is that row’s own, and one outside is none of these', () => {
  addTool(one, git);
  assert.equal(onWindowClick(at(kid(one, git))), false);
  assert.equal(onWindowClick(at({})), false);
  assert.equal(onGroupClick(at({})), false);
});

test('an open window’s menu closes it; a closed one has none', () => {
  /** @type {any} */ (windowMenuItems(at({ 'data-window': WINDOW.notepad })))[0].action();
  assert.deepEqual(log, ['close notepad']);
  assert.equal(windowMenuItems(at({ 'data-window': WINDOW.todo })), null);
});

test('a workspace’s own rows stay under its terminals, unless turned off while the Windows group shows them', () => {
  assert.equal(toolsUnderTerminals(), true);
  state.settings.interface.windowsUnderTerminals = false;
  assert.equal(toolsUnderTerminals(), false);
  /** @type {any} */ (state.sidebar.groups).shown = [];
  assert.equal(toolsUnderTerminals(), true, 'nothing else would list them');
});

// ---- Git per worktree ----

test('a workspace has its own Git and one per worktree, and they come back after a restart', () => {
  for (const tool of [git, tree, tree]) addTool(one, tool);
  assert.deepEqual(keys(one), ['git', `git:${TREE}`]);
  const back = /** @type {any} */ ({ id: 'one', ...JSON.parse(JSON.stringify(savedTools(one))) });
  back.tools.push({ kind: 'git', folder: 7 }, { kind: 'todo', folder: TREE });
  restoreTools(back, []);
  assert.deepEqual(back.tools, [{ kind: 'git' }, { kind: 'git', folder: TREE }, { kind: 'todo' }]);
});

test('Git sent to a workspace: the worktree shown where it is the same repository, else that workspace’s own', () => {
  gw.worktrees = /** @type {any} */ ([{ path: REPO, main: true }, { path: TREE }]);
  const taken = (/** @type {any} */ tool, /** @type {any} */ ws) => tools.hostOf(TOOL.git).forWorkspace?.(tool, ws);
  assert.deepEqual(taken(tree, one), tree);
  assert.deepEqual(taken({ kind: TOOL.git, folder: REPO }, one), git);
  assert.deepEqual(taken(tree, two), git);
  assert.deepEqual(taken(git, one), git);
  addTool(one, tree);
  assert.deepEqual(taken({ kind: TOOL.git, folder: 'W:\\app-worktrees\\task-3' }, one), tree, 'the same folder written another way is the same page');
});

test('a worktree’s Git moved to a workspace in that same folder is that workspace’s own Git, not a second one', () => {
  addTool(one, tree);
  two.cwd = 'W:\\app-worktrees\\task-3';
  addTool(two, git);
  const [moved] = one.tools;
  tools.removeTool(one, toolKey(moved));
  tools.placeTool(moved, two);
  assert.deepEqual([keys(one), keys(two)], [[], ['git']]);
});

test('a clean worktree that goes with its last terminal takes its Git out too', async () => {
  await import(`${js}worktreeclose.js`);
  addTool(one, tree);
  globalThis.window.external.sendMessage = /** @type {any} */ ((/** @type {string} */ text) => {
    const { type, requestId } = JSON.parse(text);
    if (type === 'worktree:work') hear(JSON.stringify({ type: 'answer', requestId, ok: true, work: { commits: 0, uncommitted: 0, base: 'main', exists: true } }));
  });
  emit(EVENTS.tabClosed, { id: 't', wsId: 'one', worktree: { repo: REPO, path: TREE, branch: 'agent/task-3' } });
  await new Promise(r => setImmediate(r));
  assert.deepEqual(keys(one), []);
});

test('a worktree about to be removed takes its Git out of the workspace, and only that', () => {
  for (const tool of [git, tree]) addTool(one, tool);
  emit(EVENTS.worktreeRemoving, 'W:\\app-worktrees\\task-3');
  assert.deepEqual(keys(one), ['git']);
});

test('Git under a workspace says the branch checked out there, and follows it; Git where none is known', () => {
  const rows = () => [...toolRowsHtml(one, false).matchAll(/<span class="name">([^<]+)</g)].map(m => m[1]);
  for (const tool of [git, tree]) addTool(one, tool);
  assert.deepEqual(rows(), ['main', 'agent/task-3']);
  hear(JSON.stringify({ type: HOST.gitStatus, states: [repo(REPO, { branch: 'feature/a<b' })] }));
  assert.deepEqual(rows(), ['feature/a&lt;b', 'agent/task-3']);
  hear(JSON.stringify({ type: HOST.gitStatus, states: [{ folder: REPO, state: null }] }));
  assert.deepEqual(rows(), ['Git', 'agent/task-3']);
});

test('the x that comes with the pointer takes no more height than the icon, so the row stays as tall and nothing moves', async () => {
  const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/sidebargroups.css', import.meta.url), 'utf8');
  const px = (/** @type {string} */ rule, /** @type {RegExp} */ of) => Number(css.match(new RegExp(`^\\${rule} \\{[^}]*`, 'm'))?.[0].match(of)?.[1] ?? 0);
  const closeHeight = px('.win-close', / height: (\d+)px/), margin = px('.win-close', / margin: (-?\d+)px 0 \1px auto/);
  assert.ok(closeHeight > 0);
  assert.ok(closeHeight + 2 * margin <= px('.sg-icon', / height: (\d+)px/));
});
