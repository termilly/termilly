// Tests for where the title bar's button groups are kept and how they share an edge
// (src/Termilly.Desktop/wwwroot/js/barplace.js). Run with: node --test tests/js/barplace.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeOf, seeded, formerPlace, sameSpot, inOrder, passing, sequenceOf, besideIn, lastIn, pastAt, isApart } from '../../src/Termilly.Desktop/wwwroot/js/barplace.js';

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

test('a button with no place of its own starts where the rest are, spelled out', () => {
  const rest = { side: 'left', at: 0.4 };
  assert.deepEqual(seeded({}, rest), { side: 'left', beside: 'right', at: 0.4 });
  assert.deepEqual(seeded(undefined, rest), { side: 'left', beside: 'right', at: 0.4 });
  const own = { side: 'bottom', at: 0.1 };
  assert.equal(seeded(own, rest), own);
});


test('a group with no place yet takes the first valid place its buttons had when they moved alone', () => {
  const places = { newTerminal: { side: 'nowhere' }, splitRight: { side: 'left', at: 0.2 }, splitDown: { side: 'bottom' } };
  assert.deepEqual(formerPlace(places, ['newTerminal', 'splitRight', 'splitDown']), { side: 'left', at: 0.2 });
  assert.deepEqual(formerPlace({ ...places, newTerminal: { side: 'right' } }, ['newTerminal', 'splitRight', 'splitDown']), { side: 'right' });
  assert.equal(formerPlace({}, ['newTerminal']), undefined);
  assert.equal(formerPlace(undefined, ['newTerminal']), undefined);
  const former = formerPlace(places, ['newTerminal', 'splitRight', 'splitDown']);
  assert.deepEqual(seeded({}, former ?? { side: 'top' }), { side: 'left', beside: 'right', at: 0.2 });
  const own = { side: 'bottom', at: 0.1 };
  assert.equal(seeded(own, former), own);
});
test('on a fresh profile the seeded place stays its own after the rest move and the app restarts', () => {
  // First start: nothing saved for either.
  const button = seeded({}, {});
  assert.deepEqual(button, { side: 'top', beside: 'right', at: 1 });
  // The rest are docked on the left, then the app starts again with what was saved.
  const rest = { side: 'left', beside: undefined, at: 0 };
  assert.deepEqual(seeded(button, rest), { side: 'top', beside: 'right', at: 1 });
});

test('groups slid by the same length touch, also a pixel of rounding off, and one slid further is apart', () => {
  assert.equal(isApart(0, 0), false);
  assert.equal(isApart(-120, -120), false);
  assert.equal(isApart(41, 40), false);
  assert.equal(isApart(300, 0), true);
  assert.equal(isApart(0, -300), true);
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

test('the saved order of the groups keeps what it knows and adds what it lacks', () => {
  const names = ['a', 'b', 'c'];
  assert.deepEqual(sequenceOf(undefined, names), ['a', 'b', 'c']);
  assert.deepEqual(sequenceOf(['c', 'a'], names), ['c', 'a', 'b']);
  assert.deepEqual(sequenceOf(['x', 'b', 'b', 7], names), ['b', 'a', 'c']);
});

test('a group put beside another goes right after or right before it', () => {
  assert.deepEqual(besideIn(['a', 'b', 'c', 'd'], 'a', 'b', true), ['b', 'a', 'c', 'd']);
  assert.deepEqual(besideIn(['a', 'b', 'c', 'd'], 'd', 'b', false), ['a', 'd', 'b', 'c']);
  assert.deepEqual(besideIn(['a', 'b'], 'a', 'b', false), ['a', 'b']);
});

test('a group arriving goes last', () => {
  assert.deepEqual(lastIn(['a', 'b', 'c'], 'a'), ['b', 'c', 'a']);
});

test('a group wanted past the end of the room passes one kept at the end', () => {
  // Both at 1 (the top right on a fresh profile): the pointer wants it beyond, by more than the other's length.
  assert.equal(passing(1.25, 1, 0.125, true), 1.125);
  assert.equal(passing(-0.25, 0, 0.125, false), -0.125);
  assert.equal(passing(1.0625, 1, 0.125, true), 1);
});

test('a group that passed another is kept on its far side, or level with it when nothing tells them apart', () => {
  // No room: it's still where it was saved (0.5), short of the one it passed (1).
  assert.equal(pastAt(0.5, 1, true), 1);
  assert.equal(pastAt(0.75, 0.25, false), 0.25);
  assert.equal(pastAt(0.75, 0.5, true), 0.75);
  assert.equal(pastAt(0.25, 0.5, false), 0.25);
});
