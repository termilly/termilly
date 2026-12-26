// Tests for the Scroll to end button (src/Termilly.Desktop/wwwroot/js/scrolltoend.js): it shows in a terminal's
// bottom middle while the terminal is scrolled up and the pointer is in its bottom third, and a click scrolls to the end.
// Run with: node --test tests/js/scrolltoend.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scrolledUp, wireScrollToEnd, wireFeedScrollToEnd, feedScrolledUp, SCROLL_TO_END_ICON } from '../../src/Termilly.Desktop/wwwroot/js/scrolltoend.js';

/** The margin under what the button is in: less than none where a feed goes on under the prompt box. */
let marginBottom = '0px';
/** @type {any} */ (globalThis).getComputedStyle = () => ({ marginBottom });

const BOX = { left: 0, top: 0, right: 800, bottom: 600 };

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
    scrollUp() { this.buffer.active.viewportY = 0; handlers.scroll.forEach(fn => fn()); },
    focus() { this.focused = true; },
  };
  wireScrollToEnd(term);
  return { term, button: term.element.children[0] };
}

const SHOWN = 'shown';

test('the button shows while scrolled up and the pointer is in the terminal\'s bottom third, and hides when it leaves', () => {
  const { term, button } = fakeTerminal();
  assert.equal(button.attrs['aria-label'], 'Scroll to end');
  term.element.listeners.mousemove({ clientX: 100, clientY: 100 });
  assert.equal(button.classList.contains(SHOWN), false, 'in the top two thirds it stays out of the way');
  term.element.listeners.mousemove({ clientX: 100, clientY: 399 });
  assert.equal(button.classList.contains(SHOWN), false, 'just above the bottom third');
  term.element.listeners.mousemove({ clientX: 100, clientY: 400 });
  assert.equal(button.classList.contains(SHOWN), true, 'the bottom third starts at two thirds of the height');
  term.element.listeners.mousemove({ clientX: 790, clientY: 590 });
  assert.equal(button.classList.contains(SHOWN), true);
  term.element.listeners.mousemove({ clientX: 790, clientY: 200 });
  assert.equal(button.classList.contains(SHOWN), false, 'moving back up hides it');
  term.element.listeners.mousemove({ clientX: 790, clientY: 590 });
  term.element.listeners.mouseleave();
  assert.equal(button.classList.contains(SHOWN), false);
});

test('what goes on under the prompt box is no part of the bottom third', t => {
  const { term, button } = fakeTerminal();
  marginBottom = '-150px';
  t.after(() => { marginBottom = '0px'; });
  term.element.listeners.mousemove({ clientX: 100, clientY: 299 });
  assert.equal(button.classList.contains(SHOWN), false);
  term.element.listeners.mousemove({ clientX: 100, clientY: 300 });
  assert.equal(button.classList.contains(SHOWN), true);
});

test('the bottom third is measured from where the terminal is on the page', () => {
  const { term, button } = fakeTerminal();
  term.element.getBoundingClientRect = () => ({ left: 0, top: 300, right: 800, bottom: 600 });
  term.element.listeners.mousemove({ clientX: 100, clientY: 450 });
  assert.equal(button.classList.contains(SHOWN), false);
  term.element.listeners.mousemove({ clientX: 100, clientY: 500 });
  assert.equal(button.classList.contains(SHOWN), true);
});

test('scrolling up with the pointer already in the bottom third shows it, and not with it higher up', () => {
  const { term, button } = fakeTerminal();
  term.scrollToBottom();
  term.element.listeners.mousemove({ clientX: 100, clientY: 500 });
  assert.equal(button.classList.contains(SHOWN), false);
  term.scrollUp();
  assert.equal(button.classList.contains(SHOWN), true);
  term.scrollToBottom();
  term.element.listeners.mousemove({ clientX: 100, clientY: 100 });
  term.scrollUp();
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

test('the Chat view\'s feed is scrolled up when its end is out of sight', () => {
  assert.equal(feedScrolledUp({ scrollTop: 0, scrollHeight: 1000, clientHeight: 200 }), true);
  assert.equal(feedScrolledUp({ scrollTop: 800, scrollHeight: 1000, clientHeight: 200 }), false);
  assert.equal(feedScrolledUp({ scrollTop: 799, scrollHeight: 1000, clientHeight: 200 }), false, 'a pixel short is the end');
});

test('the Chat view has the button too: in its feed\'s bottom third while scrolled up, and a click takes the feed to its end', () => {
  const doc = { createElement: () => fakeElement(doc) };
  const wrap = fakeElement(doc);
  const feed = { ...fakeElement(doc), scrollTop: 0, scrollHeight: 1000, clientHeight: 200 };
  wireFeedScrollToEnd(feed, wrap);
  const button = wrap.children[0];
  wrap.listeners.mousemove({ clientX: 100, clientY: 100 });
  assert.equal(button.classList.contains(SHOWN), false, 'not in the top two thirds');
  wrap.listeners.mousemove({ clientX: 100, clientY: 500 });
  assert.equal(button.classList.contains(SHOWN), true);
  button.listeners.click();
  assert.equal(feed.scrollTop, 800);
  feed.listeners.scroll();
  assert.equal(button.classList.contains(SHOWN), false);
  wrap.listeners.mouseleave();
  feed.scrollTop = 0;
  feed.listeners.scroll();
  assert.equal(button.classList.contains(SHOWN), false, 'not with the pointer away');
});

test('the button sits at the bottom middle, in both views, clear of the chat\'s right edge', () => {
  const css = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/panes.css', import.meta.url), 'utf8');
  assert.match(css, /:is\(\.xterm, \.cv-feed-wrap\) > \.scroll-to-end \{ position: absolute; left: 50%; bottom: 12px; transform: translateX\(-50%\);/);
});
