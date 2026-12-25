// Tests for the sidebar's scrollbar drawn over its rows, as the terminal's is (js/overlayscroll.js): it takes no room,
// so a Full row highlight reaches the line however long the list is.
// Run with: node --test tests/js/overlayscroll.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { thumbFor, scrollTopAfterDrag, MIN_THUMB_PX } = await import('../../src/Termilly.Desktop/wwwroot/js/overlayscroll.js');

test('nothing to scroll: no thumb', () => {
  assert.equal(thumbFor({ scrollTop: 0, scrollHeight: 300, clientHeight: 300 }).shown, false);
});

test('the thumb is as tall as the part in sight, and sits where it is', () => {
  assert.deepEqual(thumbFor({ scrollTop: 0, scrollHeight: 400, clientHeight: 200 }), { shown: true, top: 0, height: 100 });
  assert.deepEqual(thumbFor({ scrollTop: 200, scrollHeight: 400, clientHeight: 200 }), { shown: true, top: 100, height: 100 });
});

test('a very long list keeps a thumb big enough to grab, still ending at the bottom', () => {
  const end = thumbFor({ scrollTop: 9800, scrollHeight: 10000, clientHeight: 200 });
  assert.equal(end.height, MIN_THUMB_PX);
  assert.equal(end.top + end.height, 200);
});

test('dragging the thumb scrolls the list in step', () => {
  const metrics = { scrollTop: 0, scrollHeight: 400, clientHeight: 200 };
  assert.equal(scrollTopAfterDrag(0, 50, metrics), 100);
  assert.equal(scrollTopAfterDrag(0, 500, metrics), 200, 'not past the end');
  assert.equal(scrollTopAfterDrag(100, -500, metrics), 0, 'not past the top');
});

test('rows that stay put at the top: the thumb starts under them, still ends at the bottom, and drags in step', () => {
  const metrics = { scrollHeight: 460, clientHeight: 260 };
  assert.deepEqual(thumbFor({ ...metrics, scrollTop: 0 }, 60), { shown: true, top: 60, height: 100 });
  assert.deepEqual(thumbFor({ ...metrics, scrollTop: 200 }, 60), { shown: true, top: 160, height: 100 });
  assert.equal(scrollTopAfterDrag(0, 50, { ...metrics, scrollTop: 0 }, 60), 100);
});

test('no room for a thumb under the rows that stay put: no thumb', () => {
  assert.equal(thumbFor({ scrollTop: 0, scrollHeight: 460, clientHeight: 75 }, 60).shown, false);
});

test('the sidebar list hides its own scrollbar and shows the drawn thumb under the mouse and while it scrolls', () => {
  const css = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/scrollbars.css', import.meta.url), 'utf8');
  assert.match(css, /\.overlay-scroll::-webkit-scrollbar \{ display: none; \}/);
  assert.match(css, /\.overlay-scroll:is\(:hover, \.scrolling\) \+ \.overlay-thumb/);
});
