// Tests for the Termilly view's scrollbar showing while it scrolls (js/feedscroll.js), focused or not.
// Run with: node --test tests/js/feedscroll.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { showScrollbarWhileScrolling, SCROLLING, SHOWN_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/feedscroll.js');

const fakeFeed = () => {
  const listeners = {};
  const classes = new Set();
  return { listeners, classes, addEventListener: (type, fn) => { listeners[type] = fn; },
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
};

test('a scroll shows the scrollbar, and it goes a while after the last one', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const feed = fakeFeed();
  showScrollbarWhileScrolling(feed);
  feed.listeners.scroll();
  assert.ok(feed.classes.has(SCROLLING));
  t.mock.timers.tick(SHOWN_MS - 1);
  feed.listeners.scroll();
  t.mock.timers.tick(SHOWN_MS - 1);
  assert.ok(feed.classes.has(SCROLLING), 'each scroll keeps it up');
  t.mock.timers.tick(1);
  assert.ok(!feed.classes.has(SCROLLING));
});

test('the thumb shows while it scrolls, not only under the mouse', () => {
  const css = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/statusbar.css', import.meta.url), 'utf8');
  assert.match(css, /\.cv-feed:is\(:hover, \.scrolling\)::-webkit-scrollbar-thumb \{/);
});
