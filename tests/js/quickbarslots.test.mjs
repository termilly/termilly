// Tests for the place a held Quick bar button takes (src/Termilly.Desktop/wwwroot/js/quickbarslots.js).
// Run with: node --test tests/js/quickbarslots.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeFor, within } from '../../src/Termilly.Desktop/wwwroot/js/quickbarslots.js';

const [STEP, LINE] = [32, 30];
/** Places in lines of six, as the sidebar's row wraps. @param {number} count */
const row = count => Array.from({ length: count }, (_, i) => ({ x: 8 + (i % 6) * STEP, y: 6 + Math.floor(i / 6) * LINE }));
const along = (/** @type {number} */ px) => ({ x: 8 + px, y: 6 });

test('a button gives way only once the held one is more than half over it', () => {
  assert.equal(placeFor(row(4), 0, along(7)), 0);
  assert.equal(placeFor(row(4), 0, along(STEP / 2)), 0);
  assert.equal(placeFor(row(4), 0, along(STEP / 2 + 4)), 1);
});

test('a tremble where they swapped doesn\'t swap them back', () => {
  assert.equal(placeFor(row(4), 1, along(STEP / 2 + 2)), 1);
  assert.equal(placeFor(row(4), 1, along(STEP / 2 - 2)), 1);
  assert.equal(placeFor(row(4), 1, along(STEP / 2 - 4)), 0);
});

test('a fast drag passes several at once', () => {
  assert.equal(placeFor(row(6), 0, along(4 * STEP + 2)), 4);
});

test('a wrapped row: down to the next line, and a line\'s end stays on its line', () => {
  const places = row(9);
  assert.equal(placeFor(places, 1, { x: 8 + STEP, y: 6 + LINE / 2 + 4 }), 7);
  assert.equal(placeFor(places, 5, { x: 8 + 5 * STEP + 20, y: 6 }), 5);
  assert.equal(placeFor(places, 0, { x: 8 + 5 * STEP, y: 6 + LINE }), 8, 'over the empty end of a short last line: its last place');
});

test('the rail\'s stack goes by height', () => {
  const places = [0, 30, 60].map(y => ({ x: 11, y }));
  assert.equal(placeFor(places, 0, { x: 11, y: 14 }), 0);
  assert.equal(placeFor(places, 0, { x: 11, y: 20 }), 1);
});

test('a held button is kept within its row', () => {
  assert.deepEqual(within(row(4), { x: -40, y: 90 }), { x: 8, y: 6 });
  assert.deepEqual(within(row(4), { x: 50, y: 6 }), { x: 50, y: 6 });
  assert.deepEqual(within(row(9), { x: 400, y: 20 }), { x: 8 + 5 * STEP, y: 20 });
});
