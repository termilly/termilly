// Tests for starting Codex again after it updated itself (src/Termilly.Desktop/wwwroot/js/codexupdate.js).
// Run with: node --test tests/js/codexupdate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { restartCommand } = await import('../../src/Termilly.Desktop/wwwroot/js/codexupdate.js');

// As Codex 0.177.3 ends after "Update now" (npm's notices between).
const UPDATED = ['Updating Codex via `npm install -g @openai/codex`...', 'changed 2 packages in 16s', 'npm notice', '',
  '🎉 Update ran successfully! Please restart Codex.', ''];
const ended = fields => restartCommand({ command: 'codex', lines: UPDATED, exitCode: 0, startedAgain: false, ...fields });

test('Codex that updated itself and ended is started again with the same command', () => {
  assert.equal(ended({}), 'codex');
  assert.equal(ended({ command: 'codex resume 019a-77' }), 'codex resume 019a-77');
  assert.equal(ended({ command: '  codex -m gpt-5.5 ' }), 'codex -m gpt-5.5');
});

test('an update that failed, or Codex that ended without one, is left as it is', () => {
  assert.equal(ended({ lines: ['Updating Codex via `npm install -g @openai/codex`...', 'npm error code EACCES'], exitCode: 1 }), null);
  assert.equal(ended({ lines: ['Token usage: total=12'] }), null);
  assert.equal(ended({ exitCode: 1 }), null);
});

test('the words anywhere but last in its output are no update', () => {
  assert.equal(ended({ lines: [...UPDATED, 'Token usage: total=12'] }), null);
});

test('another command, a line of several, or a Codex command that is not the app itself is left as it is', () => {
  assert.equal(ended({ command: 'cat notes.txt' }), null);
  assert.equal(ended({ command: '' }), null);
  assert.equal(ended({ command: 'codex --version; codex' }), null);
  assert.equal(ended({ command: 'codex && make deploy' }), null);
  assert.equal(ended({ command: 'codex exec "say Please restart Codex."' }), null);
  assert.equal(ended({ command: 'codex --version' }), null);
});

test('Codex started again after an update that ends so too is left for the user', () => {
  assert.equal(ended({ startedAgain: true }), null);
});

test('a shell without exit codes still counts the update', () => {
  assert.equal(ended({ exitCode: null }), 'codex');
});
