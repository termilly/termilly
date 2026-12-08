// Tests for a terminal's name tooltip (fullNameWhenCut in src/Termilly.Desktop/wwwroot/js/dom.js): a name cut short
// by its ellipsis shows the whole name on hover, a name that fits shows none, whether the user or a To do list named it.
// Run with: node --test tests/js/fullname.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullNameWhenCut, fullNamesInRows, TIP_HEAD_ATTR } from '../../src/Termilly.Desktop/wwwroot/js/dom.js';

/**
 * A stand-in element: its text needs `scrollWidth` pixels and has `clientWidth` to show them in. Like a browser, an
 * element without a title shows its parent's on hover, and one with an empty title shows none.
 */
function element(text, scrollWidth, clientWidth, parent = null) {
  const listeners = new Map();
  const attrs = new Map();
  return {
    textContent: text, scrollWidth, clientWidth,
    addEventListener(type, fn) { listeners.set(type, fn); },
    hover() { listeners.get('mouseenter')?.(); },
    get title() { return attrs.get('title') ?? ''; },
    set title(value) { attrs.set('title', value); },
    removeAttribute(name) { attrs.delete(name); },
    /** The tooltip a browser shows over it. */
    tooltip() { return attrs.has('title') ? attrs.get('title') : parent?.tooltip() ?? ''; },
  };
}

const LONG = 'Implement: Terminal title fix when a terminal is opened by the To do list';
const OPENED_FROM = 'Opened from To do';

test('a cut name shows the whole name on hover', () => {
  const name = element(LONG, 600, 180);
  fullNameWhenCut(name);
  name.hover();
  assert.equal(name.tooltip(), LONG);
});

test('a name that fits gets no tooltip', () => {
  const name = element('pwsh', 30, 180);
  fullNameWhenCut(name);
  name.hover();
  assert.equal(name.tooltip(), '');
});

test("a name that fits doesn't show the header's Opened from, which the rest of the header keeps", () => {
  const header = element('', 0, 0);
  header.title = OPENED_FROM;
  const name = element('pwsh', 30, 180, header);
  fullNameWhenCut(name);
  name.hover();
  assert.equal(name.tooltip(), '');
  assert.equal(header.tooltip(), OPENED_FROM);
});

test('a name renamed shorter loses its tooltip on the next hover', () => {
  const name = element(LONG, 600, 180);
  fullNameWhenCut(name);
  name.hover();
  Object.assign(name, { textContent: 'build', scrollWidth: 40 });
  name.hover();
  assert.equal(name.tooltip(), '');
});

test('the tooltip can go on the element around the name (a strip tab)', () => {
  const name = element(LONG, 600, 150);
  const tab = element('', 0, 0);
  fullNameWhenCut(name, tab);
  tab.hover();
  assert.equal(tab.tooltip(), LONG);
  assert.equal(name.tooltip(), '');
});

test("a list's row has its whole name as the tooltip's head only while the name is cut, however the row was drawn", () => {
  let over = () => {};
  const list = { addEventListener(type, fn) { assert.equal(type, 'pointerover'); over = fn; } };
  fullNamesInRows(list, '.tab-row', '.name');
  const attrs = new Map();
  const name = { textContent: LONG, scrollWidth: 600, clientWidth: 180 };
  const row = { querySelector: () => name, setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k) };
  over({ target: { closest: () => row } });
  assert.equal(attrs.get(TIP_HEAD_ATTR), LONG);
  Object.assign(name, { textContent: 'build', scrollWidth: 40 });
  over({ target: { closest: () => row } });
  assert.equal(attrs.has(TIP_HEAD_ATTR), false);
  over({ target: { closest: () => null } }); // between the rows
});
