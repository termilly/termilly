// Tests for the note shown when a team is added, saved or deleted (src/Termilly.Desktop/wwwroot/js/teamnotes.js).
// Run with: node --test tests/js/teamnotes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { teamChangeText, TEAM_CHANGE } = await import('../../src/Termilly.Desktop/wwwroot/js/teamnotes.js');

test('a new team saved for the first time reads as added', () => {
  assert.equal(teamChangeText(TEAM_CHANGE.added, 'Reviewers'), 'Team Reviewers added');
});

test('changes to a team read as saved', () => {
  assert.equal(teamChangeText(TEAM_CHANGE.saved, 'Full team'), 'Team Full team saved');
});

test('a deleted team reads as deleted', () => {
  assert.equal(teamChangeText(TEAM_CHANGE.deleted, 'Simple team'), 'Team Simple team deleted');
});

test('a team with no name still gets a note, without the gap', () => {
  assert.equal(teamChangeText(TEAM_CHANGE.saved, '   '), 'Team saved');
});

test('the name is shown trimmed', () => {
  assert.equal(teamChangeText(TEAM_CHANGE.added, '  Docs  '), 'Team Docs added');
});
