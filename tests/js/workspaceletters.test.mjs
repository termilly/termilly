// Tests for the two letters a workspace has in the collapsed sidebar (src/Termilly.Desktop/wwwroot/js/workspaceletters.js).
// Run with: node --test tests/js/workspaceletters.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { workspaceLetters } = await import('../../src/Termilly.Desktop/wwwroot/js/workspaceletters.js');

test('one word gives its first two letters, more words the first letter of two', () => {
  assert.deepEqual(workspaceLetters(['finance', 'KidsTube', 'house of play', 'my_app', 'web.api']), ['Fi', 'Kt', 'Ho', 'Ma', 'Wa']);
});

test('workspaces that would share their letters get different ones', () => {
  assert.deepEqual(workspaceLetters(['termilly', 'termilly-site', 'test', 'team']), ['Te', 'Ts', 'Tt', 'Ta']);
});

test('names with no other letters left keep the ones they share', () => {
  assert.deepEqual(workspaceLetters(['ab', 'ab']), ['Ab', 'Ab']);
});

test('a letter and its accent written apart are one letter', () => {
  assert.deepEqual(workspaceLetters(['Éclair']), ['Éc']);
});

test('a short name, marks, digits, other alphabets and emoji', () => {
  assert.deepEqual(workspaceLetters(['x', '.config', '2048', 'Štampa', 'радна свеска', '🚀', '🚀 launch', '']), ['X', 'Co', '20', 'Št', 'Рс', '🚀', 'La', '?']);
});
