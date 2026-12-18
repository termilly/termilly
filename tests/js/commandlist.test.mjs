import test from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { commandListRow } = await import(`${js}/commandlist.js`);

/** Copilot's list over its input box, as "/" draws it (Copilot 1.0.128). */
const LIST = [
  '┃ ● Ran 5 commands',
  '┃',
  '┃ ❯ /add-dir                            Allow file access to a directory',
  '┃   /after                              Schedule a one-shot prompt',
  '┃   /agent                              Browse and select agents: /agent [name]',
  '╻▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄',
  '┃ /add-dir',
  '╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀ Interactive · Manual Approval · /help show help',
];

test('the drawer opens on the row above the list over the input line', () => {
  assert.equal(commandListRow(LIST, 6), 1);
});

test('a list under the input line keeps the input line in view', () => {
  const rows = ['┃ ● Done', '┃ ❯ /mo', '  /model    Pick a model', '  /mcp      Manage MCP servers'];
  assert.equal(commandListRow(rows, 1), 0);
});

test('no list by the input line: none, though the feed shows one further up', () => {
  const rows = ['  /add-dir   Allow file access', '  /agent     Browse agents', '● Here are the commands.', '', '╻▄▄▄▄', '┃ fix it', '╹▀▀▀▀'];
  assert.equal(commandListRow(rows, 5), -1);
  assert.equal(commandListRow(['╻▄▄▄▄', '┃ ', '╹▀▀▀▀'], 1), -1);
});

test('a single row like a command is not a list', () => {
  assert.equal(commandListRow(['  /model    Pick a model', '╻▄▄▄▄', '┃ /mo'], 2), -1);
});
