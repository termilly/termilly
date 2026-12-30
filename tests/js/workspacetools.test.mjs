// @ts-check
// Tests for Git, To do and Notepad pages in a workspace (js/workspacetools.js): what a workspace has, which is in front,
// how wide it is, what comes back after a restart, and that the terminals behind one stay as they were.
// Run with: node --test tests/js/workspacetools.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, behindFocus, emit, EVENTS } = await import(`${js}store.js`);
const { TOOL, addTool, dropTool, toolsOf, toolKey, isFull, liveTools, restoreTools, savedTools, toolCovers, toolsFill } = await import(`${js}workspacetoolrules.js`);
const tools = await import(`${js}workspacetools.js`);
const { WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
const { focusTab, switchWorkspace, setWorkspaceView, closeTab, isCovered, goBackTo, setFront } = await import(`${js}panes.js`);
const { render } = await import(`${js}sidebar.js`);

/** A stand-in tool: what was done with it, in order. @type {string[]} */
let log = [];
let isOut = false;
/** @param {string} kind @returns {any} */
const host = kind => ({
  icon: '<svg></svg>', name: (/** @type {any} */ _, /** @type {any} */ tool) => tool.page ?? kind, count: () => (kind === TOOL.git ? 3 : 0),
  lend: (/** @type {any} */ _, /** @type {any} */ ws, /** @type {any} */ tool) => log.push(`lend ${toolKey(tool)} ${ws.id}`), giveBack: () => log.push(`back ${kind}`),
  focus: () => log.push(`focus ${kind}`), isOut: () => isOut, putAway: () => { isOut = false; log.push(`away ${kind}`); },
  openOut: () => log.push(`window ${kind}`), scrollers: () => [], resized: () => log.push(`resized ${kind}`),
});
for (const kind of Object.values(TOOL)) tools.registerTool(kind, host(kind));

const view = () => ({
  el: globalThis.document.createElement('div'), body: globalThis.document.createElement('div'),
  term: { focus() {}, scrollToBottom() {}, buffer: { active: { viewportY: 0, baseY: 0, cursorY: 0 } } },
});
const leaf = (/** @type {string} */ tabId) => ({ kind: 'leaf', tabId });
/** @param {string} id @param {string} wsId */
function terminal(id, wsId) {
  const tab = /** @type {any} */ ({ id, wsId, name: id, tags: [], profile: 'pwsh', view: view() });
  state.tabs.set(id, tab);
  return tab;
}

/** @type {any} */ let one;
/** @type {any} */ let two;
/** @type {any} */ let first;
beforeEach(() => {
  closeMenus();
  isOut = false;
  for (const ws of state.workspaces) emit(EVENTS.workspaceClosed, ws);
  state.tabs.clear();
  first = terminal('a', 'one');
  terminal('b', 'one');
  terminal('c', 'two');
  one = { id: 'one', name: 'One', color: '#58a6ff', cwd: null, focusId: 'a', view: WORKSPACE_VIEW.focus, root: { kind: 'split', dir: 'row', ratio: 0.5, a: leaf('a'), b: leaf('b') } };
  two = { id: 'two', name: 'Two', color: '#58a6ff', cwd: null, focusId: 'c', view: WORKSPACE_VIEW.focus, root: leaf('c') };
  state.workspaces = [one, two];
  state.activeId = 'one';
  state.notepad.pages = /** @type {any} */ ([{ id: 'p1', name: 'Plan', text: '' }, { id: 'p2', name: 'Notes', text: '' }]);
  log = [];
});
const git = { kind: TOOL.git }, todo = { kind: TOOL.todo };
const page = (/** @type {string} */ id) => ({ kind: TOOL.notepad, page: id });
const keys = (/** @type {any} */ ws) => toolsOf(ws).map(toolKey);

// ---- What a workspace has ----

test('a workspace has Git and To do once, and as many Notepad pages as were sent', () => {
  for (const tool of [git, git, todo, todo, page('p1'), page('p2'), page('p1')]) addTool(one, tool);
  assert.deepEqual(keys(one), ['git', 'todo', 'notepad:p1', 'notepad:p2']);
  dropTool(one, 'todo');
  assert.deepEqual(keys(one), ['git', 'notepad:p1', 'notepad:p2']);
});

test('Git is as wide as the workspace until the width is picked, To do and Notepad as the chat', () => {
  assert.deepEqual([git, todo, page('p1')].map(isFull), [true, false, false]);
  assert.equal(isFull({ ...git, full: false }), false);
  assert.equal(isFull({ ...todo, full: true }), true);
});

test('of several Notepad pages, the one in front is the Notepad itself, else the one shown last, else the first', () => {
  for (const id of ['p1', 'p2']) addTool(one, page(id));
  assert.equal(liveTools(one, []).get(TOOL.notepad)?.page, 'p1');
  assert.equal(liveTools(one, ['notepad:p2']).get(TOOL.notepad)?.page, 'p2');
  one.toolFront = 'notepad:p1';
  assert.equal(liveTools(one, ['notepad:p2']).get(TOOL.notepad)?.page, 'p1');
});

test('saved and restored: widths and the one in front too, but not a page that is gone nor what a damaged file made up', () => {
  for (const tool of [git, page('p1'), page('gone')]) addTool(one, tool);
  one.tools[0].full = false;
  one.toolFront = 'git';
  const saved = JSON.parse(JSON.stringify(savedTools(one)));
  saved.tools.push({ kind: 'other' }, null, 7);
  const back = /** @type {any} */ ({ id: 'one', ...saved });
  restoreTools(back, ['p1', 'p2']);
  assert.deepEqual(back.tools, [{ kind: 'git', full: false }, { kind: 'notepad', page: 'p1' }]);
  assert.equal(back.toolFront, 'git');
  assert.deepEqual(savedTools(two), {});
  const broken = /** @type {any} */ ({ id: 'x', tools: 'no', toolFront: 'git' });
  restoreTools(broken, []);
  assert.deepEqual([toolsOf(broken), broken.toolFront], [[], undefined]);
});

// ---- Sent, moved, removed ----

test('sent to a workspace: it goes there, on the tool, which the workspace borrows', () => {
  tools.sendTool(git, two);
  assert.equal(state.activeId, 'two');
  assert.equal(two.toolFront, 'git');
  assert.ok(toolCovers(two) && isCovered());
  assert.ok(log.includes('lend git two'));
  assert.equal(log.at(-1), 'focus git');
});

test('another workspace in front gives it back, and borrows its own', () => {
  addTool(one, git);
  addTool(two, git);
  switchWorkspace('two');
  switchWorkspace('one');
  assert.deepEqual(log.filter(l => !l.startsWith('focus')), ['lend git two', 'back git', 'lend git one']);
});

test('a Notepad page is in one workspace: sent to another, it leaves the first; Git can be in both', () => {
  for (const tool of [git, page('p1')]) { tools.sendTool(tool, one); tools.sendTool(tool, two); }
  assert.deepEqual([keys(one), keys(two)], [['git'], ['git', 'notepad:p1']]);
});

test('removed, it goes back where it was and the terminal has the focus; nothing is closed or deleted', () => {
  tools.sendTool(page('p1'), one);
  tools.removeTool(one, 'notepad:p1');
  assert.equal(log.at(-1), 'back notepad');
  assert.deepEqual([keys(one), one.toolFront, one.focusId, isCovered()], [[], undefined, 'a', false]);
  assert.equal(state.notepad.pages.length, 2);
});

test('a page closed in the Notepad leaves its workspace', () => {
  tools.sendTool(page('p1'), one);
  state.notepad.pages = state.notepad.pages.filter((/** @type {any} */ p) => p.id !== 'p1');
  emit(EVENTS.notepad);
  assert.deepEqual(keys(one), []);
});

// ---- With the terminals ----

test('in Focus a terminal covered by a tool counts as out of sight, and going to it puts the tool behind', () => {
  tools.sendTool(git, one);
  assert.equal(behindFocus(first), true);
  focusTab(first);
  assert.deepEqual([one.toolFront, behindFocus(first), isCovered()], [undefined, false, false]);
  assert.deepEqual(keys(one), ['git']);
});

test('in Tiles the tools stand beside the terminals: none is covered', () => {
  tools.sendTool(git, one);
  setWorkspaceView(one, WORKSPACE_VIEW.tiles);
  assert.equal(one.toolFront, 'git');
  assert.equal(isCovered(), false);
  assert.equal(tools.isWide(TOOL.git), false);
});

test('a terminal closing behind a tool leaves the user in the tool', () => {
  tools.sendTool(git, one);
  first.view = null; // the stand-in has no terminal to end
  closeTab(first);
  assert.equal(one.toolFront, 'git');
  assert.equal(one.focusId, 'b');
});

test('a terminal that opened by itself puts the user back in the tool', () => {
  tools.sendTool(git, one);
  focusTab(/** @type {any} */ (state.tabs.get('b')));
  goBackTo(one, 'a', 'git');
  assert.deepEqual([one.toolFront, one.focusId], ['git', 'a']);
});

test('a workspace with no terminals shows its tools, or its own page once its name is clicked again', () => {
  one.root = null;
  tools.sendTool(todo, one);
  assert.ok(toolsFill(one));
  switchWorkspace('one'); // as a start does: the tool stays
  assert.equal(one.toolFront, 'todo');
  tools.leaveTools('one');
  assert.equal(one.toolFront, undefined);
  assert.equal(toolsFill(one), false);
});

// ---- The button, windows of their own, the width ----

test('the tool’s button goes to it, and from it back to the terminal; where the workspace has none it opens as before', () => {
  addTool(one, git);
  assert.equal(tools.toggleTool(TOOL.todo), false);
  assert.equal(tools.toggleTool(TOOL.git), true);
  assert.equal(one.toolFront, 'git');
  assert.equal(tools.toggleTool(TOOL.git), true);
  assert.equal(one.toolFront, undefined);
});

test('opened elsewhere it leaves its page, which brings it back when asked', () => {
  tools.sendTool(git, one);
  tools.takeOut(TOOL.git);
  isOut = true;
  assert.equal(log.at(-1), 'back git');
  assert.equal(tools.lentTool(TOOL.git), null);
  log = [];
  tools.goToTool(one, 'git');
  assert.deepEqual(log.slice(0, 2), ['away git', 'lend git one']);
});

test('a page whose tool is elsewhere keeps its name up to date', () => {
  const kept = tools.hostOf(TOOL.git);
  let branch = 'main';
  tools.registerTool(TOOL.git, { ...kept, name: () => branch });
  tools.sendTool(git, one);
  tools.takeOut(TOOL.git);
  const title = made.findLast((/** @type {any} */ el) => el.dataset.tool === 'git').querySelector('.tool-rest .files-title');
  branch = 'live';
  emit(EVENTS.workspaces);
  tools.registerTool(TOOL.git, kept);
  assert.equal(title.text, 'live');
});

test('Open in a window takes it out of the workspace', () => {
  tools.sendTool(git, one);
  tools.openOut(one, one.tools[0]);
  assert.deepEqual([keys(one), log.at(-1)], [[], 'window git']);
});

test('the width is the workspace’s own, and the tool is told', () => {
  tools.sendTool(todo, one);
  assert.equal(tools.isWide(TOOL.todo), false);
  tools.setWide(one, one.tools[0], true);
  assert.equal(tools.isWide(TOOL.todo), true);
  assert.equal(log.at(-1), 'resized todo');
});

test('Open in a window with other pages there: none of them is borrowed on the way', () => {
  for (const id of ['p1', 'p2']) tools.sendTool(page(id), one);
  log = [];
  tools.openOut(one, one.tools[1]);
  assert.deepEqual(log.filter(l => l !== 'focus notepad'), ['back notepad', 'window notepad']);
});

test('from Focus to Tiles and back, a tool as wide as the workspace is told its page changed', () => {
  tools.sendTool(git, one);
  for (const view of [WORKSPACE_VIEW.tiles, WORKSPACE_VIEW.focus]) {
    log = [];
    setWorkspaceView(one, view);
    assert.ok(log.includes('resized git'), view);
  }
});

test('a terminal that opened by itself puts the user back in the tool in Tiles too', () => {
  one.view = WORKSPACE_VIEW.tiles;
  tools.sendTool(git, one);
  focusTab(/** @type {any} */ (state.tabs.get('b')));
  goBackTo(one, 'a', 'git');
  assert.deepEqual([one.toolFront, one.focusId], ['git', 'a']);
  assert.equal(state.tabs.get('b')?.view?.el.classList.contains('tab-hidden'), false);
});

test('back in the tool after such a terminal, the keyboard is where the user was typing', () => {
  tools.sendTool(git, one);
  const pane = made.filter(el => el.dataset.tool === 'git' && el.listeners.focusin).at(-1);
  const field = globalThis.document.createElement('textarea');
  field.isConnected = true;
  field.closest = /** @type {any} */ (() => pane);
  field.focus = () => log.push('focus field');
  pane.dispatch('focusin', { target: field });
  focusTab(first);
  goBackTo(one, 'a', 'git');
  assert.equal(log.at(-1), 'focus field');
});

test('a tool with nothing to open in a window stays in its workspace', () => {
  tools.registerTool(TOOL.git, { ...host(TOOL.git), canOpenOut: () => false });
  tools.sendTool(git, one);
  assert.equal(tools.openOut(one, one.tools[0]), false);
  assert.deepEqual(keys(one), ['git']);
  assert.ok(tools.lentTool(TOOL.git));
  tools.registerTool(TOOL.git, host(TOOL.git));
});

// ---- The sidebar ----

/** The sidebar's list drawn now, as markup. */
function listed() {
  render();
  return made.findLast(el => el.tag === 'template' && el.innerHTML.includes('ws-item'))?.innerHTML ?? '';
}
const toolRows = () => [...listed().matchAll(/<button class="tab-row tool-row( focused)?" data-tool="([^"]+)"/g)].map(([, at, key]) => (at ? `*${key}` : key));

test('its row is under the workspace’s terminals, lit in place of the terminal while it is in front', () => {
  tools.sendTool(page('p1'), one);
  tools.sendTool(git, one);
  const html = listed();
  assert.deepEqual(toolRows(), ['notepad:p1', '*git']);
  assert.ok(html.indexOf('data-tab="b"') < html.indexOf('data-tool='));
  assert.doesNotMatch(html, /<button class="tab-row[^"]* focused[^"]*" data-tab=/);
  assert.match(html, /sent-count">3</);
  focusTab(first);
  assert.deepEqual(toolRows(), ['notepad:p1', 'git']);
});

test('a row’s menu has the widths, Open in a window and Remove; in Tiles no widths', async () => {
  const { toolMenu, placeEntries } = await import(`${js}workspacetoolmenu.js`);
  const labels = (/** @type {any[]} */ entries) => entries.flatMap(e => (e.label ? [`${e.picked ? '*' : ''}${e.label}`] : []));
  addTool(one, git);
  const rest = ['Open in a window', 'Remove from workspace'];
  assert.deepEqual(labels(toolMenu(one, one.tools[0])), ['Column', '*Full width', ...rest]);
  one.view = WORKSPACE_VIEW.tiles;
  assert.deepEqual(labels(toolMenu(one, one.tools[0])), rest);
  assert.deepEqual(labels(placeEntries(TOOL.todo, () => todo)), ['Link to Workspace']);
});

test('Link to Workspace links it to the workspace in front at once, and not to a tmux window’s or with nothing to link', async () => {
  const { sendEntry } = await import(`${js}workspacetoolmenu.js`);
  const entry = sendEntry(todo);
  assert.deepEqual([entry.disabled, entry.submenu], [false, undefined]);
  entry.action();
  assert.deepEqual([keys(one), keys(two), one.toolFront], [['todo'], [], 'todo']);
  assert.equal(sendEntry(null).disabled, true);
  one.tmux = /** @type {any} */ ({});
  assert.equal(sendEntry(todo).disabled, true);
  delete one.tmux;
  setFront({ focus() {}, leave() {} });
  assert.equal(sendEntry(todo).disabled, true, 'New workspace or Settings covers it');
  setFront(null);
});

test('dragged to the sidebar it lands only on the workspace in front, and one that is there already nowhere', async () => {
  const { sendByDrag } = await import(`${js}workspacetoolmenu.js`);
  const drag = sendByDrag(TOOL.todo, () => todo);
  const over = (/** @type {string} */ ws) => {
    /** @type {any} */ (globalThis.document).elementFromPoint = () => ({ closest: () => ({ dataset: { ws }, getBoundingClientRect: () => ({}) }) });
    return drag.at(1, 1)?.side ?? null;
  };
  assert.deepEqual([over('one'), over('two')], ['workspace:one', null]);
  assert.equal(drag.to('workspace:two'), true);
  assert.deepEqual([keys(one), keys(two)], [[], []]);
  drag.to('workspace:one');
  assert.deepEqual(keys(one), ['todo']);
  assert.equal(over('one'), null);
  over('two');
  assert.deepEqual(drag.at(1, 1), { side: 'workspace:two', zone: null, label: '' }, 'a place that does nothing, so no window opens');
  drag.to('workspace:two');
  assert.deepEqual([keys(one), keys(two)], [['todo'], []]);
});
