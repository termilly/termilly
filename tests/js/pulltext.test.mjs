// Tests for the words of the Git window's pull requests (src/Termilly.Desktop/wwwroot/js/pulltext.js).
// Run with: node --test tests/js/pulltext.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overallCheck, checksSummary, pullChecksText, issueName, checkedOutAt } from '../../src/Termilly.Desktop/wwwroot/js/pulltext.js';

test('checks told as one: a failed one counts most, then a running one', () => {
  assert.equal(overallCheck(['passing', 'running', 'failing']), 'failing');
  assert.equal(overallCheck(['passing', 'running', 'other']), 'running');
  assert.equal(overallCheck(['other', 'passing']), 'passing');
  assert.equal(overallCheck(['other']), 'other');
  assert.equal(checksSummary(['failing', 'passing']), '1 of 2 checks failed');
  assert.equal(checksSummary(['running', 'passing']), '1 check running');
  assert.equal(checksSummary(['passing', 'passing']), 'All 2 checks passed');
});

test('before a merge, skipped checks don\'t count as passed, and a cut list says only what GitHub said of all', () => {
  const pull = (/** @type {string[]} */ states, count = states.length, checkState = 'passing') => ({ checks: states.map(state => ({ state })), checkCount: count, checkState });
  assert.equal(pullChecksText(pull([])), '');
  assert.equal(pullChecksText(pull(['passing', 'passing'])), 'All 2 checks passed');
  assert.equal(pullChecksText(pull(['passing', 'other'])), '1 of 2 checks passed');
  assert.equal(pullChecksText(pull(['passing', 'failing'])), '1 of 2 checks failed');
  assert.equal(pullChecksText(pull(['passing'], 101, 'failing')), 'A check failed');
});

test('an issue of another repository is named with it', () => {
  assert.equal(issueName({ number: 4, repo: 'Acme/Demo' }, 'acme/demo'), '#4');
  assert.equal(issueName({ number: 4, repo: 'other/repo' }, 'acme/demo'), 'other/repo#4');
});

test('a pull request is checked out already only at its newest commit', () => {
  const at = (/** @type {object} */ w) => ({ path: 'p', branch: null, head: 'old', prunable: false, ...w });
  const fork = { number: 7, branch: 'main', fork: true, headCommit: 'new' };
  assert.equal(checkedOutAt([at({ branch: 'main' })], fork), null, 'a fork\'s main isn\'t ours');
  assert.equal(checkedOutAt([at({ branch: 'pr-7' })], fork), null, 'an older version of it');
  assert.equal(checkedOutAt([at({ branch: 'pr-7-2', head: 'new' })], fork)?.branch, 'pr-7-2');
  assert.equal(checkedOutAt([at({ branch: 'pr-71', head: 'other' })], fork), null);
  assert.equal(checkedOutAt([at({ branch: 'fix' })], { ...fork, branch: 'fix', fork: false }), null, 'its own branch, behind it');
  assert.equal(checkedOutAt([at({ branch: 'fix', head: 'new' })], { ...fork, branch: 'fix', fork: false })?.branch, 'fix');
  assert.equal(checkedOutAt([at({ branch: 'fix', head: 'new', prunable: true })], { ...fork, branch: 'fix', fork: false }), null);
});
