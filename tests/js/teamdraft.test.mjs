// Tests for whether the team shown in Settings › Teams has changes that aren't saved, around a save's answer
// (src/Termilly.Desktop/wwwroot/js/teamdraft.js).
// Run with: node --test tests/js/teamdraft.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { teamDraft } = await import('../../src/Termilly.Desktop/wwwroot/js/teamdraft.js');
const { noteTeamChange, TEAM_CHANGE } = await import('../../src/Termilly.Desktop/wwwroot/js/teamnotes.js');

const QUIET = { done: () => {}, failed: () => {} };

/**
 * The team shown, as Settings keeps it: when the host's teams come, a draft with no changes is dropped
 * (js/settings/teams.js), so the team is read again as saved.
 */
function settingsWith(draft) {
  const page = { shown: true };
  page.teamsCame = () => { if (!draft.hasChanges()) page.shown = false; };
  return page;
}

/** A save sent to the host, answered later: written, or failed with why. */
function hostAnswer() {
  let pass, fail;
  const written = new Promise((resolve, reject) => { pass = resolve; fail = reject; });
  return { written, pass: () => pass(null), fail: why => fail(new Error(why)) };
}

test('a save the host fails to write keeps the draft, though the teams come back before the answer', async () => {
  const draft = teamDraft();
  draft.reset(true); // a new team
  const settings = settingsWith(draft);
  const host = hostAnswer();
  const answered = draft.saving();
  const noted = noteTeamChange(host.written, TEAM_CHANGE.added, 'Docs', QUIET).then(answered);

  settings.teamsCame(); // teams:state comes before team:done
  host.fail('Access to the path is denied.');

  assert.equal(await noted, false);
  settings.teamsCame();
  assert.equal(draft.hasChanges(), true);
  assert.equal(settings.shown, true);
});

test('a failed save of a team with no edits keeps it shown too', async () => {
  const draft = teamDraft();
  draft.reset(false); // an existing team, saved as it was
  const settings = settingsWith(draft);
  const host = hostAnswer();
  const answered = draft.saving();
  const noted = noteTeamChange(host.written, TEAM_CHANGE.saved, 'Docs', QUIET).then(answered);

  settings.teamsCame();
  host.fail('The disk is full.');

  assert.equal(await noted, false);
  assert.equal(settings.shown, true);
});

test('a save the host wrote leaves nothing to save', async () => {
  const draft = teamDraft();
  draft.reset(true);
  const host = hostAnswer();
  const answered = draft.saving();
  assert.equal(draft.hasChanges(), true); // till the answer
  const noted = noteTeamChange(host.written, TEAM_CHANGE.added, 'Docs', QUIET).then(answered);

  host.pass();

  assert.equal(await noted, true);
  assert.equal(draft.hasChanges(), false);
});

test('edits made while a save waits stay, even once it is written', async () => {
  const draft = teamDraft();
  draft.reset(false);
  const host = hostAnswer();
  const answered = draft.saving();
  const noted = noteTeamChange(host.written, TEAM_CHANGE.saved, 'Docs', QUIET).then(answered);

  draft.edited();
  host.pass();

  assert.equal(await noted, false);
  assert.equal(draft.hasChanges(), true);
});

test('an edit taken back by hand leaves nothing to save, but not while a save waits', () => {
  let differs = true;
  const draft = teamDraft(() => differs);
  draft.reset(false);
  draft.edited();
  assert.equal(draft.hasChanges(), true);
  differs = false;
  draft.edited();
  assert.equal(draft.hasChanges(), false);

  const answered = draft.saving();
  draft.edited();
  assert.equal(draft.hasChanges(), true);
  answered(false);
  assert.equal(draft.hasChanges(), true);
  draft.edited();
  assert.equal(draft.hasChanges(), false);
});

test('a new team opened while a save waits keeps its own changes', async () => {
  const draft = teamDraft();
  draft.reset(false);
  const host = hostAnswer();
  const answered = draft.saving();
  const noted = noteTeamChange(host.written, TEAM_CHANGE.saved, 'Docs', QUIET).then(answered);

  draft.reset(true);
  host.pass();

  assert.equal(await noted, false);
  assert.equal(draft.hasChanges(), true);
});
