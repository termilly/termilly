// Tests for which notification center notes go by themselves (src/Termilly.Desktop/wwwroot/js/inboxanswered.js):
// keys typed at a permission prompt (as js/terminals.js agentInput takes them) through to the notes kept.
// Run with: node --test tests/js/inboxanswered.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (compactcard.js reads prompts; ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};

const { asksPermission, afterInput, askedSince, askedCommand, highestChoice, noteKey, withoutAnswered } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxanswered.js');
const { AGENT_STATE, CLAUDE_TOOL } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

const ENTER = '\r';
const ESC = '\x1b';
const ASKED_AT = 100;

/** A permission prompt's screen, as Claude Code draws it: Yes / No, and with "don't ask again". */
const YES_NO = ['Bash command', '  npm test', 'Do you want to proceed?', '❯ 1. Yes', '  2. No', ''];
const YES_ALWAYS_NO = ['Bash command', '  npm test', 'Do you want to proceed?', '❯ 1. Yes', '  2. Yes, and don\'t ask again for npm test commands', '  3. No', ''];

/** A terminal whose agent asks to run Bash, and the note the notification center took of it. */
function asking() {
  const tab = { id: 't1', agent: { state: AGENT_STATE.needsInput, tool: 'Bash', at: ASKED_AT } };
  const note = { key: noteKey(tab), tabId: tab.id, permission: true };
  return { tab, note };
}

/** Types keys into the terminal with this prompt on screen, as agentInput does, then the notes the notification center keeps. */
function typeThenNotes(tab, note, screen, ...keys) {
  for (const data of keys) Object.assign(tab.agent, afterInput(tab.agent, data, highestChoice(screen)) ?? {});
  return withoutAnswered([note], () => noteKey(tab));
}

/** The agent's hook reports in, as main.js takes it. */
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

test('Allow with Enter, or Deny with Esc, takes the note away', () => {
  for (const key of [ENTER, ESC]) {
    const { tab, note } = asking();
    assert.deepEqual(typeThenNotes(tab, note, YES_NO, key), [], JSON.stringify(key));
  }
});

test('Allow with 1, or Deny with 2 on Yes / No, takes the note away', () => {
  for (const key of ['1', '2']) {
    const { tab, note } = asking();
    assert.deepEqual(typeThenNotes(tab, note, YES_NO, key), [], key);
  }
});

test('a number the prompt doesn\'t have (9 on Yes / No) keeps it asking, live, with its note', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, YES_NO, '9'), [note]);
  assert.equal(tab.agent.state, AGENT_STATE.needsInput);
  assert.equal(noteKey(tab), note.key, 'still the same news: live, with Allow and Deny');
});

test('Allow or Deny after a number the prompt doesn\'t have takes the note away', () => {
  for (const key of [ENTER, ESC, '1', '2']) {
    const { tab, note } = asking();
    assert.deepEqual(typeThenNotes(tab, note, YES_NO, '9', key), [], JSON.stringify(key));
  }
});

test('the last choice of a three-choice prompt (3. No) takes the note away; 4 doesn\'t', () => {
  const three = asking();
  assert.deepEqual(typeThenNotes(three.tab, three.note, YES_ALWAYS_NO, '3'), []);
  const four = asking();
  assert.deepEqual(typeThenNotes(four.tab, four.note, YES_ALWAYS_NO, '4'), [four.note]);
});

test('other typing at the prompt keeps the note', () => {
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, YES_NO, 'x', '\x1b[B'), [note]);
});

test('the hook saying the agent works again takes a note away', () => {
  const { tab, note } = asking();
  hookSays(tab, AGENT_STATE.working);
  assert.deepEqual(withoutAnswered([note], () => noteKey(tab)), []);
});

test('a permission note stays while its agent still asks', () => {
  const { tab, note } = asking();
  assert.deepEqual(withoutAnswered([note], () => noteKey(tab)), [note]);
});

test('other notes stay after their agent moved on', () => {
  const done = { key: 't2:done:200', tabId: 't2', permission: false };
  assert.deepEqual(withoutAnswered([done], () => 't2:working:300'), [done]);
});

test('a Needs you row leaves once its agent goes on, however it was answered', () => {
  const asked = { key: 't3:attention:100', tabId: 't3', permission: false, status: 'needs' };
  assert.deepEqual(withoutAnswered([asked], () => 't3:working:200'), []);
});

test('a Needs you row stays when its terminal is only looked at (the bell seen, the agent idle)', () => {
  const asked = { key: 't3:attention:100', tabId: 't3', permission: false, status: 'needs' };
  assert.deepEqual(withoutAnswered([asked], () => 't3:idle:100'), [asked]);
});

test('a prompt\'s choices are counted from its last one, under the reply above it', () => {
  assert.equal(highestChoice(YES_ALWAYS_NO), 3);
  assert.equal(highestChoice(YES_NO), 2);
  assert.equal(highestChoice(['Plan:', '1. Read', '2. Fix', '7. Ship', 'Done.', '', ...YES_NO]), 2);
});

test('numbered output before the prompt is drawn (the hook came first) isn\'t its choices: 9 keeps the note', () => {
  const output = ['Plan:', '1. Read', '2. Fix', '9. Ship', ''];
  assert.equal(highestChoice(output), 2);
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, output, '9'), [note]);
  assert.equal(tab.agent.state, AGENT_STATE.needsInput);
});

test('numbered output under a prompt already answered isn\'t a prompt either', () => {
  assert.equal(highestChoice([...YES_ALWAYS_NO, 'Plan:', '1. Read', '2. Fix', '9. Ship', '']), 2);
});

test('numbered output after a blank line under the prompt isn\'t one of its choices: 4 and 9 keep the note', () => {
  const screen = [...YES_NO, '9. Ship', ''];
  assert.equal(highestChoice(screen), 2);
  for (const key of ['4', '9']) {
    const { tab, note } = asking();
    assert.deepEqual(typeThenNotes(tab, note, screen, key), [note], key);
    assert.equal(tab.agent.state, AGENT_STATE.needsInput, key);
  }
  const { tab, note } = asking();
  assert.deepEqual(typeThenNotes(tab, note, screen, '2'), [], 'its own No still answers');
});

test('a choice\'s wrapped words under it stay part of the prompt', () => {
  assert.equal(highestChoice(['Do you want to proceed?', '❯ 1. Yes', '  2. Yes, and don\'t ask again for npm test', '     commands in this folder', '  3. No', '']), 3);
});

test('choices count only with the agent\'s pointer on one, wherever it was moved', () => {
  assert.equal(highestChoice(['Do you want to proceed?', '  1. Yes', '  2. Maybe', '  3. No', '']), 2);
  assert.equal(highestChoice(['Do you want to proceed?', '  1. Yes', '  2. Yes, and don\'t ask again', '❯ 3. No', '']), 3);
});

test('with no choices on screen only 1 and 2 count', () => {
  assert.equal(highestChoice([]), 2);
  assert.equal(highestChoice(['$ ls', 'a  b']), 2);
  assert.deepEqual(afterInput({ state: AGENT_STATE.needsInput, at: 1 }, '2'), { state: AGENT_STATE.working });
  assert.equal(afterInput({ state: AGENT_STATE.needsInput, at: 1 }, '3'), null);
});

test('typing after done or an error makes the agent idle; other typing changes nothing', () => {
  assert.deepEqual(afterInput({ state: AGENT_STATE.done, at: 1 }, 'x'), { state: AGENT_STATE.idle });
  assert.deepEqual(afterInput({ state: AGENT_STATE.error, at: 1 }, 'x'), { state: AGENT_STATE.idle });
  assert.equal(afterInput({ state: AGENT_STATE.working, at: 1 }, ENTER), null);
  assert.equal(afterInput({ state: AGENT_STATE.needsInput, at: 1 }, 'x'), null);
});

test('typing at a bell answers it: idle, and its Needs you row goes', () => {
  const asked = { key: 't3:attention:100', tabId: 't3', permission: false, status: 'needs' };
  assert.deepEqual(afterInput({ state: AGENT_STATE.attention, at: 100 }, 'x'), { state: AGENT_STATE.idle, replied: true });
  assert.deepEqual(withoutAnswered([asked], () => 't3:idle:100', () => true), []);
});

test('a question keeps when it was asked through the reports that follow it, so its Preview can still answer it', () => {
  const LATER = ASKED_AT + 5;
  const asked = { state: AGENT_STATE.needsInput, askedAt: askedSince(null, AGENT_STATE.needsInput, ASKED_AT) };
  assert.equal(asked.askedAt, ASKED_AT);
  // Claude Code's Notification hook reports needs input again a moment after its PermissionRequest: the same question.
  assert.equal(askedSince(asked, AGENT_STATE.needsInput, LATER), ASKED_AT);
  // Answered, then asked again: a new question.
  assert.equal(askedSince(asked, AGENT_STATE.working, LATER), null);
  assert.equal(askedSince({ state: AGENT_STATE.working, askedAt: null }, AGENT_STATE.needsInput, LATER), LATER);
});

test('the command asked to run comes with PermissionRequest, stays while it still asks, and goes after', () => {
  const asking = { state: AGENT_STATE.needsInput, asked: askedCommand(null, { state: AGENT_STATE.needsInput, event: 'PermissionRequest', command: 'ls -la' }) };
  assert.equal(asking.asked, 'ls -la');
  assert.equal(askedCommand(asking, { state: AGENT_STATE.needsInput, event: 'Notification' }), 'ls -la');
  assert.equal(askedCommand(asking, { state: AGENT_STATE.working, event: 'PostToolUse' }), null);
  assert.equal(askedCommand(asking, { state: AGENT_STATE.needsInput, event: 'PermissionRequest' }), null, 'a newer request of another tool');
  assert.equal(askedCommand({ state: AGENT_STATE.working, asked: 'ls -la' }, { state: AGENT_STATE.needsInput }), null);
});
