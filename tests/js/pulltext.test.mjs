// Tests for the words of the Git window's pull requests (src/Termilly.Desktop/wwwroot/js/pulltext.js).
// Run with: node --test tests/js/pulltext.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overallCheck, checksSummary, checkedOutAt } from '../../src/Termilly.Desktop/wwwroot/js/pulltext.js';

test('checks told as one: a failed one counts most, then a running one', () => {
  assert.equal(overallCheck(['passing', 'running', 'failing']), 'failing');
  assert.equal(overallCheck(['passing', 'running', 'other']), 'running');
  assert.equal(overallCheck(['other', 'passing']), 'passing');
  assert.equal(overallCheck(['other']), 'other');
  assert.equal(checksSummary(['failing', 'passing']), '1 of 2 checks failed');
  assert.equal(checksSummary(['running', 'passing']), '1 check running');
  assert.equal(checksSummary(['passing', 'passing']), 'All 2 checks passed');
});

test('a pull request is checked out already only at its newest commit, or on the user\'s own branch', () => {
  const at = (/** @type {object} */ w) => ({ path: 'p', branch: null, head: 'old', prunable: false, ...w });
  const fork = { number: 7, branch: 'main', fork: true, headCommit: 'new' };
  assert.equal(checkedOutAt([at({ branch: 'main' })], fork), null, 'a fork\'s main isn\'t ours');
  assert.equal(checkedOutAt([at({ branch: 'pr-7' })], fork), null, 'an older version of it');
  assert.equal(checkedOutAt([at({ branch: 'pr-7-2', head: 'new' })], fork)?.branch, 'pr-7-2');
  assert.equal(checkedOutAt([at({ branch: 'pr-71', head: 'other' })], fork), null);
  assert.equal(checkedOutAt([at({ branch: 'fix' })], { ...fork, branch: 'fix', fork: false })?.branch, 'fix');
  assert.equal(checkedOutAt([at({ branch: 'fix', prunable: true })], { ...fork, branch: 'fix', fork: false }), null);
});
