// Tests for Select all in a terminal (src/Termilly.Desktop/wwwroot/js/termselect.js) on the bundled xterm.js, and its
// keys in the keymap (keymap.js): Ctrl+Shift+A selects, the notification center moved to Ctrl+Alt+A.
// Run with: node --test tests/js/termselect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectVisible, selectInSight, selectInView } from '../../src/Termilly.Desktop/wwwroot/js/termselect.js';

const BUNDLE = new URL('../../src/Termilly.Desktop/wwwroot/lib/xterm.js', import.meta.url);
const COLS = 20;
const ROWS = 3;
const LINES = 10;

// Just enough of a page for keymap.js and what it imports to load.
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
const { commandOf, defaultKeysOf, KEY_ID } = await import('../../src/Termilly.Desktop/wwwroot/js/keymap.js');

/** A terminal of ROWS rows with numbered lines written to it (LINES of them), then end, loaded without a browser. */
async function terminalWithLines(count = LINES, end = '') {
  const module = { exports: {} };
  // The bundle is UMD: given a CommonJS module, it puts Terminal on module.exports.
  new Function('module', 'exports', readFileSync(BUNDLE, 'utf8'))(module, module.exports);
  const term = new module.exports.Terminal({ cols: COLS, rows: ROWS });
  const text = Array.from({ length: count }, (_, i) => `line ${i + 1}`).join('\r\n') + end;
  await new Promise(resolve => term.write(text, resolve));
  return term;
}

/**
 * Runs Select all and returns the lines it asked xterm to select, read from its buffer (selecting itself needs a page).
 * @param {any} term
 * @param {(term: any) => boolean} [select]
 */
function selectedLines(term, select = selectVisible) {
  /** @type {string[]} */
  const lines = [];
  term.selectLines = (/** @type {number} */ start, /** @type {number} */ end) => {
    for (let row = start; row <= end; row++) lines.push(term.buffer.active.getLine(row).translateToString(true));
  };
  assert.equal(select(term), true);
  return lines;
}

const FEED_TOP = 100;
const FEED_HEIGHT = 60;
const LINE_HEIGHT = 20;
const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;

/**
 * An element of the feed, placed as it would be on the page: its top, its height, and its rows. A scroll box is given
 * the height of all it holds, so it scrolls; marks go on its classes, as Select all puts them.
 * @param {string} name
 * @param {number} top
 * @param {number} height
 * @param {any[]} [children]
 * @param {{ holds?: number, sticky?: boolean }} [options]
 */
function box(name, top, height, children = [], { holds = height, sticky = false } = {}) {
  const classes = new Set();
  return {
    name, children, childNodes: children, nodeType: 1, sticky, scrollHeight: holds, clientHeight: height,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    getBoundingClientRect: () => ({ top, bottom: top + height }),
  };
}

/**
 * A feed of 60 pixels holding `rows`, with a page around it: what was selected, and the listeners Select all left.
 * @param {any[]} rows
 */
function feedOf(rows) {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  const selection = { all: null, isCollapsed: false, anchorNode: null, focusNode: null };
  const doc = {
    getSelection: () => ({
      ...selection,
      selectAllChildren: el => Object.assign(selection, { all: el, anchorNode: el, focusNode: el }),
    }),
    defaultView: { getComputedStyle: el => ({ position: el.sticky ? 'sticky' : 'static' }) },
    addEventListener: (type, fn) => listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)),
    removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
  };
  const feed = {
    ...box('feed', FEED_TOP, FEED_HEIGHT, rows), ownerDocument: doc, lastElementChild: rows[rows.length - 1],
    addEventListener: doc.addEventListener, removeEventListener: doc.removeEventListener,
  };
  /** The mouse pressed somewhere on the page. @param {number} button */
  const press = button => [...(listeners.get('mousedown') ?? [])].forEach(fn => fn({ button }));
  return { feed, selection, press };
}

/**
 * The lines a selection of the whole feed copies: those with no mark on them or around them, as the page leaves out
 * what can't be selected.
 * @param {any} el
 * @returns {string[]}
 */
const copied = el => (el.classList.contains('out-of-sight') ? [] : el.children.length ? el.children.flatMap(copied) : [el.name]);

/** A feed scrolled so lines 1 and 2 are above it and line 6 below; card 3 is cut by its top edge, line 3b in sight. */
const scrolledFeed = () => feedOf([
  box('line 1', FEED_TOP - 4 * LINE_HEIGHT, LINE_HEIGHT),
  box('line 2', FEED_TOP - 3 * LINE_HEIGHT, LINE_HEIGHT),
  box('card 3', FEED_TOP - 2 * LINE_HEIGHT, 3 * LINE_HEIGHT, [
    box('line 3a', FEED_TOP - 2 * LINE_HEIGHT, 2 * LINE_HEIGHT),
    box('line 3b', FEED_TOP, LINE_HEIGHT),
  ]),
  box('line 4', FEED_TOP + LINE_HEIGHT, LINE_HEIGHT),
  box('line 5', FEED_TOP + 2 * LINE_HEIGHT, LINE_HEIGHT),
  box('line 6', FEED_TOP + 3 * LINE_HEIGHT, LINE_HEIGHT),
]);

test('Select all takes the lines in sight, not the scrollback', async () => {
  const term = await terminalWithLines();
  assert.deepEqual(selectedLines(term), ['line 8', 'line 9', 'line 10']);
});

test('scrolled back, Select all takes the lines shown there', async () => {
  const term = await terminalWithLines();
  term.scrollToLine(2);
  assert.deepEqual(selectedLines(term), ['line 3', 'line 4', 'line 5']);
});

test('Select all stops at the last line written, not the empty rows under the prompt', async () => {
  const term = await terminalWithLines(1);
  assert.deepEqual(selectedLines(term), ['line 1']);
});

test('Select all keeps the cursor\'s line, empty as it may be, and nothing under it', async () => {
  const term = await terminalWithLines(1, '\r\n');
  assert.deepEqual(selectedLines(term), ['line 1', '']);
});

test('with no terminal, Select all does nothing, so the keys go on', () => {
  assert.equal(selectVisible(null), false);
});

test('Ctrl+Shift+A is Select all, and the notification center has Ctrl+Alt+A', () => {
  assert.equal(commandOf('Ctrl+Shift+A'), KEY_ID.selectAll);
  assert.equal(commandOf('Ctrl+Alt+A'), KEY_ID.inbox);
  assert.equal(defaultKeysOf(KEY_ID.inbox), 'Ctrl+Alt+A');
});

test('in a scrolled Compact or Minimal feed, Select all takes the lines in sight, not those scrolled away', () => {
  const { feed, selection } = scrolledFeed();
  assert.equal(selectInSight(/** @type {any} */ (feed)), true);
  assert.equal(selection.all, feed);
  // Card 3 is half scrolled away: only its line in sight, not its hidden one, nor lines 1, 2 and 6.
  assert.deepEqual(copied(feed), ['line 3b', 'line 4', 'line 5']);
});

test('a card wholly in sight with its own context scrolled gives only the context lines in sight', () => {
  const CONTEXT_TOP = FEED_TOP + LINE_HEIGHT;
  const { feed } = feedOf([
    box('card', FEED_TOP, FEED_HEIGHT, [
      box('title', FEED_TOP, LINE_HEIGHT),
      // The context shows two lines of four: one scrolled up out of it, one below.
      box('context', CONTEXT_TOP, 2 * LINE_HEIGHT, [
        box('context 1', CONTEXT_TOP - LINE_HEIGHT, LINE_HEIGHT),
        box('context 2', CONTEXT_TOP, LINE_HEIGHT),
        box('context 3', CONTEXT_TOP + LINE_HEIGHT, LINE_HEIGHT),
        box('context 4', CONTEXT_TOP + 2 * LINE_HEIGHT, LINE_HEIGHT),
      ], { holds: 4 * LINE_HEIGHT }),
    ]),
  ]);
  selectInSight(/** @type {any} */ (feed));
  assert.deepEqual(copied(feed), ['title', 'context 2', 'context 3']);
});

test('the question card kept at the foot of the feed hides the lines under it from Select all', () => {
  const { feed } = feedOf([
    box('line 1', FEED_TOP, LINE_HEIGHT),
    box('line 2', FEED_TOP + LINE_HEIGHT, LINE_HEIGHT),
    box('line 3', FEED_TOP + 2 * LINE_HEIGHT, LINE_HEIGHT),
    // Its place is below the feed, but it stays in sight at the foot, over line 3.
    box('question', FEED_TOP + 2 * LINE_HEIGHT, LINE_HEIGHT, [], { sticky: true }),
  ]);
  selectInSight(/** @type {any} */ (feed));
  assert.deepEqual(copied(feed), ['line 1', 'line 2', 'question']);
});

test('the hidden lines can be selected again once the user selects with the mouse, not on a right-click', () => {
  const { feed, press } = scrolledFeed();
  selectInSight(/** @type {any} */ (feed));
  press(RIGHT_BUTTON);
  assert.deepEqual(copied(feed), ['line 3b', 'line 4', 'line 5']);
  press(LEFT_BUTTON);
  assert.deepEqual(copied(feed), ['line 1', 'line 2', 'line 3a', 'line 3b', 'line 4', 'line 5', 'line 6']);
});

test('with the drawer shut, Select all over the view takes the feed', async () => {
  const { feed, selection } = scrolledFeed();
  const term = await terminalWithLines();
  assert.deepEqual(selectedLines(term, t => selectInView({ term: t, feed: /** @type {any} */ (feed), drawerRow: null })), []);
  assert.equal(selection.all, feed);
});

test('with the live drawer open, Select all takes only the terminal rows it uncovers', async () => {
  const { feed, selection } = scrolledFeed();
  const term = await terminalWithLines();
  const drawerRow = 1;
  assert.deepEqual(selectedLines(term, t => selectInView({ term: t, feed: /** @type {any} */ (feed), drawerRow })), ['line 9', 'line 10']);
  assert.equal(selection.all, null);
});
