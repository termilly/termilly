// Tests for Settings › Actions (js/settings/actions.js): edits wait for Save, removing is at once, choosing keys, closing
// with changes and Restore. Run with: node --test tests/js/actionsettings.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { default: ACTIONS } = await import(`${js}settings/actions.js`);
const { layer, setRedraw, closeSettings } = await import(`${js}settings/page.js`);
const { state } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);

const saved = () => state.settings.commands.actions;
const named = id => saved().find(a => a.id === id);
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const html = () => ACTIONS.html();

const classes = (on = new Set()) => ({ add: c => on.add(c), remove: c => on.delete(c), toggle() {}, contains: c => on.has(c) });
/** A control in an action's form, as a click or typing in it finds it. */
const inForm = (id, selector, extra = {}) => {
  const el = { dataset: {}, classList: classes(), addEventListener() {}, removeEventListener() {}, focus() {}, textContent: '', innerHTML: '', ...extra };
  const form = { dataset: { act: id }, getAttribute: () => id, querySelector: () => null, querySelectorAll: () => [] };
  const closest = s => ({ '[data-act]': form, [selector]: el })[s] ?? null;
  return Object.assign(el, { closest, matches: s => s === selector || s === `[data-act-field="${el.dataset.actField}"]` });
};
const click = (id, selector, extra = {}) => ACTIONS.click({ target: inForm(id, selector), ctrlKey: false, ...extra });
const type = (id, field, value) => ACTIONS.input({ target: inForm(id, '[data-act-field]', { dataset: { actField: field }, value }) });

/** The keys the page takes while a button waits for them. */
let onKey = null;
globalThis.window.addEventListener = (kind, fn) => { if (kind === 'keydown') onKey = fn; };
globalThis.window.removeEventListener = (kind, fn) => { if (onKey === fn) onKey = null; };
const press = (key, mods = {}) => onKey({ key, code: `Key${key.toUpperCase()}`, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, preventDefault() {}, stopPropagation() {}, ...mods });

globalThis.document.removeEventListener = () => {};

/** The newest dialog's button, clicked. */
const answer = async selector => {
  const dialog = made.findLast(e => e.className === 'modal-layer').firstElementChild;
  dialog.querySelector(selector).click();
  await settle();
};
const dialogText = () => made.findLast(e => e.className === 'modal-layer')?.innerHTML ?? '';

beforeEach(async () => {
  // What an earlier test left unsaved goes.
  layer.hidden = false;
  const closing = closeSettings();
  await settle();
  if (!layer.hidden) await answer('[data-discard]');
  await closing;
  layer.hidden = false;
  for (const e of made.filter(m => m.className === 'modal-layer')) e.className = '';
  state.settings.commands = { ...state.settings.commands, actions: [
    { id: 'web', name: 'Search online', target: 'https://example.com?q={selection}', menu: true },
    { id: 'code', name: 'Open in VS Code', target: 'code', arguments: '{folder}', shortcut: 'Ctrl+Alt+E' },
    { id: 'local', name: 'Open localhost', target: 'http://localhost:{port}', enabled: false },
  ] };
  sentToHost.length = 0;
  onKey = null;
  setRedraw(() => {});
});

test('an edit waits for Save, and only that action is saved', () => {
  type('web', 'name', 'Look it up');
  click('code', '[data-act-menu]');
  assert.equal(named('web').name, 'Search online');
  click('web', '[data-act-save]');
  assert.equal(named('web').name, 'Look it up');
  assert.equal(!!named('code').menu, false);
  click('code', '[data-act-save]');
  assert.equal(named('code').menu, true);
});

test('the On switch waits for Save too', () => {
  click('local', '[data-act-enabled]');
  assert.equal(named('local').enabled, false);
  click('local', '[data-act-save]');
  assert.equal(named('local').enabled, true);
});

test('removing is at once', () => {
  click('web', '[data-act-delete]');
  assert.deepEqual(saved().map(a => a.id), ['code', 'local']);
});

test('keys: chosen, Esc keeps them, Backspace and Ctrl+click take them away', () => {
  click('web', '[data-act-keys]');
  press('k', { ctrlKey: true, altKey: true });
  click('web', '[data-act-save]');
  assert.equal(named('web').shortcut, 'Ctrl+Alt+K');
  click('web', '[data-act-keys]');
  press('Escape');
  assert.equal(onKey, null);
  click('web', '[data-act-save]');
  assert.equal(named('web').shortcut, 'Ctrl+Alt+K');
  click('web', '[data-act-keys]');
  press('Backspace');
  click('web', '[data-act-save]');
  assert.equal(named('web').shortcut, null);
  click('code', '[data-act-keys]', { ctrlKey: true });
  click('code', '[data-act-save]');
  assert.equal(named('code').shortcut, null);
});

test('keys another action has are refused, saying whose they are', async () => {
  click('web', '[data-act-keys]');
  press('e', { ctrlKey: true, altKey: true });
  assert.match(dialogText(), /Open in VS Code/);
  await answer('[data-ok]');
  click('web', '[data-act-save]');
  assert.equal(named('web').shortcut, undefined);
});

test('keys another action was given and not saved yet are refused too', async () => {
  click('web', '[data-act-keys]');
  press('k', { ctrlKey: true, altKey: true });
  click('code', '[data-act-keys]');
  press('k', { ctrlKey: true, altKey: true });
  assert.match(dialogText(), /Search online/);
  await answer('[data-ok]');
});

test('a second click on the keys button doesn’t wait twice', () => {
  const button = inForm('web', '[data-act-keys]');
  ACTIONS.click({ target: button, ctrlKey: false });
  const first = onKey;
  ACTIONS.click({ target: button, ctrlKey: false });
  assert.equal(onKey, first);
  press('Escape');
});

test('closing with changes asks: Save saves them all, Cancel stays', async () => {
  type('web', 'name', 'A');
  ACTIONS.actions.addAction();
  closeSettings();
  await settle();
  assert.match(dialogText(), /2 actions have changes/);
  await answer('[data-cancel]');
  assert.equal(layer.hidden, false);
  closeSettings();
  await settle();
  await answer('[data-ok]');
  assert.equal(layer.hidden, true);
  assert.deepEqual(saved().map(a => a.name), ['A', 'Open in VS Code', 'Open localhost', 'New action']);
});

test('closing with changes and Don’t save drops them', async () => {
  type('web', 'name', 'A');
  closeSettings();
  await settle();
  await answer('[data-discard]');
  assert.equal(layer.hidden, true);
  assert.equal(named('web').name, 'Search online');
  assert.doesNotMatch(html(), /value="A"/);
});

test('Restore asks, drops the changes and takes the host’s actions', async () => {
  type('web', 'name', 'A');
  ACTIONS.actions.resetActions();
  await answer('[data-ok]');
  assert.ok(sentToHost.some(m => m.type === 'action:defaults'));
  receiveFromHost({ type: 'action:defaults', actions: [{ id: 'web', name: 'Theirs', target: 'x' }] });
  assert.deepEqual(saved().map(a => a.name), ['Theirs']);
  assert.match(html(), /Theirs/);
});

const list = () => [...html().matchAll(/class="act-item([^"]*)"[^>]*data-act-pick="(\w+)"\s+aria-selected="(\w+)"/g)].map(m => `${m[3] === 'true' ? '*' : ''}${m[2]}${m[1]}`);
const pickIn = id => ACTIONS.click({ target: { closest: s => (s === '[data-act-pick]' ? { dataset: { actPick: id } } : null) }, ctrlKey: false });
const arrow = (id, key) => ACTIONS.key({ key, target: { closest: () => ({ dataset: { actPick: id } }) } });

test('only the picked action has a form; one that’s off says so in the list', () => {
  pickIn('code');
  assert.deepEqual(list(), ['web', '*code', 'local off']);
  assert.equal([...html().matchAll(/data-act="/g)].length, 1);
  assert.match(html(), /value="\{folder\}"/);
  assert.match(html(), /class="act-off">Off</);
});

test('Up and Down pick the action before or after, and stop at the ends', () => {
  pickIn('web');
  assert.equal(arrow('web', 'ArrowDown'), true);
  assert.deepEqual(list(), ['web', '*code', 'local off']);
  arrow('local', 'ArrowDown');
  assert.deepEqual(list(), ['web', 'code', '*local off']);
  assert.equal(arrow('local', 'Enter'), false);
});

test('picking another action keeps the changes and marks them; Cancel drops only that one’s', () => {
  pickIn('web');
  assert.match(html(), /data-act-waiting hidden/);
  type('web', 'name', 'A');
  type('code', 'name', 'B');
  assert.match(html(), /data-act-waiting>/);
  pickIn('local');
  assert.deepEqual(list(), ['web unsaved', 'code unsaved', '*local off']);
  click('web', '[data-act-cancel]');
  assert.deepEqual(list(), ['web', 'code unsaved', '*local off']);
});

test('a new action is picked, and goes again with Cancel; removing one picks its neighbour', () => {
  ACTIONS.actions.addAction();
  const id = list().at(-1).match(/\*(\w+) unsaved/)[1];
  click(id, '[data-act-cancel]');
  assert.deepEqual(list(), ['web', 'code', '*local off']);
  pickIn('web');
  click('web', '[data-act-delete]');
  assert.deepEqual(list(), ['*code', 'local off']);
  click('local', '[data-act-delete]');
  click('code', '[data-act-delete]');
  assert.match(html(), /No actions yet/);
});

test('arguments show only for a program, and {url} and {image} say when the action shows', () => {
  pickIn('web');
  assert.match(html(), /data-act-args hidden/);
  assert.match(html(), /data-act-var="\{url\}" title="The action shows only on links"/);
  pickIn('code');
  assert.doesNotMatch(html(), /data-act-args hidden/);
});
