// Tests for a table written out for the clipboard (src/Termilly.Desktop/wwwroot/js/tabletext.js): padded text and
// lined-up Markdown.
// Run with: node --test tests/js/tabletext.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { tableText, tableMarkdown, plainWords } = await import('../../src/Termilly.Desktop/wwwroot/js/tabletext.js');
const { tableAt } = await import('../../src/Termilly.Desktop/wwwroot/js/mdtable.js');

const read = text => tableAt(text.split('\n'), 0);
const TABLE = read('| Name | Size | Kind |\n|---|--:|:-:|\n| **a.txt** | 12 | file |\n| `bin` | 4096 | dir |');

test('as text, the columns are padded to line up, as each is aligned, with dashes under the head', () => {
  assert.equal(tableText(TABLE), [
    'Name   Size  Kind',
    '-----  ----  ----',
    'a.txt    12  file',
    'bin    4096  dir',
  ].join('\n'));
});

test('as Markdown, the columns line up and keep their alignment', () => {
  assert.equal(tableMarkdown(TABLE), [
    '| Name      | Size | Kind |',
    '| --------- | ---: | :--: |',
    '| **a.txt** |   12 | file |',
    '| `bin`     | 4096 | dir  |',
  ].join('\n'));
});

test('a row short of cells gets empty ones; one with more keeps them, as the Chat draws them', () => {
  const table = read('| A | B |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |');
  assert.equal(tableMarkdown(table), '| A   | B   |     |\n| --- | --- | --- |\n| 1   |     |     |\n| 1   | 2   | 3   |');
});

test('as text, code keeps its stars and underscores', () => {
  assert.equal(plainWords('`a*b*c` and `__init__` but *x*'), 'a*b*c and __init__ but x');
});

test('as text, a cell\'s Markdown goes: stars, backticks, link addresses and escapes', () => {
  assert.equal(plainWords('**bold** _it_ `code` [site](https://x.y) a \\| b ~~old~~ my_var'), 'bold it code site a | b old my_var');
});
