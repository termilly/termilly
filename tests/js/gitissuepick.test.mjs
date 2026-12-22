// Tests for selecting issues in the Git window's Issues tab (src/Termilly.Desktop/wwwroot/js/gitissues.js): Ctrl+click,
// Shift+click, and the bar that says how many.
// Run with: node --test tests/js/gitissuepick.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { issues, pickIssue, pickedIssues, clearPickedIssues, startSelectionAt, issueBarHtml, resetIssues } = await import('../../src/Termilly.Desktop/wwwroot/js/gitissues.js');

const row = number => ({ number, title: `Issue ${number}`, url: '', labels: [], comments: 0, state: 'OPEN' });
const show = (...numbers) => { issues.list = numbers.map(row); };
const numbers = () => pickedIssues().map(issue => issue.number);
beforeEach(() => {
  resetIssues();
  show(1, 2, 3, 4);
});

test('Ctrl+click puts an issue in and takes it out', () => {
  pickIssue(row(3), false);
  pickIssue(row(1), false);
  assert.deepEqual(numbers(), [3, 1]);
  pickIssue(row(3), false);
  assert.deepEqual(numbers(), [1]);
});

test('Shift+click takes all from the issue opened last', () => {
  startSelectionAt(2);
  pickIssue(row(4), true);
  assert.deepEqual(numbers(), [2, 3, 4]);
});

test('issues selected on one page stay selected on the next', () => {
  pickIssue(row(1), false);
  show(5, 6);
  pickIssue(row(6), false);
  assert.deepEqual(numbers(), [1, 6]);
});

test('the bar offers what can be done with several, and goes with them', () => {
  pickIssue(row(1), false);
  assert.doesNotMatch(issueBarHtml(), /selected</);
  pickIssue(row(2), false);
  assert.match(issueBarHtml(), /2 selected<[\s\S]*Clear<[\s\S]*Add to To do<[\s\S]*Implement 2</);
  assert.equal(clearPickedIssues(), true);
  assert.equal(clearPickedIssues(), false);
  assert.doesNotMatch(issueBarHtml(), /selected</);
});
