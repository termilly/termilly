// Tests for "Allow all from now on" from a phone (src/Termilly.Desktop/wwwroot/js/phone.js): a terminal's permission
// prompt offers it to the phones (not a question's, a team member's, nor a terminal already allowing everything), and
// the phone's answer turns the terminal's flag on, which answers the prompt Yes, as the PC's button does. The phone's
// other answers are typed as before.
// Run with: node --test tests/js/phoneallowall.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
await import(`${js}/alloweverything.js`);
const { waitingFor } = await import(`${js}/phone.js`);
const { receiveFromHost } = await import(`${js}/host.js`);
const { PAGE, HOST } = await import(`${js}/protocol.js`);
const { AGENT_STATE, CLAUDE_TOOL } = await import(`${js}/constants.js`);

/** Keys Claude Code's permission prompt takes (agentanswer.js): Enter is Yes, Esc is No. */
const YES = '\r';
const NO = '\x1b';
/** The phone's answers (phone/app.js CHOICE). */
const CHOICE = { approve: 'approve', reject: 'reject', allowAll: 'allowAll' };
const WS = 'pw1';
let tabs = 0;
let requests = 0;

/** A terminal whose agent waits on the user. @param {object} [over] the tab's @param {object} [agent] */
function tabAsking(over = {}, agent = {}) {
  const id = `pa${++tabs}`;
  const tab = /** @type {any} */ ({ id, wsId: WS, tags: [], view: null,
    agent: { state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.bash, source: 'hooks', at: Date.now(), askedAt: tabs, ...agent }, ...over });
  state.tabs.set(id, tab);
  return tab;
}

/**
 * A phone answers the terminal: what the host passes the page, and the page's reply.
 * @param {any} tab @param {string} choice
 */
async function answerFromPhone(tab, choice) {
  const requestId = `r${++requests}`;
  receiveFromHost({ type: HOST.phoneAnswer, requestId, args: { pane: tab.id, choice, text: '' } });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return sentToHost.find(m => m.type === PAGE.apiResult && m.requestId === requestId);
}

const typed = tab => sentToHost.filter(m => m.type === PAGE.input && m.id === tab.id).map(m => m.data);
const told = tab => sentToHost.filter(m => m.type === PAGE.agentAllowEverything && m.id === tab.id).map(m => m.on);

beforeEach(() => { sentToHost.length = 0; });

test("a terminal's permission prompt offers it to the phones", () => {
  assert.equal(waitingFor(tabAsking()).allowAll, true);
});

test("a question, a team member's prompt and a terminal already allowing everything don't", () => {
  assert.equal(waitingFor(tabAsking({}, { tool: CLAUDE_TOOL.askUserQuestion })).allowAll, false);
  assert.equal(waitingFor(tabAsking({ team: { run: 'r1', member: 'b1' } })).allowAll, false);
  assert.equal(waitingFor(tabAsking({ allowEverything: true })).allowAll, false);
});

test('the answer turns the flag on, tells the host and answers the prompt Yes', async () => {
  const tab = tabAsking();
  const reply = await answerFromPhone(tab, CHOICE.allowAll);
  assert.equal(reply.error ?? null, null);
  assert.deepEqual(reply.result, { answered: CHOICE.allowAll });
  assert.equal(tab.allowEverything, true);
  assert.deepEqual(told(tab), [true]);
  assert.deepEqual(typed(tab), [YES]);
});

test('on a prompt that went, nothing is turned on and the phone hears why', async () => {
  const tab = tabAsking({}, { state: AGENT_STATE.working });
  const reply = await answerFromPhone(tab, CHOICE.allowAll);
  assert.match(reply.error, /isn’t waiting/);
  assert.equal(tab.allowEverything, undefined);
  assert.deepEqual(typed(tab), []);
});

test("on a team member's prompt it's refused: the run decides for it", async () => {
  const tab = tabAsking({ team: { run: 'r1', member: 'b1' } });
  const reply = await answerFromPhone(tab, CHOICE.allowAll);
  assert.ok(reply.error);
  assert.equal(tab.allowEverything, undefined);
  assert.deepEqual(typed(tab), []);
});

test('Approve and Reject are typed as before and leave the flag off', async () => {
  const approved = tabAsking();
  assert.deepEqual((await answerFromPhone(approved, CHOICE.approve)).result, { answered: CHOICE.approve });
  assert.deepEqual(typed(approved), [YES]);
  assert.equal(approved.allowEverything, undefined);
  const rejected = tabAsking();
  await answerFromPhone(rejected, CHOICE.reject);
  assert.deepEqual(typed(rejected), [NO]);
  assert.equal(rejected.allowEverything, undefined);
  assert.deepEqual(told(rejected), []);
});
