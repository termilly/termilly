// Tests for which notification center notes go by themselves (src/Termilly.Desktop/wwwroot/js/inboxanswered.js):
// keys typed at a permission prompt (as js/terminals.js agentInput takes them) through to the notes kept.
// Run with: node --test tests/js/inboxanswered.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { asksPermission, afterInput, settledKey, withoutAnswered } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxanswered.js');
const { AGENT_STATE, CLAUDE_TOOL } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

const ENTER = '\r';
const ESC = '\x1b';
const ASKED_AT = 100;

/** A terminal whose agent asks to run Bash, and the note the notification center took of it. */
function asking() {
  const tab = { id: 't1', agent: { state: AGENT_STATE.needsInput, tool: 'Bash', at: ASKED_AT } };
  const note = { key: settledKey(tab), tabId: tab.id, permission: true };
  return { tab, note };
}

/** Types keys into the terminal as agentInput does, then the notes the notification center keeps. */
function typeThenNotes(tab, note, ...keys) {
  for (const data of keys) Object.assign(tab.agent, afterInput(tab.agent, data) ?? {});
  return withoutAnswered([note], () => settledKey(tab));
}

/** The agent's hook reports in, as main.js takes it: a new report, nothing guessed. */
const hookSays = (tab, state) => { tab.agent = { state, at: ASKED_AT + 1 }; };

test('a permission prompt asks for a permission', () => {
  assert.equal(asksPermission({ state: AGENT_STATE.needsInput, tool: 'Bash' }), true);
});

test('a question, a wait without a tool, or another state asks for none', () => {
  assert.equal(asksPermission({ state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.askUserQuestion }), false);
  assert.equal(asksPermission({ state: AGENT_STATE.needsInput }), false);
  assert.equal(asksPermission({ state: AGENT_STATE.working, tool: 'Bash' }), false);
  assert.equal(asksPermission(null), false);
});

test('Allow with Enter takes the note away', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, ENTER), []);
});

test('Deny with Esc takes the note away', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, ESC), []);
});

test('Allow with 1, or the second choice with 2, takes the note away: every prompt has them', () => {
  for (const key of ['1', '2']) {
    const { tab, note } = asking();
    assert.deepEqual(typeThenNotes(tab, note, key), [], key);
  }
});

test('a number the prompt may not have (9 on Yes / No) keeps the note', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, '9'), [note]);
});

test('other typing at the prompt keeps the note', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, 'x', '\x1b[B'), [note]);
});

test('Enter after a number the prompt may not have takes the note away', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, '9', ENTER), []);
});

test('the hook saying the agent works again takes the note away after a number it took (3 on a three-choice prompt)', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, '3'), [note]);
  hookSays(tab, AGENT_STATE.working);
  assert.deepEqual(withoutAnswered([note], () => settledKey(tab)), []);
});

test('a permission note stays while its agent still asks', () => {
  const { tab, note } = asking();
  assert.deepEqual(withoutAnswered([note], () => settledKey(tab)), [note]);
});

test('other notes stay after their agent moved on', () => {
  const done = { key: 't2:done:200', tabId: 't2', permission: false };
  assert.deepEqual(withoutAnswered([done], () => 't2:working:300'), [done]);
});

test('typing after done or an error makes the agent idle; other typing changes nothing', () => {
  assert.deepEqual(afterInput({ state: AGENT_STATE.done, at: 1 }, 'x'), { state: AGENT_STATE.idle });
  assert.deepEqual(afterInput({ state: AGENT_STATE.error, at: 1 }, 'x'), { state: AGENT_STATE.idle });
  assert.equal(afterInput({ state: AGENT_STATE.working, at: 1 }, ENTER), null);
  assert.equal(afterInput({ state: AGENT_STATE.needsInput, at: 1 }, 'x'), null);
});
