// Tests for snippetmatch.js (src/Termilly.Desktop/wwwroot/js/snippetmatch.js): when `snippet:` has started, and which
// snippets match the name typed after it. Run with: node --test tests/js/snippetmatch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startsPrefix, hasPrefix, matchSnippets, stepPick, isManagePick, pickAfterBackspace } from '../../src/Termilly.Desktop/wwwroot/js/snippetmatch.js';

test('the start of snippet: can still become it, anything else can\'t', () => {
  for (const typed of ['s', 'sn', 'snip', 'snippet', 'snippet:', 'SNIP']) assert.ok(startsPrefix(typed), typed);
  for (const typed of ['', 'ss', 'sl', 'set', 'snippets', 'x']) assert.ok(!startsPrefix(typed), typed);
});

test('the whole prefix, with or without a name after it', () => {
  assert.ok(hasPrefix('snippet:'));
  assert.ok(hasPrefix('Snippet:deploy'));
  assert.ok(!hasPrefix('snippet'));
  assert.ok(!hasPrefix('ssh'));
});

const snippets = [{ name: 'deploy-staging' }, { name: 'grep-logs' }, { name: 'deploy' }, { name: 'redeploy' }];

test('an exact name first, then names that start with it, then names that contain it', () => {
  assert.deepEqual(matchSnippets(snippets, 'deploy').map(s => s.name), ['deploy', 'deploy-staging', 'redeploy']);
  assert.deepEqual(matchSnippets(snippets, 'DEP').map(s => s.name), ['deploy-staging', 'deploy', 'redeploy']);
});

test('nothing typed yet lists every snippet, in order; no match lists none', () => {
  assert.deepEqual(matchSnippets(snippets, ''), snippets);
  assert.deepEqual(matchSnippets(snippets, 'zz'), []);
});

test('Up and Down go round the matches and Manage snippets after them', () => {
  // Two matches, then Manage snippets: three rows.
  assert.equal(stepPick(0, 2, true), 1);
  assert.equal(stepPick(1, 2, true), 2, 'Down from the last match reaches Manage snippets');
  assert.equal(stepPick(2, 2, true), 0, 'and wraps to the first match');
  assert.equal(stepPick(0, 2, false), 2, 'Up from the first match reaches Manage snippets');
  assert.equal(stepPick(0, 0, true), 0, 'with no match, Manage snippets is the only row');
  assert.ok(isManagePick(2, 2));
  assert.ok(!isManagePick(1, 2));
  assert.ok(isManagePick(0, 0));
});

test('Backspace keeps Manage snippets only when it was picked over matches', () => {
  // Down to Manage snippets after two matches; backspace shows five: it stays on Manage snippets.
  assert.equal(pickAfterBackspace(2, 2, 5), 5);
  // On the second match, it stays there.
  assert.equal(pickAfterBackspace(1, 2, 5), 1);
  // No match, so Manage snippets was only the one row there: a match coming back is picked.
  assert.equal(pickAfterBackspace(0, 0, 3), 0);
});
