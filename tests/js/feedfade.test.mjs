// @ts-check
// Tests for the fade at the top of a chat's feed (js/feedfade.js): only while there are lines above.
// Run with: node --test tests/js/feedfade.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wireFeedFade } from '../../src/Termilly.Desktop/wwwroot/js/feedfade.js';

test('the top fades while the feed is scrolled down, and is clear again at its start', () => {
  /** @type {() => void} */
  let scrolled = () => {};
  let changes = 0;
  const classes = new Set();
  const feed = { scrollTop: 0, addEventListener: (/** @type {string} */ name, /** @type {() => void} */ f) => { if (name === 'scroll') scrolled = f; } };
  const wrap = { classList: { toggle: (/** @type {string} */ name, /** @type {boolean} */ on) => { changes++; if (on) classes.add(name); else classes.delete(name); } } };
  wireFeedFade(/** @type {any} */ (feed), /** @type {any} */ (wrap));
  assert.ok(!classes.has('lines-above'));
  feed.scrollTop = 40;
  scrolled();
  assert.ok(classes.has('lines-above'));
  feed.scrollTop = 90;
  scrolled();
  assert.equal(changes, 1, 'scrolling on changes nothing on the page');
  feed.scrollTop = 0;
  scrolled();
  assert.ok(!classes.has('lines-above'));
});
