// Tests for moving a list's picked row with Up and Down (src/Termilly.Desktop/wwwroot/js/listcursor.js).
// Run with: node --test tests/js/listcursor.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cursorAfterKey, markRow } from '../../src/Termilly.Desktop/wwwroot/js/listcursor.js';

const MARK = 'sel';

/** A drawn row: its data-i, its classes, and how often it was scrolled into view. */
function row(i, picked = false) {
  const classes = new Set(picked ? [MARK] : []);
  return {
    dataset: { i: String(i) },
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: c => classes.has(c) },
    scrolled: 0,
    scrollIntoView() { this.scrolled++; },
  };
}

test('Down and Up move one row and stop at the list\'s ends', () => {
  assert.equal(cursorAfterKey(0, 3, 'ArrowDown'), 1);
  assert.equal(cursorAfterKey(2, 3, 'ArrowDown'), 2);
  assert.equal(cursorAfterKey(1, 3, 'ArrowUp'), 0);
  assert.equal(cursorAfterKey(0, 3, 'ArrowUp'), 0);
});

test('An empty list keeps the first row', () => {
  assert.equal(cursorAfterKey(0, 0, 'ArrowDown'), 0);
});

test('Other keys leave the picked row to the caller', () => {
  assert.equal(cursorAfterKey(1, 3, 'Enter'), null);
  assert.equal(cursorAfterKey(1, 3, 'ArrowLeft'), null);
});

test('The mark moves to the row on the same rows, nothing drawn again', () => {
  const rows = [row(0, true), row(1), row(2)];
  const before = [...rows];
  markRow(rows, 1, MARK);
  assert.deepEqual(rows.map(r => r.classList.contains(MARK)), [false, true, false]);
  assert.ok(rows.every((r, i) => r === before[i]));
});

test('Only the picked row is scrolled into view', () => {
  const rows = [row(0, true), row(1), row(2)];
  markRow(rows, 2, MARK);
  assert.deepEqual(rows.map(r => r.scrolled), [0, 0, 1]);
});
