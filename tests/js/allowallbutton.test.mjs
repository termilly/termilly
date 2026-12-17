// Tests for "Allow all from now on" (src/Termilly.Desktop/wwwroot/js/alloweverything.js): on a terminal's permission
// prompt only, in the Chat view's card (before Preview, compactcard.js) and on its row in the notification center
// (between Allow and Deny, inboxrows.js); not on questions, plans, nor a team member's prompt. Pressed, the terminal
// allows everything and its prompt is answered Yes, once (EVENTS.allowAll, answered by alloweverything.js).
// Run with: node --test tests/js/allowallbutton.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { offersAllowAll, allowAllHtml, ALLOW_ALL_LABEL } = await import(`${js}/allowallbutton.js`);
await import(`${js}/alloweverything.js`);
/** A press on the card or the row: what compact.js and inboxpanel.js do. @param {any} tab */
const allowAllFromNow = tab => emit(EVENTS.allowAll, tab);
const { cardHtml } = await import(`${js}/compactcard.js`);
const { noteEntry } = await import(`${js}/inboxrows.js`);
const { noteKey } = await import(`${js}/inboxanswered.js`);
const { STATUS } = await import(`${js}/inboxhistory.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_STATE, CLAUDE_TOOL, COPILOT_TOOL } = await import(`${js}/constants.js`);

/** Enter: "Yes" on a permission prompt (agentanswer.js). */
const YES = '\r';
const CLASSES = { open: 'o', preview: 'p' };
const CTX = { draft: () => '', failure: () => undefined, busy: () => false, teamExtra: () => '' };
let tabs = 0;

/** A terminal whose agent waits on the user. @param {object} [over] the tab's @param {object} [agent] */
function tabAsking(over = {}, agent = {}) {
  const id = `aa${++tabs}`;
  const tab = /** @type {any} */ ({ id, wsId: 'w1', tags: [], view: null,
    agent: { state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.bash, source: 'hooks', at: Date.now(), askedAt: tabs, ...agent }, ...over });
  state.tabs.set(id, tab);
  return tab;
}

/** The answer buttons of the terminal's row in the notification center, in order, by their words. @param {any} tab */
function rowButtons(tab) {
  const note = { key: noteKey(tab), tabId: tab.id, status: STATUS.needs, state: tab.agent.state, detail: '', at: Date.now(), seen: false };
  const answer = /<div class="inbox-answer">(.*?)<\/div>/s.exec(noteEntry(/** @type {any} */ (note), CTX).html)?.[1] ?? '';
  return [...answer.matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?([^<]*)<\/button>/gs)].map(m => m[1]);
}

const typed = tab => sentToHost.filter(m => m.type === PAGE.input && m.id === tab.id).map(m => m.data);
const told = tab => sentToHost.filter(m => m.type === PAGE.agentAllowEverything && m.id === tab.id).map(m => m.on);
const settle = () => Promise.resolve();

beforeEach(() => { sentToHost.length = 0; });

test('a permission prompt offers it; questions, plans, team members and a terminal already allowing everything not', () => {
  assert.equal(offersAllowAll(tabAsking()), true);
  assert.equal(offersAllowAll(tabAsking({}, { tool: CLAUDE_TOOL.askUserQuestion })), false);
  assert.equal(offersAllowAll(tabAsking({}, { tool: CLAUDE_TOOL.exitPlanMode })), false);
  // Copilot's own question (ask_user) is the user's to answer, as Claude Code's is.
  assert.equal(offersAllowAll(tabAsking({}, { tool: COPILOT_TOOL.askUser })), false);
  assert.equal(offersAllowAll(tabAsking({ team: { run: 'r1', member: 'b1' } })), false);
  assert.equal(offersAllowAll(tabAsking({ allowEverything: true })), false);
  assert.equal(offersAllowAll(tabAsking({}, { state: AGENT_STATE.working })), false);
  // Waiting with no tool: the agent wants words (a bell, a reply), not a yes.
  assert.equal(offersAllowAll(tabAsking({}, { tool: undefined })), false);
});

test("the card puts it before Preview, and a card without it is as it was", () => {
  const menu = { title: 'Bash command', context: [], choices: [{ key: '1', label: 'Yes', detail: '', picked: false }] };
  const without = cardHtml(/** @type {any} */ (menu), 'Claude', CLASSES);
  const withIt = cardHtml(/** @type {any} */ (menu), 'Claude', CLASSES, allowAllHtml('x'));
  assert.doesNotMatch(without, new RegExp(ALLOW_ALL_LABEL));
  assert.equal(withIt.replace(allowAllHtml('x'), ''), without);
  assert.ok(withIt.indexOf(ALLOW_ALL_LABEL) < withIt.indexOf('>Preview<'));
  assert.ok(withIt.indexOf('data-choice="1"') < withIt.indexOf(ALLOW_ALL_LABEL));
  // A prompt whose menu wasn't read: beside Open terminal.
  assert.match(cardHtml(null, 'Claude', CLASSES, allowAllHtml('x')), new RegExp(`${ALLOW_ALL_LABEL}</button><button class="o">`));
});

test('the button carries the open lock', () => {
  assert.match(allowAllHtml('btn small', 'data-allow-all'), /^<button class="btn small allow-all-btn" data-allow-all><svg viewBox="0 0 16 16">/);
});

test("a terminal's permission row has it between Allow and Deny", () => {
  assert.deepEqual(rowButtons(tabAsking()), ['Allow', ALLOW_ALL_LABEL, 'Deny', 'Preview']);
});

test("a question's row, a team member's and a flagged terminal's keep today's buttons", () => {
  assert.deepEqual(rowButtons(tabAsking({}, { tool: undefined })), ['Send', 'Preview']);
  assert.deepEqual(rowButtons(tabAsking({ team: { run: 'r1', member: 'b1' } })), ['Allow', 'Deny', 'Preview']);
  assert.deepEqual(rowButtons(tabAsking({ allowEverything: true })), ['Allow', 'Deny', 'Preview']);
});

test('pressing it turns the flag on, tells the host and answers the prompt Yes once', async () => {
  const tab = tabAsking();
  allowAllFromNow(tab);
  await settle();
  assert.equal(tab.allowEverything, true);
  assert.deepEqual(told(tab), [true]);
  assert.equal(tab.agent.state, AGENT_STATE.working);
  // Pressed again on a card left over: nothing more is typed.
  tab.agent.state = AGENT_STATE.needsInput;
  allowAllFromNow(tab);
  await settle();
  assert.deepEqual(typed(tab), [YES]);
});

test("pressed on a question it does nothing", async () => {
  const tab = tabAsking({}, { tool: CLAUDE_TOOL.askUserQuestion });
  allowAllFromNow(tab);
  await settle();
  assert.equal(tab.allowEverything, undefined);
  assert.deepEqual(typed(tab), []);
  assert.deepEqual(told(tab), []);
});
