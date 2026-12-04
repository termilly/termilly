// Tests for a terminal's name tooltip (fullNameWhenCut in src/Termilly.Desktop/wwwroot/js/dom.js): a name cut short
// by its ellipsis shows the whole name on hover, a name that fits shows none, whether the user or a To do list named it.
// Run with: node --test tests/js/fullname.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullNameWhenCut } from '../../src/Termilly.Desktop/wwwroot/js/dom.js';

/** A stand-in element: its text needs `scrollWidth` pixels and has `clientWidth` to show them in. */
function element(text, scrollWidth, clientWidth) {
  const listeners = new Map();
  const attrs = new Map();
  return {
    textContent: text, scrollWidth, clientWidth,
    addEventListener(type, fn) { listeners.set(type, fn); },
    hover() { listeners.get('mouseenter')?.(); },
    get title() { return attrs.get('title') ?? ''; },
    set title(value) { attrs.set('title', value); },
    hasTitle() { return attrs.has('title'); },
    removeAttribute(name) { attrs.delete(name); },
  };
}

const LONG = 'Implement: Terminal title fix when a terminal is opened by the To do list';

test('a cut name shows the whole name on hover', () => {
  const name = element(LONG, 600, 180);
  fullNameWhenCut(name);
  name.hover();
  assert.equal(name.title, LONG);
});

test('a name that fits gets no tooltip', () => {
  const name = element('pwsh', 30, 180);
  fullNameWhenCut(name);
  name.hover();
  assert.equal(name.hasTitle(), false);
});

test('a name renamed shorter loses its tooltip on the next hover', () => {
  const name = element(LONG, 600, 180);
  fullNameWhenCut(name);
  name.hover();
  Object.assign(name, { textContent: 'build', scrollWidth: 40 });
  name.hover();
  assert.equal(name.hasTitle(), false);
});

test('the tooltip can go on the element around the name (a strip tab)', () => {
  const name = element(LONG, 600, 150);
  const tab = element('', 0, 0);
  fullNameWhenCut(name, tab);
  tab.hover();
  assert.equal(tab.title, LONG);
  assert.equal(name.hasTitle(), false);
});
