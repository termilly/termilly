// Tests that the sidebars (the notification center, the Clipboard and the Files panel) dock on the window's far right
// edge, with a Notepad or To do docked on the right inside them (src/Termilly.Desktop/wwwroot/js/sidebardock.js and
// the panels' CSS). Run with: node --test tests/js/sidebardock.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {} });
globalThis.window = /** @type {any} */ ({ addEventListener() {} });
const { roomPast, dockArea, dockEdgeAt, NOTEPAD_DOCK, TODO_DOCK, SIDEBAR_DOCK } = await import('../../src/Termilly.Desktop/wwwroot/js/sidebardock.js');

const CSS_DIR = new URL('../../src/Termilly.Desktop/wwwroot/css/', import.meta.url);
const css = ['panels.css', 'inbox.css', 'todo.css', 'panes.css'].map(f => readFileSync(new URL(f, CSS_DIR), 'utf8')).join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector) {
  const at = css.split('}').find(block => block.slice(0, block.indexOf('{')).trim() === selector);
  assert.ok(at, `no rule for ${selector}`);
  return Object.fromEntries(at.slice(at.indexOf('{') + 1).split(';').map(d => d.trim()).filter(Boolean)
    .map(d => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));
}

const rooms = { '--notepad-dock': 360, '--notepad-dock-top': 260, '--inbox-dock': 470, '--clips-dock': 330, '--files-dock': 340 };
/** @param {string} cssVar */
const roomOf = cssVar => rooms[cssVar] ?? 0;

test('on the right, a Notepad or To do docks past the sidebars, and To do past the Notepad too', () => {
  assert.equal(roomPast(undefined, undefined, roomOf), 470 + 330 + 340);
  assert.equal(roomPast('right', undefined, roomOf), 470 + 330 + 340);
  assert.equal(roomPast(undefined, '--notepad-dock', roomOf), 360 + 470 + 330 + 340);
});

test('on the other edges the sidebars take no room from it', () => {
  assert.equal(roomPast('top', '--notepad-dock', roomOf), 260);
  assert.equal(roomPast('left', '--notepad-dock', roomOf), 0);
  assert.equal(roomPast('bottom', undefined, roomOf), 0);
});

test('the sidebars sit on the window edge, whatever the Notepad and To do do', () => {
  for (const selector of ['.inbox-panel', '.clips-panel', '.files-panel', '.clips-panel, .inbox-panel']) {
    for (const [property, value] of Object.entries(rule(selector))) {
      if (['top', 'right', 'bottom'].includes(property)) assert.doesNotMatch(value, /notepad|todo/, `${selector} ${property}`);
    }
  }
  assert.equal(rule('.inbox-panel').right, '0');
  assert.equal(rule('.clips-panel').right, `var(${SIDEBAR_DOCK.inbox}, 0px)`);
  assert.equal(rule('.files-panel').right, `calc(var(${SIDEBAR_DOCK.clips}, 0px) + var(${SIDEBAR_DOCK.inbox}, 0px))`);
});

test('the Notepad and To do dock inside all the sidebars', () => {
  const sidebars = rule('#workspace')['--sidebars-dock'];
  for (const cssVar of Object.values(SIDEBAR_DOCK)) assert.match(sidebars, new RegExp(`var\\(${cssVar}, 0px\\)`));
  assert.equal(rule('.notepad-panel').right, 'var(--sidebars-dock, 0px)');
  assert.match(rule('.todo-panel').right, /var\(--sidebars-dock, 0px\)/);
  assert.match(rule('.todo-panel[data-side="top"], .todo-panel[data-side="bottom"]').right, /var\(--sidebars-dock, 0px\)/);
});

test('a Notepad or To do on a side takes the full height, and one on the top or bottom ends where it starts', () => {
  assert.equal(rule('.todo-panel').top, '0');
  assert.equal(rule('.todo-panel').bottom, '0');
  const across = rule('.notepad-panel[data-side="top"], .notepad-panel[data-side="bottom"]');
  assert.equal(across.left, `var(${TODO_DOCK}-left, 0px)`);
  assert.equal(across.right, `calc(var(${TODO_DOCK}, 0px) + var(--sidebars-dock, 0px))`);
  const todoAcross = rule('.todo-panel[data-side="top"], .todo-panel[data-side="bottom"]');
  assert.equal(todoAcross.left, `var(${NOTEPAD_DOCK}-left, 0px)`);
  assert.equal(todoAcross.right, `calc(var(${NOTEPAD_DOCK}, 0px) + var(--sidebars-dock, 0px))`);
});

test('both on the same edge, To do docks just inside the Notepad', () => {
  assert.equal(rule('.todo-panel').right, `calc(var(${NOTEPAD_DOCK}, 0px) + var(--sidebars-dock, 0px))`);
  assert.equal(rule('.todo-panel[data-side="left"]').left, `var(${NOTEPAD_DOCK}-left, 0px)`);
  assert.equal(rule('.todo-panel[data-side="top"]').top, `var(${NOTEPAD_DOCK}-top, 0px)`);
  assert.equal(rule('.todo-panel[data-side="bottom"]').bottom, `var(${NOTEPAD_DOCK}-bottom, 0px)`);
});

test('a drag shows the place it docks at: the full height on a side, between the side tools on the top', () => {
  const workspace = { left: 100, top: 50, right: 1700, bottom: 950 };
  /** @param {Record<string, number>} open @returns {(cssVar: string) => number} */
  const room = open => cssVar => open[cssVar] ?? 0;
  const todo = { inside: NOTEPAD_DOCK, beside: NOTEPAD_DOCK };
  const notepad = { beside: TODO_DOCK };
  // The Notepad on top and the notification center open: To do goes beside the center, from the top down.
  const notepadOnTop = room({ '--notepad-dock-top': 260, '--inbox-dock': 470 });
  assert.deepEqual(dockArea(workspace, 'right', todo, notepadOnTop), { left: 100, top: 50, right: 1230, bottom: 950 });
  assert.deepEqual(dockArea(workspace, 'top', todo, notepadOnTop), { left: 100, top: 310, right: 1230, bottom: 950 });
  // To do on the right: the Notepad on top ends where it starts, and on the right goes outside it.
  const todoOnRight = room({ '--todo-dock': 400, '--inbox-dock': 470 });
  assert.deepEqual(dockArea(workspace, 'top', notepad, todoOnRight), { left: 100, top: 50, right: 830, bottom: 950 });
  assert.deepEqual(dockArea(workspace, 'right', notepad, todoOnRight), { left: 100, top: 50, right: 1230, bottom: 950 });
  // To do on the left, the same.
  assert.deepEqual(dockArea(workspace, 'bottom', notepad, room({ '--todo-dock-left': 300 })), { left: 400, top: 50, right: 1700, bottom: 950 });
});

test('with a sidebar open, dragging to the right edge of the terminals docks on the right', () => {
  const workspace = { left: 0, top: 0, right: 1600, bottom: 900 };
  const band = 120;
  /** @param {string} cssVar */
  const clipsOpen = cssVar => (cssVar === SIDEBAR_DOCK.clips ? 330 : 0);
  // The terminals end at 1270; mid-height near there is the right edge, not a window of its own.
  assert.equal(dockEdgeAt(workspace, 1250, 450, band, clipsOpen), 'right');
  // Over the sidebar itself it's no edge, and the other edges stay where they were.
  assert.equal(dockEdgeAt(workspace, 1550, 450, band, clipsOpen), null);
  assert.equal(dockEdgeAt(workspace, 600, 20, band, clipsOpen), 'top');
  assert.equal(dockEdgeAt(workspace, 20, 450, band, clipsOpen), 'left');
  // No sidebar open: the window's right edge, as before.
  assert.equal(dockEdgeAt(workspace, 1550, 450, band, () => 0), 'right');
});
