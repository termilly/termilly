// Tests for the control a panel gives the focus to (src/Termilly.Desktop/wwwroot/js/panelplaces.js).
// Run with: node --test tests/js/panelplaces.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

/** What has the focus. @type {any} */
let focused = null;
globalThis.CSS = /** @type {any} */ ({ escape: (/** @type {string} */ s) => s });
globalThis.document = /** @type {any} */ ({ get activeElement() { return focused; } });
const { addPanel, focusPanel, panelOf, panelsShown, keepingFocus } = await import('../../src/Termilly.Desktop/wwwroot/js/panelplaces.js');

/** A control with its data. @param {Record<string, string>} data */
const control = data => ({
  id: '', tagName: 'BUTTON', disabled: false, attributes: Object.entries(data).map(([name, value]) => ({ name, value })),
  matches: () => true, getClientRects: () => [{}], focus() { focused = this; },
});
const selectorOf = c => `button${c.attributes.map(a => `[${a.name}="${a.value}"]`).join('')}`;

/** A panel with these controls. @param {any[]} controls */
function panelWith(controls) {
  const el = {
    controls, ownerDocument: globalThis.document, box: { width: 100, height: 100 }, focusin: null,
    addEventListener(_type, fn) { this.focusin = fn; },
    contains(node) { return node === this || this.controls.includes(node); },
    querySelectorAll(selector) { return this.controls.filter(c => selectorOf(c) === selector); },
    getBoundingClientRect() { return this.box; },
  };
  const place = { el: /** @type {any} */ (el), focusMain: () => el.controls[0]?.focus() };
  addPanel(place);
  /** The user works with a control. */
  const use = c => el.focusin({ target: c });
  return { el, place, use };
}

beforeEach(() => { focused = null; });

test('a panel not used yet gives its main control, then the one last used', () => {
  const [first, second] = [control({ 'data-a': '1' }), control({ 'data-a': '2' })];
  const { place, use } = panelWith([first, second]);
  focusPanel(place);
  assert.equal(focused, first);
  use(second);
  focused = null;
  focusPanel(place);
  assert.equal(focused, second);
});

test('drawn anew, the control for the same thing has it; gone or disabled, the main one', () => {
  const { el, place, use } = panelWith([control({ 'data-a': '1' }), control({ 'data-a': '2' })]);
  use(el.controls[1]);
  el.controls = [control({ 'data-a': '1' }), control({ 'data-a': '2' })];
  focusPanel(place);
  assert.equal(focused, el.controls[1]);
  el.controls[1].disabled = true;
  focusPanel(place);
  assert.equal(focused, el.controls[0]);
  el.controls = [control({ 'data-a': '1' })];
  focusPanel(place);
  assert.equal(focused, el.controls[0]);
});

test('the panel itself in use forgets the control', () => {
  const { el, place, use } = panelWith([control({ 'data-a': '1' }), control({ 'data-a': '2' })]);
  use(el.controls[1]);
  use(el);
  focusPanel(place);
  assert.equal(focused, el.controls[0]);
});

test('closed panels and ones in another window are no place to go', () => {
  const { el, place } = panelWith([control({ 'data-a': '1' })]);
  assert.equal(panelOf(el.controls[0]), place);
  assert.ok(panelsShown().includes(place));
  el.box = { width: 0, height: 0 };
  assert.ok(!panelsShown().includes(place));
  el.box = { width: 100, height: 100 };
  el.ownerDocument = /** @type {any} */ ({});
  assert.ok(!panelsShown().includes(place));
});

test('a list drawn again keeps the focus on its row, and takes none it did not have', () => {
  const { el } = panelWith([control({ 'data-a': '1' })]);
  const redraw = () => { if (el.controls.includes(focused)) focused = null; el.controls = [control({ 'data-a': '1' })]; };
  focused = el.controls[0];
  keepingFocus(/** @type {any} */ (el), redraw);
  assert.equal(focused, el.controls[0]);
  focused = null;
  keepingFocus(/** @type {any} */ (el), redraw);
  assert.equal(focused, null);
});
