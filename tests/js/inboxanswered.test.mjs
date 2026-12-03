// Tests for which notification center notes go by themselves (src/Termilly.Desktop/wwwroot/js/inboxanswered.js).
// Run with: node --test tests/js/inboxanswered.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { asksPermission, withoutAnswered } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxanswered.js');
const { AGENT_STATE, CLAUDE_TOOL } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

const ask = { key: 't1:needsInput:100', tabId: 't1', permission: true };
const done = { key: 't2:done:200', tabId: 't2', permission: false };

test('a permission prompt asks for a permission', () => {
  assert.equal(asksPermission({ state: AGENT_STATE.needsInput, tool: 'Bash' }), true);
});

test('a question, a wait without a tool, or another state asks for none', () => {
  assert.equal(asksPermission({ state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.askUserQuestion }), false);
  assert.equal(asksPermission({ state: AGENT_STATE.needsInput }), false);
  assert.equal(asksPermission({ state: AGENT_STATE.working, tool: 'Bash' }), false);
  assert.equal(asksPermission(null), false);
});

test('a permission note goes once its agent moved on (allowed or denied in the terminal)', () => {
  const keyNow = new Map([['t1', 't1:working:150'], ['t2', 't2:done:200']]);
  assert.deepEqual(withoutAnswered([ask, done], id => keyNow.get(id)), [done]);
});

test('a permission note stays while its agent still asks', () => {
  assert.deepEqual(withoutAnswered([ask], () => ask.key), [ask]);
});

test('other notes stay after their agent moved on', () => {
  assert.deepEqual(withoutAnswered([done], () => 't2:working:300'), [done]);
});
