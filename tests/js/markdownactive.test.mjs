// Tests for which format row buttons show pressed where the caret is (src/Termilly.Desktop/wwwroot/js/markdownactive.js),
// and the caret inside a format taking it off with its button (js/markdownedit.js).
// Run with: node --test tests/js/markdownactive.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeCommands } from '../../src/Termilly.Desktop/wwwroot/js/markdownactive.js';
import { applyCommand, MD_COMMAND } from '../../src/Termilly.Desktop/wwwroot/js/markdownedit.js';

// A page written with its selection marked: « where it starts, » where it ends (both together: the caret).
const OPEN = '«';
const CLOSE = '»';
/** @param {string} marked */
function page(marked) {
  const start = marked.indexOf(OPEN);
  const end = marked.indexOf(CLOSE) - 1;
  return { text: marked.replace(OPEN, '').replace(CLOSE, ''), start, end };
}
/** @param {string} marked */
const active = marked => {
  const { text, start, end } = page(marked);
  return [...activeCommands(text, start, end)].sort();
};
/** @param {string} before @param {string} command */
function run(before, command) {
  const { text, start, end } = page(before);
  const edit = applyCommand(text, start, end, /** @type {any} */ (command));
  return edit.text.slice(0, edit.selectionStart) + OPEN + edit.text.slice(edit.selectionStart, edit.selectionEnd) + CLOSE + edit.text.slice(edit.selectionEnd);
}

test('the caret inside inline code shows Inline code pressed, and its button takes the code off', () => {
  assert.deepEqual(active('run `sudo apt in«»stall tmux` now'), [MD_COMMAND.code]);
  assert.deepEqual(active('run `sudo «apt» install` now'), [MD_COMMAND.code]);
  assert.equal(run('run `sudo apt in«»stall tmux` now', MD_COMMAND.code), 'run «sudo apt install tmux» now', 'the code comes off selected, as when it was selected');
  assert.deepEqual(active('run sudo «»apt'), []);
  assert.deepEqual(active('`a` and «»b and `c`'), [], 'between two spans is outside both');
});

test('the caret inside bold, italic or strikethrough words shows their buttons pressed, and each takes its own off', () => {
  assert.deepEqual(active('a **bo«»ld** b'), [MD_COMMAND.bold]);
  assert.deepEqual(active('a *it«»alic* b'), [MD_COMMAND.italic]);
  assert.deepEqual(active('a ~~gone «»words~~ b'), [MD_COMMAND.strike]);
  assert.deepEqual(active('a ***bo«»th*** b'), [MD_COMMAND.bold, MD_COMMAND.italic].sort());
  assert.deepEqual(active('**a** and «»b and **c**'), []);
  assert.equal(run('a **bo«»ld** b', MD_COMMAND.bold), 'a bo«»ld b');
  assert.equal(run('a ~~gone «»words~~ b', MD_COMMAND.strike), 'a gone «»words b');
  assert.equal(run('a **some «bold» words** b', MD_COMMAND.bold), 'a some «bold» words b');
});

test('the caret in a link shows Link pressed, and Link takes the link off, keeping its words', () => {
  assert.deepEqual(active('see [the do«»cs](https://a.b) here'), [MD_COMMAND.link]);
  assert.deepEqual(active('see [docs](https://a«».b) here'), [MD_COMMAND.link]);
  assert.deepEqual(active('see «»![pic](a.png)'), []);
  assert.equal(run('see [the do«»cs](https://a.b) here', MD_COMMAND.link), 'see «the docs» here');
});

test('lists, quotes and code blocks show their buttons pressed on their lines', () => {
  assert.deepEqual(active('- one «»item'), [MD_COMMAND.bullets]);
  assert.deepEqual(active('1. one «»item'), [MD_COMMAND.numbered]);
  assert.deepEqual(active('- [ ] one «»task'), [MD_COMMAND.tasks]);
  assert.deepEqual(active('> a «»quote'), [MD_COMMAND.quote]);
  assert.deepEqual(active('- «one\n1. two»'), [], 'lines of different lists');
  assert.deepEqual(active('```\n- not a **li«»st**\n```'), [MD_COMMAND.codeBlock], 'in a code block only the code block');
  assert.deepEqual(active('plain «»words'), []);
});

test('a link whose address has brackets comes off whole; a whole link selected shows Link pressed', () => {
  assert.equal(run('see [do«»cs](https://a.b/x(y)) here', MD_COMMAND.link), 'see «docs» here');
  assert.deepEqual(active('see «[docs](https://a.b)» here'), [MD_COMMAND.link]);
  assert.deepEqual(active('see «»[docs](https://a.b) here'), [], 'the caret just before it is outside');
});

test('stars and tildes inside inline code are code, not bold or strikethrough', () => {
  assert.deepEqual(active('a `**wo«»rd**` b'), [MD_COMMAND.code]);
  assert.equal(run('a `**wo«»rd**` b', MD_COMMAND.bold), 'a `**wo**«»**rd**` b');
  assert.deepEqual(active('**a `b` c«»d**'), [MD_COMMAND.bold], 'code inside bold words leaves them bold');
});

test('Code block shows pressed only where its button takes the block off', () => {
  assert.deepEqual(active('```\nco«»de\n```'), [MD_COMMAND.codeBlock]);
  assert.deepEqual(active('``«»`\ncode\n```'), [], 'on its fence');
  assert.deepEqual(active('```\nco«»de'), [], 'a block never closed');
  assert.deepEqual(active('```\nco«de\n```\nmo»re'), [], 'a selection running out of it');
});

test('the caret on backticks that are code inside a longer span takes the outer span off', () => {
  assert.equal(run('``` a `«»` b ```', MD_COMMAND.code), '«a `` b»');
});
