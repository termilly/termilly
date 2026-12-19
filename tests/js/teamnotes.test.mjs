// Tests for the note shown when a team is added, saved or deleted (src/Termilly.Desktop/wwwroot/js/teamnotes.js).
// Run with: node --test tests/js/teamnotes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { teamChangeText, teamFailedText, noteTeamChange, TEAM_CHANGE } = await import('../../src/Termilly.Desktop/wwwroot/js/teamnotes.js');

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

/** What a note was shown as: done or failed, and its text. */
const recorder = () => {
  const shown = [];
  return { shown, show: { done: text => shown.push(['done', text]), failed: text => shown.push(['failed', text]) } };
};

test('the note waits for the host: nothing shows till the write is answered', async () => {
  const { shown, show } = recorder();
  let answer;
  const noted = noteTeamChange(new Promise(resolve => { answer = resolve; }), TEAM_CHANGE.saved, 'Docs', show);
  await Promise.resolve();
  assert.deepEqual(shown, []);
  answer(null);
  assert.equal(await noted, true);
  assert.deepEqual(shown, [['done', 'Team Docs saved']]);
});

test('a save the host failed to write says so, and why, never that it was saved', async () => {
  const { shown, show } = recorder();
  const written = await noteTeamChange(Promise.reject(new Error('Access to the path is denied.')), TEAM_CHANGE.added, 'Docs', show);
  assert.equal(written, false);
  assert.deepEqual(shown, [['failed', "Couldn't add Team Docs: Access to the path is denied."]]);
});

test('a delete the host failed to write says so', async () => {
  const { shown, show } = recorder();
  await noteTeamChange(Promise.reject(new Error('The disk is full.')), TEAM_CHANGE.deleted, 'Quick fix', show);
  assert.deepEqual(shown, [['failed', "Couldn't delete Team Quick fix: The disk is full."]]);
});

test('a delete that was written is confirmed', async () => {
  const { shown, show } = recorder();
  assert.equal(await noteTeamChange(Promise.resolve(null), TEAM_CHANGE.deleted, 'Quick fix', show), true);
  assert.deepEqual(shown, [['done', 'Team Quick fix deleted']]);
});

test('a failed change of a team with no name still reads', () => {
  assert.equal(teamFailedText(TEAM_CHANGE.saved, ' ', 'No team to save.'), "Couldn't save Team: No team to save.");
});
