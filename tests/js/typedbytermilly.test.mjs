// Tests for the lines Termilly typed into an agent by itself (src/Termilly.Desktop/wwwroot/js/typedbytermilly.js).
// Run with: node --test tests/js/typedbytermilly.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { noteTyped, typedByTermilly } = await import('../../src/Termilly.Desktop/wwwroot/js/typedbytermilly.js');

test('a line Termilly typed is known as its own, in that terminal only, its spacing aside', () => {
  const tab = {}, other = {};
  noteTyped(tab, 'Worker Codex reports:\n  all done');
  assert.ok(typedByTermilly(tab, 'Worker Codex reports: all done'));
  assert.ok(!typedByTermilly(other, 'Worker Codex reports: all done'));
  assert.ok(!typedByTermilly(tab, 'fix the tests'));
});

test('only the last lines are kept', () => {
  const tab = {};
  for (let i = 0; i < 200; i++) noteTyped(tab, `line ${i}`);
  assert.ok(typedByTermilly(tab, 'line 199'));
  assert.ok(!typedByTermilly(tab, 'line 0'));
});
