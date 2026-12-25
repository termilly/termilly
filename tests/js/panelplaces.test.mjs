// Tests for the control a panel gives the focus to (src/Termilly.Desktop/wwwroot/js/panelplaces.js).
// Run with: node --test tests/js/panelplaces.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

/** What has the focus. @type {any} */
let focused = null;
globalThis.CSS = /** @type {any} */ ({ escape: (/** @type {string} */ s) => s });
globalThis.document = /** @type {any} */ ({ get activeElement() { return focused; } });
const { addPanel, focusPanel, panelOf, panelsShown, keepingFocus } = await import('../../src/Termilly.Desktop/wwwroot/js/panelplaces.js');

/** An element's attributes. @param {Record<string, string>} data */
const attributesOf = data => Object.entries(data).map(([name, value]) => ({ name, value }));
/** A control with its data, in a box with data of its own. @param {Record<string, string>} data @param {Record<string, string>} [box] */
const control = (data, box) => ({
  id: '', parentElement: box ? { attributes: attributesOf(box), parentElement: null } : null, tagName: 'BUTTON', disabled: false, attributes: attributesOf(data),
  matches: () => true, getClientRects: () => [{}], focus() { focused = this; },
});
const dataOf = el => el.attributes.map(a => `[${a.name}="${a.value}"]`).join('');
const selectorOf = c => `${c.parentElement ? `${dataOf(c.parentElement)} ` : ''}button${dataOf(c)}`;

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

test('a button each row has is found again in its own row', () => {
  const rows = () => ['1', '2'].map(task => control({ 'data-td': 'status' }, { 'data-task': task }));
  const { el, place, use } = panelWith(rows());
  use(el.controls[1]);
  el.controls = rows();
  focusPanel(place);
  assert.equal(focused, el.controls[1]);
});

test('of several alike after a redraw none is guessed: the main one', () => {
  const rows = () => [control({ 'data-main': '' }), control({ 'data-act': 'x' }), control({ 'data-act': 'x' })];
  const { el, place, use } = panelWith(rows());
  use(el.controls[2]);
  focusPanel(place);
  assert.equal(focused, el.controls[2], 'still there, it is the same one');
  el.controls = rows();
  focusPanel(place);
  assert.equal(focused, el.controls[0]);
});

test('a control last used that does not take the focus gives it to the main one', () => {
  const { el, place, use } = panelWith([control({ 'data-a': '1' }), control({ 'data-a': '2' })]);
  use(el.controls[1]);
  el.controls[1].focus = () => {};
  assert.equal(focusPanel(place), true);
  assert.equal(focused, el.controls[0]);
});

test('a panel with nothing to take the focus says so', () => {
  assert.equal(focusPanel(panelWith([control({ 'data-a': '1' })]).place), true);
  focused = null;
  assert.equal(focusPanel(panelWith([]).place), false);
});

test('an element that stands for something else now is not the one last used', () => {
  const { el, place, use } = panelWith([control({ 'data-main': '' }), control({ 'data-run': 'a' })]);
  use(el.controls[1]);
  el.controls[1].attributes = attributesOf({ 'data-run': 'b' });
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
