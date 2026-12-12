// @ts-check
// Tests for a repository's set-up command (src/Termilly.Desktop/wwwroot/js/worktreesetuprules.js): where it is kept,
// and what its card says and offers as it runs, fails or is stopped.
// Run with: node --test tests/js/worktreesetuprules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { SETUP, ACTION, repoKey, commandFor, withCommand, ended, actionsOf, stateText } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreesetuprules.js');

test('a repository is one key however its folder is written', () => {
  assert.equal(repoKey('D:\\Development\\Termilly\\'), 'd:/development/termilly');
  assert.equal(repoKey('d:/development/termilly'), 'd:/development/termilly');
  assert.equal(repoKey('/home/a/Repo/'), '/home/a/Repo', 'case counts where the system says so');
});

test('the command is kept by repository, trimmed; a blank one is none', () => {
  const commands = withCommand({}, 'D:\\Dev\\repo', '  npm ci  ');
  assert.deepEqual(commands, { 'd:/dev/repo': 'npm ci' });
  assert.equal(commandFor(commands, 'd:/dev/repo/'), 'npm ci');
  assert.equal(commandFor(commands, 'd:/dev/other'), '');
  assert.equal(commandFor(undefined, 'd:/dev/repo'), '');
  assert.deepEqual(withCommand(commands, 'D:/Dev/repo', '   '), {}, 'cleared, the repository has none');
  assert.deepEqual(commands, { 'd:/dev/repo': 'npm ci' }, 'the map given is not changed');
  // A key written another way (a settings file edited by hand) is the same repository's.
  assert.equal(commandFor({ 'D:\\Dev\\Repo\\': 'make' }, 'd:/dev/repo'), 'make');
  assert.deepEqual(withCommand({ 'D:\\Dev\\Repo\\': 'make' }, 'd:/dev/repo', 'npm ci'), { 'd:/dev/repo': 'npm ci' });
});

test('how a command ended: done at zero, failed otherwise, stopped when it was ended', () => {
  assert.equal(ended({ ok: true, exitCode: 0, stopped: false }), SETUP.done);
  assert.equal(ended({ ok: true, exitCode: 1, stopped: false }), SETUP.failed);
  assert.equal(ended({ ok: true, exitCode: -1, stopped: true }), SETUP.stopped);
  assert.equal(ended({ ok: false, message: 'cmd isn\'t installed' }), SETUP.failed, 'a command that couldn\'t start failed');
});

test('a running set-up can be skipped or stopped; one that failed or was stopped leaves the call to the user', () => {
  assert.deepEqual(actionsOf(SETUP.running), [ACTION.skip, ACTION.stop]);
  assert.deepEqual(actionsOf(SETUP.failed), [ACTION.start, ACTION.again, ACTION.remove]);
  assert.deepEqual(actionsOf(SETUP.stopped), [ACTION.start, ACTION.again, ACTION.remove]);
  assert.deepEqual(actionsOf(SETUP.done), []);
});

test('the card says how it stands', () => {
  assert.equal(stateText({ state: SETUP.running, elapsed: '22s' }), '22s');
  assert.equal(stateText({ state: SETUP.failed, exitCode: 1 }), 'exit 1');
  assert.equal(stateText({ state: SETUP.failed }), 'didn’t start');
  assert.equal(stateText({ state: SETUP.stopped }), 'Stopped');
});
