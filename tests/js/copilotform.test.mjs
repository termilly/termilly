// Tests for Copilot's question with choices (its ask_user form), read off its screen (src/Termilly.Desktop/wwwroot/js/
// copilotform.js), as Copilot 1.0.128 draws it: rules above and below, no box, no numbers.
// Run with: node --test tests/js/copilotform.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { copilotForm } = await import('../../src/Termilly.Desktop/wwwroot/js/copilotform.js');

const RULE = '─'.repeat(60);
/** The form as the user saw it, with the pointer on the row given. @param {number} at @param {string} [typedRow] */
const screen = (at, typedRow = 'Other (type your answer)') => {
  const choices = ['Local repository or folder', 'Code snippet', 'Screenshot or image', typedRow];
  return [
    '● Earlier words', '', RULE,
    ' Copilot needs information.',
    ' What should I review—the Termilly code in a local folder/repository, or a code',
    ' snippet/screenshot you want me to judge?', '',
    ' Code source:', ' Choose a local source or paste/upload the code.',
    ...choices.map((label, i) => ` ${i === at ? '❯' : ' '} ${label}`), '',
    ' ↑/↓ select · enter accept · ctrl+d decline · esc cancel', RULE, '',
  ];
};

test("Copilot's question with choices is read: the question, its field, its choices, the row for typed words", () => {
  const menu = copilotForm(screen(0));
  assert.equal(menu.title, 'What should I review—the Termilly code in a local folder/repository, or a code snippet/screenshot you want me to judge?');
  assert.deepEqual(menu.context, ['Code source:', 'Choose a local source or paste/upload the code.']);
  assert.deepEqual(menu.choices.map(c => [c.key, c.label, c.picked]),
    [['1', 'Local repository or folder', true], ['2', 'Code snippet', false], ['3', 'Screenshot or image', false]]);
  assert.equal(menu.typed, '4');
  assert.equal(menu.pointer, '1');
});

test('the pointer is known on any row, the typed row too once it shows its empty box', () => {
  assert.equal(copilotForm(screen(2)).pointer, '3');
  const typing = copilotForm(screen(3, 'Type your answer...'));
  assert.equal(typing.pointer, '4');
  assert.equal(typing.typed, '4');
  assert.equal(typing.choices.some(c => c.picked), false);
});

test('anything else is no form: no keys row, no pointer, a permission box, another heading', () => {
  assert.equal(copilotForm(screen(0).filter(row => !row.includes('enter accept'))), null);
  assert.equal(copilotForm(screen(-1)), null);
  assert.equal(copilotForm(screen(0).map(row => row.replace('needs information.', 'says hello'))), null);
  assert.equal(copilotForm(['╭────╮', '│ Allow path access │', '│ ❯ 1. Yes │', '│ ↑/↓ to navigate · enter to select · esc to cancel │', '╰────╯']), null);
});

test('a form with several fields is left to the terminal', () => {
  const rows = screen(0);
  const at = rows.indexOf(' Code source:');
  rows.splice(at, 0, ' Language:', '   TypeScript', '   C#', '');
  assert.equal(copilotForm(rows), null);
});
