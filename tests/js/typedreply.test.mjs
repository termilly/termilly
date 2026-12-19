// Tests for a reply in words to a Claude Code question with several picks, from the phone or the notification center
// (src/Termilly.Desktop/wwwroot/js/agentanswer.js, compact.js): the words go in the question's own row, then its Submit
// is pressed, as the reply is the whole answer there (the Chat's card leaves Submit to the user). Screens as Claude
// Code 2.1.339 draws them.
// Run with: node --test tests/js/typedreply.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { answerAgent, ANSWER } = await import(`${js}/agentanswer.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE, CLAUDE_TOOL } = await import(`${js}/constants.js`);

const ENTER = '\r';
/** Steps of the test clock (domstub.mjs runs one), and how long to run it at most (ms). */
const STEP_MS = 50;
const RUN_MS = 6000;

/** Runs the test clock until `done` says so, letting awaited work go on between its steps. @param {() => boolean} done */
async function runClock(done) {
  for (let t = 0; t < RUN_MS && !done(); t += STEP_MS) {
    mock.timers.tick(STEP_MS);
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }
}

/** The fruits question, the pointer on the row `on` (a choice's number, or 'Submit'). @param {string | number} on */
function fruits(on) {
  const row = (/** @type {string | number} */ key, /** @type {string} */ text) => `  ${key === on ? '❯' : ' '} ${text}`;
  return ['─────────────────────────────', '  Ask · Fruits', '  Which fruits do you like?',
    row(1, '1. [ ] Apple'), row(2, '2. [ ] Pear'), row(3, '3. [ ] Plum'), row(4, '4. [ ] Type something else'), `${on === 'Submit' ? '  ❯' : '   '}    Submit`,
    '  ↑/↓ to navigate · Space to toggle · Esc to cancel', ''];
}

/** The terminal's pane, as much as the Chat asks of one that shows the terminal itself. */
const PANE = { classList: { toggle() {}, contains: () => false }, contains: () => false, querySelector: () => null, querySelectorAll: () => [], ownerDocument: { activeElement: null } };

/** A Claude Code terminal that waits on the question its screen shows. @param {string[]} rows */
function claudeTab(rows, id = 'tr1') {
  const screen = { rows };
  const listened = () => ({ dispose() {} });
  const term = {
    onWriteParsed: listened, onData: listened, onResize: listened,
    buffer: { active: { baseY: 0, get length() { return screen.rows.length; }, getLine: (/** @type {number} */ y) => ({ translateToString: () => screen.rows[y] }) } },
  };
  const tab = /** @type {any} */ ({ id, wsId: 'w1', tags: [], view: { term, el: PANE, body: PANE },
    agent: { state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.askUserQuestion, kind: AGENT_KIND.claude, source: AGENT_SOURCE.hooks, at: Date.now(), askedAt: 1 } });
  state.tabs.set(tab.id, tab);
  emit(EVENTS.agent, tab);
  return { tab, screen };
}

const typed = tab => sentToHost.filter(m => m.type === PAGE.input && m.id === tab.id).map(m => m.data);

test('a reply in words to a question with several picks fills its own row, then presses Submit', async () => {
  const { tab, screen } = claudeTab(fruits(1));
  let answered = false;
  const answer = answerAgent({ pane: tab.id, choice: ANSWER.reply, text: 'Mango' }).then(() => { answered = true; });
  // Claude Code moves its pointer to Submit after the words' Enter.
  await runClock(() => typed(tab).includes(ENTER));
  screen.rows = fruits('Submit');
  await runClock(() => answered && typed(tab).filter(k => k === ENTER).length > 1);
  await answer;
  const keys = typed(tab);
  assert.ok(keys.some(k => k.includes('Mango')), keys.join(' | '));
  assert.deepEqual(keys.filter(k => k === ENTER).length, 2, keys.map(k => JSON.stringify(k)).join(' | '));
});

test('a reply whose question never shows its pointer on Submit says so, and presses nothing more', async () => {
  const { tab } = claudeTab(fruits(1), 'tr2');
  /** @type {unknown} */
  let failed = null;
  let settled = false;
  answerAgent({ pane: tab.id, choice: ANSWER.reply, text: 'Mango' }).catch(e => { failed = e; }).finally(() => { settled = true; });
  await runClock(() => settled);
  assert.ok(failed instanceof Error);
  assert.equal(typed(tab).filter(k => k === ENTER).length, 1);
});

test('a reply to a question with several picks but no Submit read off its screen says so, and types nothing', async () => {
  const { tab } = claudeTab(fruits(1).filter(row => !row.includes('Submit')), 'tr3');
  /** @type {unknown} */
  let failed = null;
  let settled = false;
  answerAgent({ pane: tab.id, choice: ANSWER.reply, text: 'Mango' }).catch(e => { failed = e; }).finally(() => { settled = true; });
  await runClock(() => settled);
  assert.ok(failed instanceof Error);
  assert.deepEqual(typed(tab), []);
});
