// Tests for sessioncost.js: what a terminal's cost reports add to the day's totals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costIncrease } from '../../src/Termilly.Desktop/wwwroot/js/sessioncost.js';

test('a session’s growing total adds only what it grew by', () => {
  const seen = {};
  assert.equal(costIncrease(seen, 'a', 1.5), 1.5);
  assert.equal(costIncrease(seen, 'a', 2), 0.5);
  assert.equal(costIncrease(seen, 'a', 2), 0);
});

test('two sessions reporting in turn in one terminal (tmux windows) aren’t counted again at each switch', () => {
  const seen = {};
  const added = [costIncrease(seen, 'a', 5), costIncrease(seen, 'b', 3), costIncrease(seen, 'a', 5.1), costIncrease(seen, 'b', 3)];
  assert.equal(added.reduce((sum, d) => sum + d, 0).toFixed(2), '8.10');
});

test('a total that went down adds nothing', () => {
  const seen = { a: 4 };
  assert.equal(costIncrease(seen, 'a', 1), 0);
});
