// Tests for joining a terminal's rows into the line a link is looked for in (src/Termilly.Desktop/wwwroot/js/termlinks.js).
// Run with: node --test tests/js/termlinks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = /** @type {any} */ ({ addEventListener() {} });
globalThis.document = /** @type {any} */ ({ addEventListener() {} });

const { logicalLine } = await import('../../src/Termilly.Desktop/wwwroot/js/termlinks.js');

/** A terminal `cols` wide showing these rows; a row given as { text, wrapped: true } is one the terminal wrapped onto. */
function term(cols, rows) {
  const lines = rows.map(r => (typeof r === 'string' ? { text: r, wrapped: false } : r));
  return {
    cols,
    buffer: { active: { getLine: i => lines[i] && {
      isWrapped: lines[i].wrapped,
      translateToString: trim => (trim ? lines[i].text.trimEnd() : lines[i].text.padEnd(cols)),
    } } },
  };
}

const PATH = String.raw`D:\Development\termilly-site\research\mockups\icon-set\bare.html`;

test('a path a program moved whole to the next row joins at a space, even after a row that ends near the edge', () => {
  // Claude Code moved the path down because it didn't fit after "end of"; that row ends 2 columns from the edge.
  const first = '● I added a crisper version as option E, in the PowerShell 7 section at the end of';
  const t = term(first.length + 2, [first, `  ${PATH}.`]);
  assert.equal(logicalLine(t, 2).text, `${first} ${PATH}.`);
});

test('a path longer than a row, broken mid-word by a program, joins without a space', () => {
  const cols = 40;
  const long = String.raw`C:\Users\someone\a-very-long-folder-name\another-long-folder\file.txt`;
  const t = term(cols, [`  ${long.slice(0, cols - 2)}`, `  ${long.slice(cols - 2)}`]);
  assert.equal(logicalLine(t, 1).text, `  ${long}`);
});

test('a row filled to the last column was cut there: it joins without a space, even before a short rest', () => {
  const t = term(40, ['Documentation:  https://example.com/docs', '/setup']);
  assert.equal(logicalLine(t, 1).text, 'Documentation:  https://example.com/docs/setup');
});

test('an address moved whole after a long word joins at a space', () => {
  const first = 'Read the full installation documentation';
  const t = term(first.length + 2, [first, 'https://example.com/docs/setup/install']);
  assert.equal(logicalLine(t, 2).text, `${first} https://example.com/docs/setup/install`);
});

test('a row that ends well before the edge is a line of its own', () => {
  const t = term(80, ['Done.', '  next line']);
  assert.equal(logicalLine(t, 1).text, 'Done.');
});
