// Tests for whole lines in the Notepad (src/Termilly.Desktop/wwwroot/js/notepadlines.js): the caret's line mark kept
// inside the box, and the line under a point on the left margin selected whole, wrapped rows and its line break too.
// Run with: node --test tests/js/notepadlines.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { bandInView, lineAtY, linesSpan, spotAt, SPOT } = await import('../../src/Termilly.Desktop/wwwroot/js/notepadlines.js');

test('the caret line mark stays inside the box: cut at its edges, none when scrolled out of sight', () => {
  assert.deepEqual(bandInView(40, 20, 300), { top: 40, height: 20 });
  assert.deepEqual(bandInView(-8, 20, 300), { top: 0, height: 12 });
  assert.deepEqual(bandInView(290, 20, 300), { top: 290, height: 10 });
  assert.equal(bandInView(-60, 20, 300), null); // scrolled above: it showed over the toolbar
  assert.equal(bandInView(320, 20, 300), null);
});

test('the line at a height is the one whose rows take it in, a wrapped line by any of its rows', () => {
  const tops = [0, 20, 80];
  const heights = [20, 60, 20]; // the second line wraps to three rows
  assert.equal(lineAtY(tops, heights, 5), 0);
  assert.equal(lineAtY(tops, heights, 20), 1);
  assert.equal(lineAtY(tops, heights, 75), 1);
  assert.equal(lineAtY(tops, heights, 85), 2);
  assert.equal(lineAtY(tops, heights, 500), 2);
  assert.equal(lineAtY(tops, heights, -10), 0);
});

test('whole lines run up to the next line, the line break with them; the last to the end', () => {
  const text = 'one\ntwo is long\nthree';
  assert.deepEqual(linesSpan(text, 0, 0), { start: 0, end: 4 });
  assert.deepEqual(linesSpan(text, 1, 1), { start: 4, end: 16 });
  assert.deepEqual(linesSpan(text, 2, 2), { start: 16, end: 21 });
  assert.deepEqual(linesSpan(text, 2, 0), { start: 0, end: 21 });
  assert.deepEqual(linesSpan('', 0, 0), { start: 0, end: 0 });
});

test('the pointer over the box: its scroll bars, its left margin (where a click selects lines), or the text', () => {
  const box = { width: 300, height: 200, margin: 14 }; // inside the scroll bars, and the text's left padding
  assert.equal(spotAt(box, 100, 50), SPOT.text);
  assert.equal(spotAt(box, 5, 50), SPOT.margin);
  assert.equal(spotAt(box, 305, 50), SPOT.scrollbar); // the upright bar, past the text's width
  assert.equal(spotAt(box, 100, 204), SPOT.scrollbar); // the bar along the foot (no word wrap)
  assert.equal(spotAt(box, 5, 204), SPOT.scrollbar); // the bar wins over the margin above it
  assert.equal(spotAt({ ...box, margin: 0 }, 0, 50), SPOT.text); // no margin (a Markdown page as it reads)
});
