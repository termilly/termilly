// Tests for what each shortcut does, and to which terminal (src/Termilly.Desktop/wwwroot/js/keycommands.js).
// Run with: node --test tests/js/keycommands.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { setFront } = await import('../../src/Termilly.Desktop/wwwroot/js/panes.js');
const { KEYMAP, KEY_ID } = await import('../../src/Termilly.Desktop/wwwroot/js/keymap.js');
const { keyCommands } = await import('../../src/Termilly.Desktop/wwwroot/js/keycommands.js');

const ACTIONS = [
  'newTerminal', 'closeTerminal', 'renameTerminal', 'splitRight', 'splitDown', 'toggleBroadcast', 'newWorkspace', 'toggleSidebar', 'toggleWorkspaceView',
  'nextNeedingMe', 'inbox', 'search', 'commandHistory', 'jumpToPrompt', 'goTo', 'settings', 'toggleHints', 'toggleScratch',
  'toggleNotepad', 'toggleTodo', 'toggleSchedules', 'toggleClips', 'toggleSnippetPick', 'toggleSuggestions', 'toggleFiles',
  'openGit', 'selectAll', 'closePreview', 'openAgentChanges',
];
const { document } = globalThis;
const PANE = '.pane[data-tab]';
const WORKSPACE = 'w1';

/** The window of a detached terminal. */
const otherDocument = /** @type {any} */ ({ title: 'another window' });

/** What ran, in order: the function's name, then what it was given. @type {any[][]} */
let ran = [];
let changeShortcut = true;
let previewOpen = false;
const run = keyCommands(/** @type {any} */ ({
  ...Object.fromEntries(ACTIONS.map(name => [name, (/** @type {any[]} */ ...given) => { ran.push([name, ...given]); }])),
  changeShortcutOn: () => changeShortcut,
  isPreviewOpen: () => previewOpen,
}));

/** A terminal, its pane in a window. @param {string} id @param {object} [more] @param {any} [doc] */
function terminal(id, more = {}, doc = document) {
  const tab = /** @type {any} */ ({ id, wsId: WORKSPACE, tags: [], view: { body: { ownerDocument: doc } }, ...more });
  state.tabs.set(id, tab);
  return tab;
}

/** The element with the keys in a terminal's pane. @param {any} tab */
const inPane = tab => /** @type {any} */ ({
  ownerDocument: tab.view.body.ownerDocument,
  closest: (/** @type {string} */ selector) => (selector === PANE ? { dataset: { tab: tab.id } } : null),
});

/** An element in no pane. @param {any} [doc] */
const outside = (doc = document) => /** @type {any} */ ({ ownerDocument: doc, closest: () => null });

/** What a shortcut runs from where its keys were pressed. @param {string} id @param {any} keysIn */
function press(id, keysIn) {
  ran = [];
  run(id, keysIn);
  return ran;
}

/** The terminal the workspace has in front, and another of its terminals. @type {any} */
let front;
/** @type {any} */
let other;

beforeEach(() => {
  state.tabs.clear();
  state.workspaces = /** @type {any} */ ([{ id: WORKSPACE, name: 'one', focusId: 'front', root: null }]);
  state.activeId = WORKSPACE;
  setFront(null);
  front = terminal('front');
  other = terminal('other');
  changeShortcut = true;
  previewOpen = false;
});

/** What each shortcut runs, pressed in a terminal. @type {Record<string, (tab: any) => any[]>} */
const RUNS = {
  newTerminal: () => ['newTerminal'],
  closeTerminal: tab => ['closeTerminal', tab],
  renameTerminal: tab => ['renameTerminal', tab],
  splitRight: () => ['splitRight'],
  splitDown: () => ['splitDown'],
  suggestions: tab => ['toggleSuggestions', tab],
  selectAll: tab => ['selectAll', tab],
  broadcastWorkspace: tab => ['toggleBroadcast', tab],
  newWorkspace: () => ['newWorkspace'],
  toggleSidebar: () => ['toggleSidebar'],
  workspaceView: () => ['toggleWorkspaceView'],
  nextNeedingMe: () => ['nextNeedingMe'],
  inbox: () => ['inbox'],
  agentChanges: tab => ['openAgentChanges', tab],
  search: () => ['search'],
  commandHistory: () => ['commandHistory'],
  previousPrompt: tab => ['jumpToPrompt', tab, -1],
  nextPrompt: tab => ['jumpToPrompt', tab, 1],
  hints: tab => ['toggleHints', tab],
  scratch: () => ['toggleScratch'],
  notepad: () => ['toggleNotepad'],
  todo: () => ['toggleTodo'],
  schedules: () => ['toggleSchedules'],
  clips: () => ['toggleClips'],
  snippets: () => ['toggleSnippetPick'],
  files: tab => ['toggleFiles', tab],
  git: tab => ['openGit', tab],
  goTo: () => ['goTo'],
  settings: () => ['settings'],
};
/** The splits are beside the terminal in front, so they have tests of their own for the others. */
const SPLITS = [KEY_ID.splitRight, KEY_ID.splitDown];
/** The shortcuts that change a terminal. */
const CHANGES = [KEY_ID.closeTerminal, KEY_ID.renameTerminal, KEY_ID.broadcastWorkspace];

test('every shortcut of the keymap has its test here', () => {
  assert.deepEqual(Object.keys(RUNS).sort(), KEYMAP.map(([id]) => id).sort());
});

for (const [id, expected] of Object.entries(RUNS)) {
  test(`${id}: pressed in the terminal in front`, () => {
    assert.deepEqual(press(id, inPane(front)), [expected(front)]);
    assert.notEqual(run(id, inPane(front)), false, 'its keys stay from the shell');
  });
  if (SPLITS.includes(id)) continue;
  test(`${id}: pressed in a terminal that isn't in front, it's for that one`, () => {
    assert.deepEqual(press(id, inPane(other)), [expected(other)]);
  });
}

test('a shortcut that isn\'t one runs nothing', () => {
  assert.deepEqual(press('nothing', inPane(front)), []);
});

test('pressed in a terminal in its own window, a shortcut is for that one', () => {
  const detached = terminal('detached', {}, otherDocument);
  assert.equal(press(KEY_ID.selectAll, inPane(detached))[0][1], detached);
  assert.equal(press(KEY_ID.closeTerminal, inPane(detached))[0][1], detached);
});

test('hints show only in this window: none for a terminal in its own', () => {
  assert.deepEqual(press(KEY_ID.hints, inPane(terminal('detached', {}, otherDocument))), [['toggleHints', null]]);
});

test('pressed outside any pane, a shortcut is for the active workspace\'s terminal, from the document too', () => {
  for (const keysIn of [outside(), document]) {
    assert.equal(press(KEY_ID.selectAll, keysIn)[0][1], front);
    assert.equal(press(KEY_ID.closeTerminal, keysIn)[0][1], front);
  }
});

test('pressed outside any pane with a page covering the workspace, a shortcut is for no terminal', () => {
  setFront({ focus: () => {}, leave: () => {} });
  assert.deepEqual(press(KEY_ID.selectAll, outside()), [['selectAll', null]]);
  assert.deepEqual(press(KEY_ID.closeTerminal, outside()), [['closeTerminal', null]]);
  assert.deepEqual(press(KEY_ID.splitRight, outside()), []);
  assert.equal(press(KEY_ID.selectAll, inPane(other))[0][1], other, 'a terminal on the page has its keys');
});

test('pressed in another window with no pane, a shortcut is for no terminal', () => {
  for (const keysIn of [outside(otherDocument), otherDocument, null]) {
    assert.deepEqual(press(KEY_ID.selectAll, keysIn), [['selectAll', null]]);
    assert.deepEqual(press(KEY_ID.closeTerminal, keysIn), [['closeTerminal', null]]);
    assert.deepEqual(press(KEY_ID.splitDown, keysIn), []);
  }
});

test('with no terminal, Files gets none given (undefined, not null), so it picks its own', () => {
  assert.deepEqual(press(KEY_ID.files, outside(otherDocument)), [['toggleFiles', undefined]]);
});

test('pressed in a pane whose terminal is gone, a shortcut is for no terminal', () => {
  const gone = terminal('gone');
  state.tabs.delete('gone');
  assert.deepEqual(press(KEY_ID.selectAll, inPane(gone)), [['selectAll', null]]);
});

for (const id of CHANGES) {
  test(`${id} leaves a team member's terminal and Scratch alone`, () => {
    const [name] = RUNS[id](null);
    const member = terminal('member', { team: { run: 'r1', member: 'b1' } });
    const scratch = terminal('scratch', { wsId: null });
    assert.deepEqual(press(id, inPane(member)), [[name, null]]);
    assert.deepEqual(press(id, inPane(scratch)), [[name, null]]);
    // Nor when the member's is the one its workspace has in front.
    state.workspaces[0].focusId = member.id;
    assert.deepEqual(press(id, inPane(member)), [[name, null]]);
    assert.deepEqual(press(id, outside()), [[name, null]]);
  });
}

for (const id of SPLITS) {
  test(`${id} does nothing from a terminal its workspace doesn't have in front, and keeps its keys from the shell`, () => {
    for (const keysIn of [inPane(other), inPane(terminal('scratch', { wsId: null }))]) {
      assert.deepEqual(press(id, keysIn), []);
      assert.notEqual(run(id, keysIn), false);
    }
  });
}

// What the split then does there, opening a terminal, is in tests/e2e/keys-target.e2e.mjs.
test('a split runs in an empty workspace', () => {
  state.tabs.clear();
  state.workspaces[0].focusId = null;
  assert.deepEqual(press(KEY_ID.splitRight, outside()), [['splitRight']]);
  assert.deepEqual(press(KEY_ID.splitDown, outside()), [['splitDown']]);
});

test('agentChanges turned off answers false, so its keys go on to the shell', () => {
  changeShortcut = false;
  assert.equal(run(KEY_ID.agentChanges, inPane(front)), false);
  assert.deepEqual(press(KEY_ID.agentChanges, inPane(front)), []);
});

test('agentChanges closes an open preview', () => {
  previewOpen = true;
  assert.deepEqual(press(KEY_ID.agentChanges, inPane(front)), [['closePreview']]);
  assert.equal(run(KEY_ID.agentChanges, inPane(front)), true);
});
