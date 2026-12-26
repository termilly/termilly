// Tests for the menu bar's commands in the page, and what it tells the host can be done (src/Termilly.Desktop/wwwroot/js/menubar.js).
// On macOS; tests/js/menubarelsewhere.test.mjs has the other systems. Run with: node --test tests/js/menubar.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const { document, window, navigator } = /** @type {any} */ (globalThis);
navigator.platform = 'MacIntel';

/** A window's listeners, or a document's, and what runs them. @param {any} target */
function listening(target) {
  const listeners = /** @type {Array<[string, (e: any) => void]>} */ ([]);
  target.addEventListener = (/** @type {string} */ type, /** @type {(e: any) => void} */ fn) => { listeners.push([type, fn]); };
  target.fire = (/** @type {string} */ type) => { for (const [on, fn] of listeners) if (on === type) fn({ type }); };
  return target;
}
listening(document);
listening(window);
Object.assign(window, { setInterval, open: () => null });
document.documentElement.attributes = [];
document.adoptNode = () => {};

const { receiveFromHost } = await import('../../src/Termilly.Desktop/wwwroot/js/host.js');
const { MENU_COMMAND } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { PAGE, HOST } = await import('../../src/Termilly.Desktop/wwwroot/js/protocol.js');
const { state, emit, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { setFront } = await import('../../src/Termilly.Desktop/wwwroot/js/panes.js');
const { detach, closeWindow, frontDoc, hereDoc, windowsOnScreen } = await import('../../src/Termilly.Desktop/wwwroot/js/windows.js');
const { keyCommands } = await import('../../src/Termilly.Desktop/wwwroot/js/keycommands.js');
const { chordOf, commandOf, needsModifier } = await import('../../src/Termilly.Desktop/wwwroot/js/keymap.js');
const { initMenuBar } = await import('../../src/Termilly.Desktop/wwwroot/js/menubar.js');

const WORKSPACE = 'w1';
const PANE = '.pane[data-tab]';
const LAYER = '.ws-layer';

/** What ran, in order: the function's name, then what it was given. @type {any[][]} */
let ran = [];
const noting = (/** @type {string} */ name) => (/** @type {any[]} */ ...given) => { ran.push([name, ...given]); };
const actions = /** @type {any} */ (new Proxy({}, { get: (_, name) => noting(String(name)) }));
const { fontLarger, fontSmaller, fontReset } = MENU_COMMAND;
initMenuBar(keyCommands(actions), Object.fromEntries([fontLarger, fontSmaller, fontReset].map(id => [id, noting(id)])));

/** What the host was told can be done, each time. */
const told = () => sentToHost.filter(m => m.type === PAGE.menuState).map(({ canChange, canSplit, canSelect }) => ({ canChange, canSplit, canSelect }));
/** Lets what waits for the moment to be over run. */
const settle = () => mock.timers.tick(1);
const ALL = { canChange: true, canSplit: true, canSelect: true };
const NONE = { canChange: false, canSplit: false, canSelect: false };
/** A terminal that's only looked at: a team member's, or Scratch. */
const SELECT = { ...NONE, canSelect: true };
/** One that isn't the workspace's in front. */
const NO_SPLIT = { ...ALL, canSplit: false };

settle();
const toldAtStart = told();

/** The rows in sight: text on the first three, the cursor on the last of them, and empty ones under it. */
const LINES = ['$ lk', 'command not found', '$'];
const SCREEN_ROWS = 10;
/** The rows above the ones in sight. */
const SCROLLED = 5;
/** Select All takes these, as Select all does on every system: from the first row, scrolled away or not, to the prompt. */
const WHOLE_OUTPUT = [0, SCROLLED + LINES.length - 1];

/** An xterm that notes what's selected in it. @param {string} id */
const xterm = id => ({
  rows: SCREEN_ROWS,
  buffer: { active: { viewportY: SCROLLED, baseY: SCROLLED, cursorY: LINES.length - 1, getLine: (/** @type {number} */ y) => ({ translateToString: () => LINES[y - SCROLLED] ?? '' }) } },
  selectLines: noting(`select ${id}`),
  selectAll: noting(`select ${id} whole`),
});

/** A terminal. @param {string} id @param {object} [more] */
function terminal(id, more = {}) {
  const tab = /** @type {any} */ ({ id, wsId: WORKSPACE, tags: [], view: { term: xterm(id) }, ...more });
  state.tabs.set(id, tab);
  return tab;
}

/** Gives the keys to an element in a terminal's pane. @param {any} tab @param {any} [doc] its window's */
function focusIn(tab, doc = document) {
  doc.activeElement = {
    ownerDocument: doc,
    closest: (/** @type {string} */ selector) => (selector === PANE || (selector === LAYER && doc === document && tab.wsId) ? { dataset: { tab: tab.id } } : null),
  };
  doc.fire('focusin');
}

/** Brings a window to the front. @param {any} doc */
function bringToFront(doc) {
  for (const d of windows) d.hasFocus = () => d === doc;
  doc.defaultView.fire('focus');
}

/** The main window's document, and each detached one's. @type {any[]} */
let windows = [document];

/** A window of its own for something, in front. @param {string} key */
async function ownWindow(key) {
  const doc = listening({ title: '', body: { append: () => {} }, head: { children: [], insertAdjacentHTML: () => {} }, documentElement: { attributes: [] }, activeElement: null });
  const win = listening({ name: '', closed: false, document: doc, close: () => { win.closed = true; } });
  doc.defaultView = win;
  window.open = (/** @type {string} */ _, /** @type {string} */ name) => Object.assign(win, { name });
  const el = /** @type {any} */ ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }) });
  globalThis.location ??= /** @type {any} */ ({ href: 'https://termilly.local/' });
  detach(key, { el, title: key, onClosed: () => {}, place: { x: 0, y: 0 } });
  windows.push(doc);
  bringToFront(doc);
  // Its (no) styles load, then it's ready.
  await new Promise(resolve => setImmediate(resolve));
  return doc;
}

/** What a menu item runs. @param {string} id */
function pick(id) {
  ran = [];
  receiveFromHost({ type: HOST.menuCommand, id });
  return ran;
}

/** What the host is told once something happened. @param {() => void} [happens] */
function toldAfter(happens = () => {}) {
  settle();
  sentToHost.length = 0;
  happens();
  settle();
  return told();
}

/** The terminal the workspace has in front, and another of its terminals. @type {any} */
let front;
/** @type {any} */
let other;

beforeEach(() => {
  for (const doc of windows.slice(1)) closeWindow(doc.defaultView.name.replace(/^.*?(?=own)/, ''));
  windows = [document];
  document.hidden = false;
  bringToFront(document);
  state.tabs.clear();
  state.workspaces = /** @type {any} */ ([{ id: WORKSPACE, name: 'one', focusId: 'front', root: null }]);
  state.activeId = WORKSPACE;
  setFront(null);
  front = terminal('front');
  other = terminal('other');
  focusIn(front);
  settle();
});

/** What each item runs, with the keys in the terminal in front. @type {Record<string, () => any[]>} */
const RUNS = {
  newTerminal: () => ['newTerminal'],
  newWorkspace: () => ['newWorkspace'],
  splitRight: () => ['splitRight'],
  splitDown: () => ['splitDown'],
  renameTerminal: () => ['renameTerminal', front],
  closeTerminal: () => ['closeTerminal', front],
  toggleSidebar: () => ['toggleSidebar'],
  search: () => ['search'],
  inbox: () => ['inbox'],
  notepad: () => ['toggleNotepad'],
  todo: () => ['toggleTodo'],
  files: () => ['toggleFiles', front],
  git: () => ['openGit', front],
  schedules: () => ['toggleSchedules'],
  settings: () => ['settings'],
  fontLarger: () => ['fontLarger', document.activeElement],
  fontSmaller: () => ['fontSmaller', document.activeElement],
  fontReset: () => ['fontReset', document.activeElement],
  selectAllText: () => ['select front', ...WHOLE_OUTPUT],
};
const { closeTerminal, renameTerminal, splitRight, splitDown, selectAllText } = MENU_COMMAND;

test('every command of the menu bar has its test here', () => {
  assert.deepEqual(Object.keys(RUNS).sort(), [...MENU_COMMAND.all].sort());
});

for (const [id, expected] of Object.entries(RUNS)) {
  test(`${id} runs once, for the terminal with the keys`, () => {
    assert.deepEqual(pick(id), [expected()]);
  });
}

test('an id that isn’t the menu bar’s does nothing, a shortcut’s or an object’s own name either', () => {
  for (const id of ['nothing', '', 'all', 'scratch', 'selectAll', 'constructor', 'toString', '__proto__']) assert.deepEqual(pick(id), [], id);
});

test('a terminal that isn’t the one in front is closed and renamed, not split', () => {
  assert.deepEqual(toldAfter(() => focusIn(other)), [NO_SPLIT]);
  assert.deepEqual(pick(closeTerminal), [['closeTerminal', other]]);
  assert.deepEqual(pick(splitRight), []);
});

test('with nothing focused, the commands are for the terminal in front', () => {
  document.activeElement = null;
  assert.deepEqual(pick(closeTerminal), [['closeTerminal', front]]);
  assert.deepEqual(pick(splitDown), [['splitDown']]);
});

/** Close, Rename and the splits change no terminal. */
function changesNothing() {
  assert.deepEqual(pick(closeTerminal), [['closeTerminal', null]]);
  assert.deepEqual(pick(renameTerminal), [['renameTerminal', null]]);
  assert.deepEqual(pick(splitRight), []);
  assert.deepEqual(pick(splitDown), []);
}

test('a team member’s terminal is left alone, also as the one its workspace has in front', () => {
  const member = terminal('member', { team: { run: 'r1', member: 'b1' } });
  assert.deepEqual(toldAfter(() => focusIn(member)), [SELECT]);
  changesNothing();
  assert.deepEqual(pick(selectAllText), [['select member', ...WHOLE_OUTPUT]]);
  state.workspaces[0].focusId = member.id;
  assert.deepEqual(toldAfter(() => emit(EVENTS.focus, member)), []);
  changesNothing();
});

test('Scratch is left alone', () => {
  assert.deepEqual(toldAfter(() => focusIn(terminal('scratch', { wsId: null }))), [SELECT]);
  changesNothing();
  assert.deepEqual(pick(selectAllText), [['select scratch', ...WHOLE_OUTPUT]]);
});

test('a covered workspace’s terminal is left alone, with the keys still in it too', () => {
  const cover = () => { setFront({ focus: () => {}, leave: () => {} }); emit(EVENTS.teamPage); };
  assert.deepEqual(toldAfter(cover), [NONE]);
  changesNothing();
  document.activeElement = null;
  changesNothing();
  assert.deepEqual(toldAfter(() => { setFront(null); emit(EVENTS.teamPage); }), [ALL]);
});

test('an empty workspace has nothing to split from the menu', () => {
  const empty = () => {
    state.tabs.clear();
    state.workspaces[0].focusId = null;
    document.activeElement = null;
    emit(EVENTS.workspaces);
  };
  assert.deepEqual(toldAfter(empty), [NONE]);
  changesNothing();
});

test('in a terminal’s own window, the commands are for that one', async () => {
  const detached = terminal('detached');
  const doc = await ownWindow('own1');
  assert.deepEqual(toldAfter(() => focusIn(detached, doc)), [NO_SPLIT]);
  assert.deepEqual(pick(closeTerminal), [['closeTerminal', detached]]);
  assert.deepEqual(pick(selectAllText), [['select detached', ...WHOLE_OUTPUT]]);
  assert.deepEqual(pick(splitRight), []);
  assert.deepEqual(toldAfter(() => bringToFront(document)), [ALL]);
  assert.deepEqual(pick(closeTerminal), [['closeTerminal', front]]);
});

test('in a tool’s own window there’s no terminal', async () => {
  assert.deepEqual(toldAfter(), []);
  sentToHost.length = 0;
  await ownWindow('own2');
  settle();
  assert.deepEqual(told(), [NONE]);
  changesNothing();
});

test('the window in front is the one with the focus, whichever the user was in last', async () => {
  const doc = await ownWindow('own3');
  assert.ok(frontDoc() === doc);
  // It opened behind the main window, which never lost the focus.
  for (const d of windows) d.hasFocus = () => d === document;
  assert.ok(hereDoc() === doc, 'menus and dialogs open where they did');
  assert.ok(frontDoc() === document);
});

test('while no window says it has the focus, the one in front stays the last one, unless it’s minimized or closed', async () => {
  const doc = await ownWindow('own4');
  for (const d of windows) d.hasFocus = () => false;
  assert.ok(frontDoc() === doc);
  doc.hidden = true;
  assert.ok(frontDoc() === document);
  const another = await ownWindow('own6');
  bringToFront(doc); // the last one, though minimized
  for (const d of windows) d.hasFocus = () => false;
  document.hidden = true;
  assert.ok(frontDoc() === another, 'the main window minimized too');
  another.hidden = true;
  document.hidden = false;
  // A minimized window may go on saying it has the focus.
  doc.hasFocus = () => true;
  assert.ok(frontDoc() === document);
  doc.hidden = false;
  assert.ok(frontDoc() === doc);
  doc.defaultView.closed = true;
  assert.ok(frontDoc() === document);
});

test('a window minimized or back tells the host again', async () => {
  const doc = await ownWindow('own5');
  const minimize = () => { doc.hidden = true; doc.fire('visibilitychange'); };
  assert.deepEqual(toldAfter(minimize), [ALL]);
  assert.deepEqual(toldAfter(() => { doc.hidden = false; doc.fire('visibilitychange'); }), [NONE]);
});

test('with the last window in sight minimized, no terminal is changed until it’s back', () => {
  const minimize = () => { document.hidden = true; document.fire('visibilitychange'); };
  const restore = () => { document.hidden = false; document.fire('visibilitychange'); };
  // The keys stay in its terminal, or nowhere: then they'd be for the workspace's own.
  for (const focused of [document.activeElement, null]) {
    document.activeElement = focused;
    assert.deepEqual(toldAfter(minimize), [NONE]);
    changesNothing();
    assert.deepEqual(pick(MENU_COMMAND.newTerminal), [['newTerminal']], 'what needs no terminal still runs');
    assert.deepEqual(toldAfter(restore), [ALL]);
    assert.deepEqual(pick(closeTerminal), [['closeTerminal', front]]);
  }
});

test('with the main window minimized, then a terminal’s own, neither terminal is changed until one is back', async () => {
  const detached = terminal('detached');
  const doc = await ownWindow('own7');
  focusIn(detached, doc);
  document.hidden = true;
  settle();
  assert.deepEqual(toldAfter(() => { doc.hidden = true; doc.fire('visibilitychange'); }), [NONE]);
  assert.ok(frontDoc() === null);
  changesNothing();
  assert.deepEqual(toldAfter(() => { doc.hidden = false; doc.fire('visibilitychange'); }), [NO_SPLIT]);
  assert.deepEqual(pick(closeTerminal), [['closeTerminal', detached]]);
});

/** Gives the keys to a text field. @param {{ value?: string, tab?: any }} [field] tab: the terminal whose pane it's in (an agent view's prompt box) */
function focusField({ value = 'words', tab = null } = {}) {
  const field = { ownerDocument: document, value, closest: (/** @type {string} */ selector) => (selector.startsWith('textarea') ? field : selector === PANE && tab ? { dataset: { tab: tab.id } } : null) };
  document.activeElement = field;
  document.execCommand = noting('in the field');
  document.fire('focusin');
}

test('Select All in a text field selects its text, not the terminal’s', () => {
  assert.deepEqual(toldAfter(() => focusField()), []);
  assert.deepEqual(pick(selectAllText), [['in the field', 'selectAll']]);
  focusField({ value: '' });
  assert.deepEqual(pick(selectAllText), [['in the field', 'selectAll']], 'an empty one leaves the terminal alone too');
});

test('Select All in an agent view’s prompt box selects what’s written there, or with nothing written the terminal’s text', () => {
  focusField({ tab: front });
  assert.deepEqual(pick(selectAllText), [['in the field', 'selectAll']]);
  focusField({ tab: front, value: '' });
  assert.deepEqual(pick(selectAllText), [['select front', ...WHOLE_OUTPUT]]);
});

test('Select All with no terminal is only for a text field', () => {
  const empty = () => { state.tabs.clear(); state.workspaces[0].focusId = null; document.activeElement = null; emit(EVENTS.workspaces); };
  assert.deepEqual(toldAfter(empty), [NONE]);
  assert.deepEqual(pick(selectAllText), []);
  assert.deepEqual(toldAfter(() => focusField()), [SELECT]);
});

test('the host is told once at the start', () => {
  assert.deepEqual(toldAtStart, [NONE]);
});

test('the host isn’t told again while nothing it shows changed', () => {
  const same = () => {
    emit(EVENTS.workspaces);
    settle();
    emit(EVENTS.focus, front);
    settle();
    document.fire('focusin');
  };
  assert.deepEqual(toldAfter(same), []);
});

test('the focus moving from a terminal to another is told once it’s there', () => {
  const move = () => {
    document.activeElement = null;
    state.workspaces[0].focusId = null;
    document.fire('focusout');
    state.workspaces[0].focusId = other.id;
    focusIn(other);
  };
  assert.deepEqual(toldAfter(move), []);
});

test('the last terminal closing, and one opening, are told', () => {
  const close = () => {
    state.tabs.clear();
    document.activeElement = null;
    emit(EVENTS.tabClosed, front);
  };
  assert.deepEqual(toldAfter(close), [NONE]);
  assert.deepEqual(toldAfter(() => { terminal('front'); emit(EVENTS.workspaces); }), [ALL]);
});

test('Cmd+, is the menu’s: no shortcut of the page has it, and Ctrl+, still opens Settings', () => {
  const comma = { code: 'Comma', key: ',', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
  const cmd = chordOf(/** @type {any} */ ({ ...comma, metaKey: true }));
  assert.equal(commandOf(cmd), null);
  assert.notEqual(needsModifier(String(cmd)), '', 'nor can Settings give a shortcut those keys');
  assert.equal(commandOf(chordOf(/** @type {any} */ ({ ...comma, ctrlKey: true }))), MENU_COMMAND.settings);
});

test('a window covered by another is still one Alt+arrows go to', async () => {
  const doc = await ownWindow('covered');
  Object.assign(doc, { hidden: true });
  doc.body.classList ??= { contains: () => false };
  Object.assign(window, { document, screenX: 0, screenY: 0, innerWidth: 1, innerHeight: 1 });
  Object.assign(document, { body: { classList: { contains: () => false } } });
  assert.ok(windowsOnScreen().some(w => w.doc === doc));
  closeWindow('covered');
});
