import test from 'node:test';
import assert from 'node:assert/strict';

const js = new URL('../../src/Termilly.Desktop/wwwroot/js', import.meta.url).href;
const { GUIDE, GUIDE_STATE, DEFAULTS, guideState, guideText, withGuides, typedWithGuides, isAgentCommand, guidesText, worktreeLine, editOf } = await import(`${js}/guiderules.js`);

test('a guide is the repository\'s own, else the user\'s, else ours', () => {
  const kind = GUIDE.worktree;
  assert.equal(guideText({ kind }), DEFAULTS[kind].text);
  assert.equal(guideText({ kind, edit: { text: ' Mine. ', version: 1 } }), 'Mine.');
  assert.equal(guideText({ kind, edit: { text: 'Mine.', version: 1 }, repo: 'Ours here.\n' }), 'Ours here.');
  assert.equal(guideText({ kind, repo: '  ' }), DEFAULTS[kind].text, 'an empty file is no guide');
});

test('a guide says whose it is, and when ours changed under the user\'s', () => {
  assert.equal(guideState({ kind: GUIDE.worker }), GUIDE_STATE.ours);
  assert.equal(guideState({ kind: GUIDE.every }), GUIDE_STATE.unused, 'ours is empty');
  assert.equal(guideState({ kind: GUIDE.worker, edit: { text: 'x', version: DEFAULTS[GUIDE.worker].version } }), GUIDE_STATE.edited);
  assert.equal(guideState({ kind: GUIDE.worker, edit: { text: 'x', version: 0 } }), GUIDE_STATE.changed);
  assert.equal(guideState({ kind: GUIDE.worker, repo: 'y' }), GUIDE_STATE.repo);
});

test('the user\'s text is kept only when it differs from ours, with the version it was made from', () => {
  const kind = GUIDE.worktree;
  assert.equal(editOf(kind, DEFAULTS[kind].text), null);
  assert.equal(editOf(kind, `  ${DEFAULTS[kind].text}\n`), null, 'ours with spaces round it is still ours');
  assert.deepEqual(editOf(kind, 'Mine.'), { text: 'Mine.', version: DEFAULTS[kind].version });
  assert.deepEqual(editOf(GUIDE.every, ''), null, 'empty, as ours is');
  assert.deepEqual(editOf(kind, ''), { text: '', version: DEFAULTS[kind].version }, 'emptied: the user wants none');
});

test('guides go after the prompt, a blank line apart; empty ones are left out', () => {
  assert.equal(withGuides('Fix it.', ['', 'Commit.', ' ']), 'Fix it.\n\nCommit.');
  assert.equal(withGuides('Fix it.', []), 'Fix it.');
});

test('an agent in a worktree is told where it is', () => {
  assert.equal(worktreeLine({ folder: 'D:/r.worktrees/agent-x', branch: 'agent/x', base: 'main' }), 'You work in D:/r.worktrees/agent-x, a worktree on branch agent/x, made from main.');
  assert.equal(worktreeLine({ folder: '/r', branch: 'agent/x', base: null }), 'You work in /r, a worktree on branch agent/x.');
  assert.equal(worktreeLine({ folder: '/r', branch: 'agent/new-1', base: 'main', unnamed: true }), 'You work in /r, a worktree on a branch of its own, which Termilly names after the first prompt, made from main.');
});

test('the guides an agent starts with are one text, their lines kept; none is empty', () => {
  assert.equal(guidesText(['', 'Commit.\nDon\'t push.', 'You work in /r. ']), 'Commit.\nDon\'t push.\n\nYou work in /r.');
  assert.equal(guidesText(['', ' ']), '');
});

test('typed into an agent, guides go on the prompt\'s last line, their own lines joined, so no line break presses Enter', () => {
  assert.equal(typedWithGuides('Fix it.', ['Commit.\nDon\'t push.', '', 'You work in /r.']), 'Fix it. Commit. Don\'t push. You work in /r.');
  assert.equal(typedWithGuides('Fix it.', ['']), 'Fix it.');
});

test('a guide holds no keys for the agent: control characters become spaces, its lines stay lines', () => {
  const kind = GUIDE.worker;
  assert.equal(guideText({ kind, repo: 'One\r\nTwo\rthree\x1b[A\tfour\x03.' }), 'One\nTwo three [A four .');
});

test('an agent\'s own command (/model opus) stays as typed: no guides after it, no worktree for it', () => {
  assert.ok(isAgentCommand('/model opus'));
  assert.ok(isAgentCommand('/model gpt-6.1-sol --reasoning=high'));
  assert.ok(isAgentCommand('/effort high'));
  assert.ok(!isAgentCommand('Fix /src/app.js'));
  assert.ok(!isAgentCommand('/'));
  assert.ok(!isAgentCommand('/ not a command'));
});
