// Tests for telling from the session file that the agent's turn was stopped (src/Termilly.Desktop/wwwroot/js/compactstop.js).
// Run with: node --test tests/js/compactstop.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { stoppedNow } = await import('../../src/Termilly.Desktop/wwwroot/js/compactstop.js');

const line = (key, kind) => ({ key, kind, text: '' });

test('a turn stopped just now: the newest line is a new "interrupted"', () => {
  assert.equal(stoppedNow([line('a', 'prompt')], [line('b', 'interrupted')]), true);
});

test('an "interrupted" already known, or one before newer lines, is not news', () => {
  assert.equal(stoppedNow([line('a', 'prompt'), line('b', 'interrupted')], [line('b', 'interrupted')]), false);
  assert.equal(stoppedNow([], [line('b', 'interrupted'), line('c', 'prompt')]), false);
});

test('a turn that ended, or goes on, is not stopped', () => {
  assert.equal(stoppedNow([line('a', 'prompt')], [line('b', 'end')]), false);
  assert.equal(stoppedNow([line('a', 'prompt')], [line('b', 'reply')]), false);
  assert.equal(stoppedNow([line('a', 'prompt')], []), false);
});

test('a stop that came with a change to an older line is still news', () => {
  assert.equal(stoppedNow([line('a', 'prompt'), line('t', 'tool')], [line('b', 'interrupted'), line('t', 'tool')]), true);
});
