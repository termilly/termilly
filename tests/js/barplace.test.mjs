// Tests for where the title bar's button groups are kept and how they share an edge
// (src/Termilly.Desktop/wwwroot/js/barplace.js). Run with: node --test tests/js/barplace.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeOf, ownOrFollow, sameSpot, inOrder, passing } from '../../src/Termilly.Desktop/wwwroot/js/barplace.js';

test('a group never moved is at the top, right of the search box, at its end', () => {
  assert.deepEqual(placeOf({}), { side: 'top', beside: 'right', at: 1 });
  assert.deepEqual(placeOf(undefined), { side: 'top', beside: 'right', at: 1 });
});

test('a saved place is kept, and a broken one made the default', () => {
  assert.deepEqual(placeOf({ side: 'left', at: 0.3 }), { side: 'left', beside: 'right', at: 0.3 });
  assert.deepEqual(placeOf({ side: 'top', beside: 'left' }), { side: 'top', beside: 'left', at: 0 });
  assert.deepEqual(placeOf({ side: 'bottom' }), { side: 'bottom', beside: 'right', at: 0.5 });
  assert.deepEqual(placeOf({ side: 'nowhere', at: 7 }), { side: 'top', beside: 'right', at: 1 });
  assert.deepEqual(placeOf({ side: 'right', at: Number.NaN }), { side: 'right', beside: 'right', at: 0 });
});

test('the terminal buttons start where the rest were kept, until moved on their own', () => {
  const rest = { side: 'left', at: 0.4 };
  assert.deepEqual(ownOrFollow({}, rest), rest);
  assert.deepEqual(ownOrFollow(undefined, rest), rest);
  assert.notEqual(ownOrFollow({}, rest), rest, 'a copy, so moving the rest later leaves them');
  const own = { side: 'bottom', at: 0.1 };
  assert.equal(ownOrFollow(own, rest), own);
});

test('on the top edge each side of the search box is its own spot', () => {
  const at = 0;
  assert.ok(sameSpot({ side: 'left', beside: 'left', at }, { side: 'left', beside: 'right', at }));
  assert.ok(!sameSpot({ side: 'top', beside: 'left', at }, { side: 'top', beside: 'right', at }));
  assert.ok(!sameSpot({ side: 'top', beside: 'right', at }, { side: 'bottom', beside: 'right', at }));
});

test('groups sharing a spot sit in order of how far along they are, ties as given', () => {
  assert.deepEqual(inOrder(['a', 'b'], b => (b === 'a' ? 0.8 : 0.2)), ['b', 'a']);
  assert.deepEqual(inOrder(['a', 'b'], () => 1), ['a', 'b']);
  assert.deepEqual(inOrder(['b', 'a'], () => 1), ['b', 'a']);
});

test('a dragged group short of another stays where the pointer puts it', () => {
  assert.equal(passing(0.2, 0.5, 0.1, true), 0.2);
  assert.equal(passing(0.8, 0.5, 0.1, false), 0.8);
});

test('partway over another it is pressed against it, on its own side', () => {
  assert.equal(passing(0.55, 0.5, 0.1, true), 0.5);
  assert.equal(passing(0.45, 0.5, 0.1, false), 0.5);
});

test('past another by its length it goes to its other side', () => {
  assert.equal(passing(0.75, 0.5, 0.125, true), 0.625);
  assert.equal(passing(0.25, 0.5, 0.125, false), 0.375);
});
