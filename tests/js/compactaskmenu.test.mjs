// Tests for Claude Code's questions as the Chat's card shows them (src/Termilly.Desktop/wwwroot/js/compactaskmenu.js):
// what they ask from the session file, how they stand from the screen, with screens as Claude Code 2.1.339 draws them.
// Run with: node --test tests/js/compactaskmenu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};

const { questionMenu } = await import('../../src/Termilly.Desktop/wwwroot/js/compactaskmenu.js');
const { readMenu, menuKey } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');

const FRUITS = { question: 'Which fruits do you like?', header: 'Fruits', multi: true, options: [
  { label: 'Apple', description: 'Crisp' }, { label: 'Pear', description: 'Soft' }, { label: 'Plum', description: 'Tart' }] };

/** The fruits question on the screen, with its rows as given. @param {string[]} rows */
const fruitsScreen = rows => /** @type {any} */ (readMenu(['─────────────────────────────', '  Ask · Fruits', '  Which fruits do you like?', ...rows,
  '  ↑/↓ to navigate · Space to toggle · Esc to cancel']));

test('a question with one pick is as before: choices from the session file, its typed row after them', () => {
  const menu = questionMenu({ ...FRUITS, multi: false });
  assert.deepEqual(menu.choices.map(c => [c.key, c.label, c.detail, c.checked]), [['1', 'Apple', 'Crisp', undefined], ['2', 'Pear', 'Soft', undefined], ['3', 'Plum', 'Tart', undefined]]);
  assert.equal(menu.typed, '4');
  assert.equal(menu.multi, undefined);
  assert.equal(menu.step, undefined);
});

test('several picks on the screen: the words from the session file, the boxes and pointer from the screen', () => {
  const screen = fruitsScreen(['    1. [ ] Apple', '  ❯ 2. [✔] Pear', '    3. [ ] Plum', '    4. [ ] Type something else', '       Submit']);
  const menu = questionMenu(FRUITS, { screen, only: true });
  assert.deepEqual(menu.choices.map(c => [c.key, c.label, c.detail, c.checked, c.picked]), [
    ['1', 'Apple', 'Crisp', false, false], ['2', 'Pear', 'Soft', true, true], ['3', 'Plum', 'Tart', false, false]]);
  assert.equal(menu.multi, true);
  assert.equal(menu.typed, '4');
  assert.equal(menu.typedChecked, false);
  assert.equal(menu.step, 'Submit');
  assert.equal(menu.stepPointed, false);
});

test('words typed in the row: the card holds them, ticked, and they are no choice', () => {
  const screen = fruitsScreen(['    1. [ ] Apple', '    2. [ ] Pear', '    3. [ ] Plum', '  ❯ 4. [✔] Mango', '       Submit']);
  const menu = questionMenu(FRUITS, { screen, only: true });
  assert.deepEqual(menu.choices.map(c => c.label), ['Apple', 'Pear', 'Plum']);
  assert.equal(menu.typedText, 'Mango');
  assert.equal(menu.typedChecked, true);
});

test('not on the screen (a short terminal): the choices still, their boxes unknown, Submit for the only question', () => {
  const menu = questionMenu(FRUITS, { screen: null, only: true });
  assert.deepEqual(menu.choices.map(c => [c.label, c.checked]), [['Apple', undefined], ['Pear', undefined], ['Plum', undefined]]);
  assert.equal(menu.step, 'Submit');
  assert.equal(menu.typed, '4');
  assert.ok(menuKey(menu));
});

test('one of several questions goes on with Next', () => {
  assert.equal(questionMenu(FRUITS, { screen: null, only: false }).step, 'Next');
});

test('a box ticked makes it another menu, so a card drawn before can\'t press', () => {
  const before = questionMenu(FRUITS, { screen: fruitsScreen(['  ❯ 1. [ ] Apple', '    2. [ ] Pear', '    3. [ ] Plum', '       Submit']) });
  const after = questionMenu(FRUITS, { screen: fruitsScreen(['  ❯ 1. [✔] Apple', '    2. [ ] Pear', '    3. [ ] Plum', '       Submit']) });
  assert.notEqual(menuKey(after), menuKey(before));
});

test('words typed in the row make it another menu, so a draft of the words before doesn\'t come back', () => {
  const rows = (/** @type {string} */ words) => fruitsScreen(['    1. [ ] Apple', '    2. [ ] Pear', '    3. [ ] Plum', `  ❯ 4. [✔] ${words}`, '       Submit']);
  assert.notEqual(menuKey(questionMenu(FRUITS, { screen: rows('Fig') })), menuKey(questionMenu(FRUITS, { screen: rows('Mango') })));
});

test('a question with one pick takes the pointer from the screen, so Enter on the card picks what the terminal shows', () => {
  const screen = /** @type {any} */ (readMenu(['─────────────────────────────', '  Which fruit?', '    1. Apple', '  ❯ 2. Pear', '    3. Plum', '    4. Type something else']));
  const menu = questionMenu({ ...FRUITS, question: 'Which fruit?', multi: false }, { screen });
  assert.deepEqual(menu.choices.map(c => c.picked), [false, true, false]);
  assert.equal(menuKey(menu), menuKey(questionMenu({ ...FRUITS, question: 'Which fruit?', multi: false })));
});
