// Tests for a program's reported progress (src/Termilly.Desktop/wwwroot/js/progressreport.js): what it says is kept as
// a state and percent, and the same report again counts as no change (Claude Code repeats it while it works).
// Run with: node --test tests/js/progressreport.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { progressOf, sameProgress } = await import('../../src/Termilly.Desktop/wwwroot/js/progressreport.js');

test('state 0 clears the progress; a percent over 100 is kept as 100', () => {
  assert.equal(progressOf(0, 50), null);
  assert.deepEqual(progressOf(1, 250), { state: 1, percent: 100 });
  assert.deepEqual(progressOf(3, 0), { state: 3, percent: 0 });
});

test('the same state and percent again is no change; another state, percent, or a clear is one', () => {
  assert.equal(sameProgress(null, null), true);
  assert.equal(sameProgress(progressOf(3, 0), progressOf(3, 0)), true);
  assert.equal(sameProgress(progressOf(1, 40), progressOf(1, 41)), false);
  assert.equal(sameProgress(progressOf(1, 40), progressOf(2, 40)), false);
  assert.equal(sameProgress(progressOf(3, 0), null), false);
  assert.equal(sameProgress(undefined, progressOf(3, 0)), false);
});
