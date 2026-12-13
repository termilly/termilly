// Tests for starting Codex again after it updated itself (src/Termilly.Desktop/wwwroot/js/codexupdate.js).
// Run with: node --test tests/js/codexupdate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { restartCommand, RESTART_GAP_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/codexupdate.js');

// As Codex 0.177.3 ends after "Update now" (npm's notices between).
const UPDATED = ['Updating Codex via `npm install -g @openai/codex`...', 'changed 2 packages in 16s', 'npm notice', '',
  '🎉 Update ran successfully! Please restart Codex.', ''];
const NOW = 1_000_000;

test('Codex that updated itself and ended is started again with the same command', () => {
  assert.equal(restartCommand({ command: 'codex', lines: UPDATED, exitCode: 0, now: NOW, lastRestart: null }), 'codex');
  assert.equal(restartCommand({ command: 'codex resume 019a-77', lines: UPDATED, exitCode: 0, now: NOW, lastRestart: null }), 'codex resume 019a-77');
});

test('an update that failed, or Codex that ended without one, is left as it is', () => {
  assert.equal(restartCommand({ command: 'codex', lines: ['Updating Codex via `npm install -g @openai/codex`...', 'npm error code EACCES'], exitCode: 1, now: NOW, lastRestart: null }), null);
  assert.equal(restartCommand({ command: 'codex', lines: ['Token usage: total=12'], exitCode: 0, now: NOW, lastRestart: null }), null);
  assert.equal(restartCommand({ command: 'codex', lines: UPDATED, exitCode: 1, now: NOW, lastRestart: null }), null);
});

test('another command that printed the words is no Codex update', () => {
  assert.equal(restartCommand({ command: 'cat notes.txt', lines: UPDATED, exitCode: 0, now: NOW, lastRestart: null }), null);
  assert.equal(restartCommand({ command: '', lines: UPDATED, exitCode: 0, now: NOW, lastRestart: null }), null);
});

test('started again once: an update right after a restart is not followed by another', () => {
  assert.equal(restartCommand({ command: 'codex', lines: UPDATED, exitCode: 0, now: NOW, lastRestart: NOW - RESTART_GAP_MS + 1 }), null);
  assert.equal(restartCommand({ command: 'codex', lines: UPDATED, exitCode: 0, now: NOW, lastRestart: NOW - RESTART_GAP_MS }), 'codex');
});

test('a shell without exit codes still counts the update', () => {
  assert.equal(restartCommand({ command: 'codex', lines: UPDATED, exitCode: null, now: NOW, lastRestart: null }), 'codex');
});
