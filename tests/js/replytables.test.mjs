// Tests for tables in an agent's reply in the Chat view (src/Termilly.Desktop/wwwroot/js/replytables.js) and for
// reading a Markdown table (mdtable.js).
// Run with: node --test tests/js/replytables.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { replyHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/replytables.js');
const { tableAt, isTable } = await import('../../src/Termilly.Desktop/wwwroot/js/mdtable.js');

/** Words drawn as "[text]", with the links handed over named after them, to see what each part was given. */
const words = (text, links) => `[${text}${links.map(l => ` @${l.start}-${l.end}`).join('')}]`;

const TABLE = ['| Code | Runs |', '|---|--:|', '| Before | 1 of 6 |', '| Now | 2 of 9 |'].join('\n');

test('a reply without a table is drawn as its words, whole', () => {
  assert.equal(replyHtml('One line.\nAnother | with a bar.', [], words), '[One line.\nAnother | with a bar.]');
});

test('a table is drawn as a table, its cells as words, the text around it without the line breaks next to it', () => {
  const html = replyHtml(`Measured:\n\n${TABLE}\n\nDone.`, [], words);
  assert.equal(html, '[Measured:\n]<div class="md-table"><table><thead><tr><th>[Code]</th> <th style="text-align:right">[Runs]</th></tr></thead> '
    + '<tbody><tr><td>[Before]</td> <td style="text-align:right">[1 of 6]</td></tr> <tr><td>[Now]</td> <td style="text-align:right">[2 of 9]</td></tr></tbody></table></div>[\nDone.]');
});

test('a reply that is only a table has no words around it', () => {
  const html = replyHtml(TABLE, [], words);
  assert.ok(html.startsWith('<div class="md-table">') && html.endsWith('</div>'));
});

test('a link keeps its place: in the words before, in a cell, and after the table', () => {
  const text = `See a.js\n| File | Note |\n|---|---|\n| b.js | ok |\nand c.js`;
  const link = name => ({ start: text.indexOf(name), end: text.indexOf(name) + name.length, text: name });
  const html = replyHtml(text, [link('a.js'), link('b.js'), link('c.js')], words);
  assert.match(html, /^\[See a\.js @4-8\]/);
  assert.match(html, /<td>\[b\.js @0-4\]<\/td>/);
  assert.match(html, /\[and c\.js @4-8\]$/);
});

test('a table written inside a code fence stays as written', () => {
  const text = `\`\`\`\n${TABLE}\n\`\`\``;
  assert.equal(replyHtml(text, [], words), `[${text}]`);
});

test('a table still being written shows the rows it has', () => {
  const html = replyHtml('| A | B |\n|---|---|\n| 1 | 2 |\n| 3', [], words);
  assert.match(html, /<td>\[1\]<\/td> <td>\[2\]<\/td><\/tr> <tr><td>\[3\]<\/td><\/tr>/);
});

test('a table is read with where each cell is on its line', () => {
  const lines = ['| a | bb |', '|:-:|---|', '| c | d |', '', 'after'];
  assert.ok(isTable(lines, 0));
  assert.ok(!isTable(lines, 2));
  const table = tableAt(lines, 0);
  assert.deepEqual(table.aligns, ['center', '']);
  assert.deepEqual(table.head, [{ text: 'a', start: 2 }, { text: 'bb', start: 6 }]);
  assert.deepEqual(table.rows, [[{ text: 'c', start: 2 }, { text: 'd', start: 6 }]]);
  assert.equal(table.next, 3);
});

test('an escaped bar is part of its cell', () => {
  assert.deepEqual(tableAt(['| a \\| b | c |', '|---|---|'], 0).head.map(c => c.text), ['a \\| b', 'c']);
});

test('a command with a bar and a rule under it is no table', () => {
  const text = 'git log | head\n---\nnext';
  assert.equal(replyHtml(text, [], words), `[${text}]`);
});

test('three backticks inside a fence of four are its text: a table there stays as written, one after the fence is drawn', () => {
  const text = `\`\`\`\`\n\`\`\`\n${TABLE}\n\`\`\`\`\n${TABLE}`;
  const html = replyHtml(text, [], words);
  assert.equal(html.split('<table>').length - 1, 1);
  assert.ok(html.startsWith('[````\n```\n| Code'));
});

test('a line of one bar has one empty cell, one of two bars too', () => {
  assert.deepEqual(tableAt(['| a |', '|---|', '|', '||'], 0).rows.map(r => r.map(c => c.text)), [[''], ['']]);
});
