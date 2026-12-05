// Tests for the Scroll to end button (src/Termilly.Desktop/wwwroot/js/scrolltoend.js): it shows in a terminal's
// lower-right corner while the terminal is scrolled up, and a click scrolls to the end.
// Run with: node --test tests/js/scrolltoend.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inCorner, scrolledUp, wireScrollToEnd, CORNER_PX, SCROLL_TO_END_ICON } from '../../src/Termilly.Desktop/wwwroot/js/scrolltoend.js';

const BOX = { left: 0, top: 0, right: 800, bottom: 600 };

test('the corner is the lower-right square of CORNER_PX', () => {
  assert.equal(inCorner(BOX, 790, 590), true);
  assert.equal(inCorner(BOX, BOX.right - CORNER_PX, BOX.bottom - CORNER_PX), true);
  assert.equal(inCorner(BOX, BOX.right - CORNER_PX - 1, 590), false);
  assert.equal(inCorner(BOX, 790, BOX.bottom - CORNER_PX - 1), false);
  assert.equal(inCorner(BOX, 10, 10), false);
  assert.equal(inCorner(BOX, 801, 590), false);
});

test('scrolled up means the view is above the end of the buffer', () => {
  assert.equal(scrolledUp({ viewportY: 10, baseY: 50 }), true);
  assert.equal(scrolledUp({ viewportY: 50, baseY: 50 }), false);
});

/** An element with listeners, classes and attributes: as much as wireScrollToEnd uses. */
function fakeElement(doc) {
  const listeners = {};
  const classes = new Set();
  return {
    ownerDocument: doc, children: [], attrs: {}, listeners,
    classList: {
      toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); },
      contains: name => classes.has(name),
    },
    setAttribute(key, value) { this.attrs[key] = value; },
    append(child) { this.children.push(child); },
    addEventListener(type, fn) { listeners[type] = fn; },
    getBoundingClientRect: () => BOX,
  };
}

function fakeTerminal() {
  const doc = { createElement: () => fakeElement(doc) };
  const handlers = { scroll: [], buffer: [] };
  const term = {
    element: fakeElement(doc),
    buffer: { active: { viewportY: 10, baseY: 50 }, onBufferChange: fn => handlers.buffer.push(fn) },
    onScroll: fn => handlers.scroll.push(fn),
    focused: false,
    scrollToBottom() { this.buffer.active.viewportY = this.buffer.active.baseY; handlers.scroll.forEach(fn => fn()); },
    focus() { this.focused = true; },
  };
  wireScrollToEnd(term);
  return { term, button: term.element.children[0] };
}

const SHOWN = 'shown';

test('the button shows in the corner while scrolled up, and hides when the pointer leaves', () => {
  const { term, button } = fakeTerminal();
  assert.equal(button.attrs['aria-label'], 'Scroll to end');
  term.element.listeners.mousemove({ clientX: 100, clientY: 100 });
  assert.equal(button.classList.contains(SHOWN), false);
  term.element.listeners.mousemove({ clientX: 790, clientY: 590 });
  assert.equal(button.classList.contains(SHOWN), true);
  term.element.listeners.mouseleave();
  assert.equal(button.classList.contains(SHOWN), false);
});

test('at the end there is nothing to show', () => {
  const { term, button } = fakeTerminal();
  term.buffer.active.viewportY = term.buffer.active.baseY;
  term.element.listeners.mousemove({ clientX: 790, clientY: 590 });
  assert.equal(button.classList.contains(SHOWN), false);
});

test('a click scrolls to the end, gives the terminal focus and hides the button', () => {
  const { term, button } = fakeTerminal();
  term.element.listeners.mousemove({ clientX: 790, clientY: 590 });
  button.listeners.click();
  assert.equal(term.buffer.active.viewportY, term.buffer.active.baseY);
  assert.equal(term.focused, true);
  assert.equal(button.classList.contains(SHOWN), false);
});

test('the icon is an arrow down onto a line, no circle (the button is round already), on whole pixels', () => {
  assert.doesNotMatch(SCROLL_TO_END_ICON, /<circle/);
  // The line at the end, nine pixels wide, along a pixel row's middle.
  assert.match(SCROLL_TO_END_ICON, /M3 12\.5h9/);
  // Square ends, so no stroke spills half a pixel past its run.
  assert.match(SCROLL_TO_END_ICON, /stroke-linecap="butt"/);
});
