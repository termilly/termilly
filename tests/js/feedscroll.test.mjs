// Tests for the app's one scrollbar (css/scrollbars.css, js/feedscroll.js): the terminal's thumb everywhere, shown
// under the mouse and while a list scrolls, focused or not.
// Run with: node --test tests/js/feedscroll.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { showScrollbarsWhileScrolling, SCROLLING, SHOWN_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/feedscroll.js');

const CSS_DIR = new URL('../../src/Termilly.Desktop/wwwroot/css/', import.meta.url);
const readCss = name => fs.readFileSync(new URL(name, CSS_DIR), 'utf8');

const fakeElement = () => {
  const classes = new Set();
  return { classes, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
};

const fakeDocument = () => {
  const listeners = {};
  return { listeners, addEventListener: (type, fn, options) => { listeners[type] = { fn, options }; } };
};

test('a scroll anywhere shows that list\'s scrollbar, and it goes a while after the last one', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = fakeDocument();
  showScrollbarsWhileScrolling(doc);
  assert.equal(doc.listeners.scroll.options.capture, true, 'scroll events do not bubble: it listens on the way down');
  const list = fakeElement();
  const other = fakeElement();
  doc.listeners.scroll.fn({ target: list });
  assert.ok(list.classes.has(SCROLLING));
  assert.ok(!other.classes.has(SCROLLING), 'only the list that scrolls');
  t.mock.timers.tick(SHOWN_MS - 1);
  doc.listeners.scroll.fn({ target: list });
  doc.listeners.scroll.fn({ target: other });
  t.mock.timers.tick(SHOWN_MS - 1);
  assert.ok(list.classes.has(SCROLLING), 'each scroll keeps it up');
  t.mock.timers.tick(1);
  assert.ok(!list.classes.has(SCROLLING));
  assert.ok(!other.classes.has(SCROLLING));
});

test('the page scrolling itself (no element) is left alone', () => {
  const doc = fakeDocument();
  showScrollbarsWhileScrolling(doc);
  assert.doesNotThrow(() => doc.listeners.scroll.fn({ target: doc }));
});

test('one scrollbar for the whole app: the terminal\'s thumb, shown under the mouse and while it scrolls', () => {
  const css = readCss('scrollbars.css');
  assert.match(css, /:is\(:hover, \.scrolling(?:, \.pointed)?\)::-webkit-scrollbar-thumb \{[^}]*var\(--term-scroll-thumb/);
  assert.match(css, /::-webkit-scrollbar \{[^}]*width: var\(--scroll-width\)/);
  assert.match(readCss('../app.css'), /@import url\("css\/base\.css"\);\s*@import url\("css\/scrollbars\.css"\);/);
});

test('no part of the app draws a scrollbar of its own (hiding one is fine)', () => {
  const own = [];
  for (const name of fs.readdirSync(CSS_DIR)) {
    if (name === 'scrollbars.css' || path.extname(name) !== '.css') continue;
    for (const rule of readCss(name).split('}')) {
      const hides = /display: none|scrollbar-width: none/.test(rule);
      if (/::-webkit-scrollbar|scrollbar-width|scrollbar-color/.test(rule) && !hides) own.push(`${name}: ${rule.trim().split('{')[0]}`);
    }
  }
  assert.deepEqual(own, []);
});
