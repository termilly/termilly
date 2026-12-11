// Tests for the open-lock icon (ICONS.unlock in src/Termilly.Desktop/wwwroot/js/ui.js): the lock with its shackle open,
// the mark of Allow everything. Run with: node --test tests/js/unlockicon.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { ICONS } = await import('../../src/Termilly.Desktop/wwwroot/js/ui.js');

const body = (/** @type {string} */ svg) => svg.match(/<rect [^>]*\/>/)?.[0];
const shackle = (/** @type {string} */ svg) => svg.match(/<path d="([^"]+)"/)?.[1] ?? '';
/** Every number in a path, so its points can be checked against the pixel grid. */
const numbers = (/** @type {string} */ d) => [...d.matchAll(/-?\d*\.?\d+/g)].map(m => Number(m[0]));

test('the open lock is the lock with the same body on the 16 grid', () => {
  assert.ok(ICONS.unlock, 'ICONS.unlock exists');
  assert.match(ICONS.unlock, /viewBox="0 0 16 16"/);
  assert.equal(body(ICONS.unlock), body(ICONS.lock));
  assert.notEqual(ICONS.unlock, ICONS.lock);
});

test('its shackle is open: the left leg goes into the body, the right end stops above it', () => {
  const d = shackle(ICONS.unlock);
  assert.match(d, /^M5\.5 7\.5V5a2\.5 2\.5 0 0 1 /, 'starts as the lock\'s shackle does');
  assert.doesNotMatch(d, /v2\.5$/, 'no right leg down into the body');
});

test('its strokes sit on half pixels, so 1px lines stay crisp', () => {
  // A 1px stroke is crisp when its centre line lies on a half pixel; arc radii and relative
  // lengths are whole or half too, so the ends land on the grid.
  for (const n of numbers(shackle(ICONS.unlock))) assert.equal((n * 2) % 1, 0, `${n} is on the half-pixel grid`);
});
