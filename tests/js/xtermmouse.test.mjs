// Tests for the mouse reports of the bundled xterm.js (src/Termilly.Desktop/wwwroot/lib/xterm.js, patched as
// THIRD-PARTY-NOTICES.md says): a drag only reaches the program once it leaves the cell the button was pressed in.
// Run with: node --test tests/js/xtermmouse.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BUNDLE = new URL('../../src/Termilly.Desktop/wwwroot/lib/xterm.js', import.meta.url);
const ACTION = Object.freeze({ up: 0, down: 1, move: 32 });
const LEFT_BUTTON = 0;
const ROW = 2;

/** The bundle's Terminal, loaded without a browser: only creating one and its mouse reports are used. */
function loadTerminal() {
  const module = { exports: {} };
  // The bundle is UMD: given a CommonJS module, it puts Terminal on module.exports.
  new Function('module', 'exports', readFileSync(BUNDLE, 'utf8'))(module, module.exports);
  return module.exports.Terminal;
}

/**
 * What a program in button-event tracking (as tmux asks for) receives for `events`, in SGR encoding.
 * @param {{ col: number, x: number, action: number }[]} events
 */
function reportsFor(events, encoding = 'SGR') {
  const Terminal = loadTerminal();
  const term = new Terminal({ cols: 80, rows: 24 });
  /** @type {string[]} */
  const sent = [];
  term.onData(data => sent.push(data));
  const mouse = term._core.coreMouseService;
  mouse.activeProtocol = 'DRAG';
  mouse.activeEncoding = encoding;
  for (const { col, x, action } of events) {
    mouse.triggerMouseEvent({ col, row: ROW, x, y: 20, button: LEFT_BUTTON, action, ctrl: false, alt: false, shift: false });
  }
  return sent;
}

test('a click whose mouse jitters inside the cell is a press and a release, not a drag', () => {
  const sent = reportsFor([
    { col: 3, x: 30, action: ACTION.down },
    { col: 3, x: 31, action: ACTION.move },
    { col: 3, x: 31, action: ACTION.up }
  ]);
  assert.deepEqual(sent, ['\x1b[<0;4;3M', '\x1b[<0;4;3m']);
});

test('a drag into the next cell is reported, once per cell', () => {
  const sent = reportsFor([
    { col: 3, x: 30, action: ACTION.down },
    { col: 4, x: 40, action: ACTION.move },
    { col: 4, x: 41, action: ACTION.move },
    { col: 4, x: 41, action: ACTION.up }
  ]);
  assert.deepEqual(sent, ['\x1b[<0;4;3M', '\x1b[<32;5;3M', '\x1b[<0;5;3m']);
});

test('with pixel reports, a drag of one pixel is reported', () => {
  const sent = reportsFor([
    { col: 3, x: 30, action: ACTION.down },
    { col: 3, x: 30, action: ACTION.move },
    { col: 3, x: 31, action: ACTION.move }
  ], 'SGR_PIXELS');
  assert.deepEqual(sent, ['\x1b[<0;30;20M', '\x1b[<32;31;20M']);
});
