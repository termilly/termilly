// Tests for Settings › Keyboard (js/settings/keyboard.js, js/settings/keys.js): choosing keys, Esc, Backspace and
// Ctrl+click to remove them, a shortcut's reset, keys something already has, and what each row shows.
// Run with: node --test tests/js/keyboardsettings.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { default: KEYBOARD } = await import(`${js}settings/keyboard.js`);
const { setRedraw } = await import(`${js}settings/page.js`);
const { state } = await import(`${js}store.js`);
const { keysOf } = await import(`${js}keymap.js`);

const RENAME = 'renameTerminal';
const RENAME_DEFAULT = 'Ctrl+Shift+R';
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const shortcuts = () => state.settings.interface.shortcuts ?? {};

/** A button the page waits on: its classes, text and blur listener. */
const keysButton = () => {
  const on = new Set();
  const listeners = {};
  return {
    on, listeners, textContent: '', focused: 0,
    classList: { add: c => on.add(c), remove: c => on.delete(c), contains: c => on.has(c) },
    addEventListener: (kind, fn) => { listeners[kind] = fn; },
    removeEventListener: (kind, fn) => { if (listeners[kind] === fn) delete listeners[kind]; },
    focus() { this.focused++; },
  };
};

/**
 * A click in a shortcut's row: on its keys, on its reset button, or elsewhere in the row (its name).
 * @param {'keys' | 'reset' | 'name'} where
 */
const clickRow = (id, where, mods = {}) => {
  const button = keysButton();
  const rowEl = { dataset: { keyId: id }, querySelector: s => (s === '[data-key-edit]' ? button : null) };
  const found = { '[data-key-id]': rowEl, ...(where === 'keys' ? { '[data-key-edit]': button } : {}), ...(where === 'reset' ? { '[data-key-reset]': {} } : {}) };
  const handled = KEYBOARD.click({ target: { closest: s => found[s] ?? null }, ctrlKey: false, ...mods });
  return { button, handled };
};

/** The keys the page takes while a button waits for them. */
let onKey = null;
globalThis.window.addEventListener = (kind, fn) => { if (kind === 'keydown') onKey = fn; };
globalThis.window.removeEventListener = (kind, fn) => { if (onKey === fn) onKey = null; };
const press = (key, mods = {}) => onKey({ key, code: `Key${key.toUpperCase()}`, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, preventDefault() {}, stopPropagation() {}, ...mods });
globalThis.document.removeEventListener = () => {};

const dialogText = () => made.findLast(e => e.className === 'modal-layer')?.innerHTML ?? '';
let redraws = 0;

beforeEach(() => {
  for (const e of made.filter(m => m.className === 'modal-layer')) e.className = '';
  state.settings.interface = { ...state.settings.interface, shortcuts: {} };
  state.settings.commands = { ...state.settings.commands, actions: [{ id: 'code', name: 'Open in VS Code', target: 'code', shortcut: 'Ctrl+Alt+E' }] };
  onKey = null;
  redraws = 0;
  setRedraw(() => { redraws++; });
});

test('a click on the keys waits for them, and the keys pressed are kept', () => {
  const { button, handled } = clickRow(RENAME, 'keys');
  assert.equal(handled, true);
  assert.equal(button.textContent, 'Press the keys');
  assert.ok(button.on.has('capturing'));
  press('Control', { ctrlKey: true });
  assert.ok(onKey, 'a modifier on its own waits for the key');
  press('k', { ctrlKey: true, altKey: true });
  assert.equal(shortcuts()[RENAME], 'Ctrl+Alt+K');
  assert.equal(keysOf(RENAME), 'Ctrl+Alt+K');
  assert.equal(onKey, null);
  assert.ok(!button.on.has('capturing'));
});

test('a second click while waiting changes nothing', () => {
  const { button } = clickRow(RENAME, 'keys');
  const first = onKey;
  KEYBOARD.click({ target: { closest: s => ({ '[data-key-id]': { dataset: { keyId: RENAME } }, '[data-key-edit]': button })[s] ?? null }, ctrlKey: false });
  assert.equal(onKey, first);
});

test('Esc keeps the old keys', () => {
  clickRow(RENAME, 'keys');
  press('Escape');
  assert.equal(shortcuts()[RENAME], undefined);
  assert.equal(onKey, null);
  assert.equal(redraws, 1);
});

test('leaving the button keeps the old keys', () => {
  const { button } = clickRow(RENAME, 'keys');
  button.listeners.blur();
  assert.equal(shortcuts()[RENAME], undefined);
  assert.equal(onKey, null);
});

test('Backspace or Delete while waiting removes the keys', () => {
  clickRow(RENAME, 'keys');
  press('Backspace');
  assert.equal(shortcuts()[RENAME], '');
  clickRow('selectAll', 'keys');
  press('Delete');
  assert.equal(shortcuts().selectAll, '');
});

test('Ctrl+Backspace removes nothing and goes on waiting', () => {
  clickRow(RENAME, 'keys');
  press('Backspace', { ctrlKey: true, code: 'Backspace' });
  assert.equal(shortcuts()[RENAME], undefined);
  assert.ok(onKey);
});

test('Ctrl+click on the keys removes them at once', () => {
  clickRow(RENAME, 'keys', { ctrlKey: true });
  assert.equal(shortcuts()[RENAME], '');
  assert.equal(onKey, null);
});

test('reset brings the default back, kept as no change at all', () => {
  state.settings.interface.shortcuts = { [RENAME]: 'Ctrl+Alt+K' };
  clickRow(RENAME, 'reset');
  assert.equal(RENAME in shortcuts(), false);
  assert.equal(keysOf(RENAME), RENAME_DEFAULT);
});

test('choosing the default keys again is no change', () => {
  state.settings.interface.shortcuts = { [RENAME]: 'Ctrl+Alt+K' };
  clickRow(RENAME, 'keys');
  press('r', { ctrlKey: true, shiftKey: true });
  assert.equal(RENAME in shortcuts(), false);
});

test('keys another shortcut has are not taken, and say whose they are', async () => {
  clickRow(RENAME, 'keys');
  press('a', { ctrlKey: true, shiftKey: true });
  await settle();
  assert.equal(shortcuts()[RENAME], undefined);
  assert.match(dialogText(), /Choose other keys/);
  assert.match(dialogText(), /Select all text/);
});

test('fixed keys, an action\'s keys and keys with no Ctrl or Alt are not taken', async () => {
  for (const [key, mods, says] of [['1', { ctrlKey: true, shiftKey: true, code: 'Digit1' }, /shell 1/], ['e', { ctrlKey: true, altKey: true }, /Open in VS Code/], ['q', {}, /Ctrl or Alt/]]) {
    clickRow(RENAME, 'keys');
    press(key, mods);
    await settle();
    assert.equal(shortcuts()[RENAME], undefined);
    assert.match(dialogText(), says);
  }
});

test('a click outside the rows is not the page\'s', () => {
  assert.equal(KEYBOARD.click({ target: { closest: () => null }, ctrlKey: false }), false);
});

test('the whole row is the button: a click on its name waits for keys on the row\'s keys button, with the focus', () => {
  const { button, handled } = clickRow(RENAME, 'name');
  assert.equal(handled, true);
  assert.equal(button.textContent, 'Press the keys');
  assert.equal(button.focused, 1, 'focused, so leaving it or Esc puts it back');
  press('k', { ctrlKey: true, altKey: true });
  assert.equal(shortcuts()[RENAME], 'Ctrl+Alt+K');
});

test('Ctrl+click anywhere in the row removes the keys', () => {
  clickRow(RENAME, 'name', { ctrlKey: true });
  assert.equal(shortcuts()[RENAME], '');
  assert.equal(onKey, null);
});

test('the page wears the quiet look; only Termilly\'s shortcut rows are buttons', () => {
  const html = KEYBOARD.html();
  assert.match(html, /^<div class="kb-page soft-keys">/);
  assert.equal((html.match(/class="key-row"/g) ?? []).length, (html.match(/data-key-id=/g) ?? []).length);
  assert.match(html, /class="key-row fixed"><span>New terminal with shell/);
  assert.match(html, /class="key-row fixed"><span>Open in VS Code/);
});

test('a changed shortcut shows its keys marked and a reset; an unchanged one shows neither', () => {
  state.settings.interface.shortcuts = { [RENAME]: 'Ctrl+Alt+K', selectAll: '' };
  const html = KEYBOARD.html();
  const rowOf = id => html.slice(html.indexOf(`data-key-id="${id}"`), html.indexOf('</div>', html.indexOf(`data-key-id="${id}"`)));
  assert.match(rowOf(RENAME), /data-key-reset/);
  assert.match(rowOf(RENAME), /act-keys changed/);
  assert.match(rowOf(RENAME), /<kbd>Ctrl<\/kbd>/);
  assert.match(rowOf('selectAll'), />None</);
  assert.doesNotMatch(rowOf('splitRight'), /data-key-reset|changed/);
  assert.match(html, /<h4>Fixed keys<\/h4>/);
  assert.match(html, /<h4>Your actions<\/h4>[\s\S]*Open in VS Code/);
});
