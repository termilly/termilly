// Tests for selecting a panel and going into it (src/Termilly.Desktop/wwwroot/js/panelplaces.js).
// Run with: node --test tests/js/panelplaces.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

/** What has the focus. @type {any} */
let focused = null;
globalThis.CSS = /** @type {any} */ ({ escape: (/** @type {string} */ s) => s });
globalThis.document = /** @type {any} */ ({ get activeElement() { return focused; } });
const { addPanel, selectPanel, enterPanel, panelOf, panelsShown, keepingFocus } = await import('../../src/Termilly.Desktop/wwwroot/js/panelplaces.js');

/** An element's attributes. @param {Record<string, string>} data */
const attributesOf = data => Object.entries(data).map(([name, value]) => ({ name, value }));
/** A control with its data, in a box with data of its own. @param {Record<string, string>} data @param {{ box?: Record<string, string>, editor?: boolean }} [more] */
const control = (data, { box, editor = false } = {}) => ({
  id: '', parentElement: box ? { attributes: attributesOf(box), parentElement: null } : null,
  tagName: 'BUTTON', editor, disabled: false, shown: true, attributes: attributesOf(data),
  matches: () => true, getClientRects() { return this.shown ? [{}] : []; }, focus() { focused = this; },
});
const dataOf = el => el.attributes.map(a => `[${a.name}="${a.value}"]`).join('');
const selectorOf = c => `${c.parentElement ? `${dataOf(c.parentElement)} ` : ''}button${dataOf(c)}`;

/** A panel with these controls. @param {any[]} controls @param {() => void} [focusFirst] */
function panelWith(controls, focusFirst) {
  const classes = new Set();
  const el = {
    controls, ownerDocument: globalThis.document, box: { width: 100, height: 100 }, tabIndex: null,
    classList: { add: (/** @type {string} */ c) => classes.add(c), contains: (/** @type {string} */ c) => classes.has(c) },
    hasAttribute() { return this.tabIndex !== null; },
    contains(node) { return node === this || this.controls.includes(node); },
    querySelectorAll(selector) {
      if (selector.startsWith('input:not')) return this.controls.filter(c => c.editor);
      return selector.startsWith('button, ') ? this.controls : this.controls.filter(c => selectorOf(c) === selector);
    },
    getBoundingClientRect() { return this.box; },
    focus() { focused = this; },
  };
  const place = { el: /** @type {any} */ (el), focusFirst };
  addPanel(place);
  return { el: /** @type {any} */ (el), place };
}

beforeEach(() => { focused = null; });

test('a selected panel has the focus itself, none of its controls', () => {
  const { el } = panelWith([control({ 'data-a': '1' })]);
  assert.equal(selectPanel(el), true);
  assert.equal(focused, el);
  assert.equal(el.tabIndex, -1);
});

test('one that does not take the focus says so', () => {
  const { el } = panelWith([]);
  el.focus = () => {};
  assert.equal(selectPanel(el), false);
});

test('Tab goes to the first editor, else to the first control there is', () => {
  const [button, hidden, editor] = [control({ 'data-a': '1' }), control({ 'data-a': '2' }, { editor: true }), control({ 'data-a': '3' }, { editor: true })];
  hidden.shown = false;
  const { el } = panelWith([button, hidden, editor]);
  selectPanel(el);
  assert.equal(enterPanel(el), true);
  assert.equal(focused, editor);
  editor.disabled = true;
  selectPanel(el);
  enterPanel(el);
  assert.equal(focused, button);
});

test('Tab passes over controls that do not take the focus, and is the browser\'s when none does', () => {
  const [inert, button] = [control({ 'data-a': '1' }, { editor: true }), control({ 'data-a': '2' })];
  inert.focus = () => {};
  // The control the panel names doesn't take it either.
  const { el } = panelWith([inert, button], () => inert.focus());
  selectPanel(el);
  assert.equal(enterPanel(el), true);
  assert.equal(focused, button);
  button.focus = () => {};
  selectPanel(el);
  assert.equal(enterPanel(el), false);
  assert.equal(focused, el);
});

test('Tab goes to the control the panel names, each time', () => {
  const [first, second] = [control({ 'data-a': '1' }), control({ 'data-a': '2' })];
  const { el } = panelWith([first, second], () => second.focus());
  for (let time = 0; time < 2; time++) {
    selectPanel(el);
    enterPanel(el);
    assert.equal(focused, second);
  }
});

test('Tab on a control in the panel, or in one never selected, stays the browser\'s', () => {
  const { el } = panelWith([control({ 'data-a': '1' })]);
  assert.equal(enterPanel(el), false);
  selectPanel(el);
  assert.equal(enterPanel(/** @type {any} */ ({ classList: { contains: () => false } })), false);
});

test('closed panels and ones in another window are not in the main window', () => {
  const { el, place } = panelWith([control({ 'data-a': '1' })]);
  assert.equal(panelOf(el.controls[0]), place);
  assert.ok(panelsShown().includes(place));
  el.box = { width: 0, height: 0 };
  assert.ok(!panelsShown().includes(place));
  el.box = { width: 100, height: 100 };
  el.ownerDocument = {};
  assert.ok(!panelsShown().includes(place));
});

/** Draws a list anew: what had the focus in it loses it. @param {any} el @param {() => any[]} rows */
const redraw = (el, rows) => () => {
  if (el.controls.includes(focused)) focused = null;
  el.controls = rows();
};

test('a list drawn again keeps the focus on its row, and takes none it did not have', () => {
  const rows = () => ['1', '2'].map(ws => control({ 'data-new-in': '' }, { box: { 'data-ws': ws } }));
  const { el } = panelWith(rows());
  focused = el.controls[1];
  keepingFocus(el, redraw(el, rows));
  assert.equal(focused, el.controls[1]);
  focused = null;
  keepingFocus(el, redraw(el, rows));
  assert.equal(focused, null);
});

test('of several alike after a redraw none is guessed', () => {
  const rows = () => [control({ 'data-act': 'x' }), control({ 'data-act': 'x' })];
  const { el } = panelWith(rows());
  focused = el.controls[1];
  keepingFocus(el, redraw(el, rows));
  assert.equal(focused, null);
});
