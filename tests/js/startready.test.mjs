// When the page shows at a start (src/Termilly.Desktop/wwwroot/js/startready.js): what it waits for.
// Run with: node --test tests/js/startready.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { READY_WAIT, readyWait } = await import('../../src/Termilly.Desktop/wwwroot/js/startready.js');

/** @param {object} [more] */
const tab = more => /** @type {any} */ ({ id: 't1', ...more });

test('no terminal in focus: the page shows at once', () => {
  assert.equal(readyWait(null), READY_WAIT.nothing);
});

test('an agent resuming in the terminal in focus: the page shows without waiting for it, its cover up', () => {
  assert.equal(readyWait(tab({ resuming: { kind: 'claude', session: 's1' } })), READY_WAIT.paint);
});

test('a shell in the terminal in focus: the page waits for its prompt', () => {
  assert.equal(readyWait(tab({ resuming: null })), READY_WAIT.prompt);
});
