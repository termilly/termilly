// Tests for "Allow everything" on a terminal (src/Termilly.Desktop/wwwroot/js/alloweverything.js): a flagged
// terminal's permission prompt is answered Yes by itself, once; questions and plan approvals still wait for the user;
// the flag is saved with the tab, sent to the host, and sent again for a terminal restored with it on.
// Run with: node --test tests/js/alloweverything.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, on, EVENTS, saveNow } = await import(`${js}/store.js`);
const { setAllowEverything } = await import(`${js}/alloweverything.js`);
const { allowsEverything } = await import(`${js}/allows.js`);
const { allowedOf, noteAllowed, KEPT_ALLOWED } = await import(`${js}/allowedlist.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_STATE, CLAUDE_TOOL } = await import(`${js}/constants.js`);

/** Enter: "Yes" on a permission prompt (agentanswer.js). */
const YES = '\r';
let tabs = 0;

/** A terminal whose agent waits on a tool's permission. @param {object} [over] the tab's @param {object} [agent] */
function tabAsking(over = {}, agent = {}) {
  const id = `ae${++tabs}`;
  const tab = /** @type {any} */ ({ id, wsId: 'w1', tags: [], view: null,
    agent: { state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.bash, source: 'hooks', at: Date.now(), askedAt: tabs, ...agent }, ...over });
  state.tabs.set(id, tab);
  return tab;
}

/** The answer's promise settled (a Yes goes without waiting on anything). */
const settle = () => Promise.resolve();
const typed = tab => sentToHost.filter(m => m.type === PAGE.input && m.id === tab.id).map(m => m.data);
const told = tab => sentToHost.filter(m => m.type === PAGE.agentAllowEverything && m.id === tab.id).map(m => m.on);

beforeEach(() => { sentToHost.length = 0; });

test("a flagged terminal's permission prompt is answered Yes, once", async () => {
  const tab = tabAsking({ allowEverything: true });
  emit(EVENTS.agent, tab);
  await settle();
  assert.equal(tab.agent.state, AGENT_STATE.working);
  // The same prompt reported again (Claude Code's Notification after its PermissionRequest) isn't answered twice.
  tab.agent.state = AGENT_STATE.needsInput;
  emit(EVENTS.agent, tab);
  await settle();
  assert.deepEqual(typed(tab), [YES]);
});

test('a prompt answered at the terminal is counted, with the command it asked to run', async () => {
  const tab = tabAsking({ allowEverything: true }, { asked: 'git push' });
  emit(EVENTS.agent, tab);
  await settle();
  await settle();
  assert.equal(allowedOf(tab).count, 1);
  assert.deepEqual(allowedOf(tab).items.map(({ tool, what }) => [tool, what]), [[CLAUDE_TOOL.bash, 'git push']]);
});

test('a long run keeps the newest and counts them all', () => {
  const tab = tabAsking({ allowEverything: true });
  for (let i = 0; i <= KEPT_ALLOWED; i++) noteAllowed(tab, CLAUDE_TOOL.bash, `${i}`);
  assert.equal(allowedOf(tab).count, KEPT_ALLOWED + 1);
  assert.equal(allowedOf(tab).items.length, KEPT_ALLOWED);
  assert.equal(allowedOf(tab).items.at(-1).what, `${KEPT_ALLOWED}`);
});

test('the next prompt is answered too', async () => {
  const tab = tabAsking({ allowEverything: true });
  emit(EVENTS.agent, tab);
  await settle();
  Object.assign(tab.agent, { state: AGENT_STATE.needsInput, askedAt: tab.agent.askedAt + 1000 });
  emit(EVENTS.agent, tab);
  await settle();
  assert.deepEqual(typed(tab), [YES, YES]);
});

test("a terminal without the flag still asks the user", async () => {
  const tab = tabAsking();
  emit(EVENTS.agent, tab);
  await settle();
  assert.deepEqual(typed(tab), []);
  assert.equal(allowsEverything(tab), false);
});

test('questions and plan approvals still wait for the user', async () => {
  for (const tool of [CLAUDE_TOOL.askUserQuestion, CLAUDE_TOOL.exitPlanMode]) {
    const tab = tabAsking({ allowEverything: true }, { tool });
    emit(EVENTS.agent, tab);
    await settle();
    assert.deepEqual(typed(tab), [], tool);
  }
  const attention = tabAsking({ allowEverything: true }, { state: AGENT_STATE.attention, tool: null });
  emit(EVENTS.agent, attention);
  await settle();
  assert.deepEqual(typed(attention), []);
});

test('turning it on answers the prompt waiting now, tells the host and redraws the terminal', async () => {
  const tab = tabAsking();
  const redrawn = [];
  on(EVENTS.tab, t => redrawn.push(t));
  setAllowEverything(tab, true);
  await settle();
  assert.equal(allowsEverything(tab), true);
  assert.deepEqual(typed(tab), [YES]);
  assert.deepEqual(told(tab), [true]);
  assert.ok(redrawn.includes(tab));
});

test('turning it off tells the host, and prompts ask again', async () => {
  const tab = tabAsking({ allowEverything: true }, { state: AGENT_STATE.working });
  setAllowEverything(tab, false);
  assert.equal(allowsEverything(tab), false);
  assert.deepEqual(told(tab), [false]);
  tab.agent.state = AGENT_STATE.needsInput;
  emit(EVENTS.agent, tab);
  await settle();
  assert.deepEqual(typed(tab), []);
});

test('the flag is saved with the terminal, and left out once off', () => {
  const tab = tabAsking({}, { state: AGENT_STATE.working });
  state.workspaces = [{ id: 'w1', name: 'W', root: { kind: 'leaf', tabId: tab.id } }];
  const saved = () => sentToHost.filter(m => m.type === PAGE.stateSave).at(-1).state.tabs.find(t => t.id === tab.id);
  setAllowEverything(tab, true);
  saveNow();
  assert.equal(saved().allowEverything, true);
  setAllowEverything(tab, false);
  saveNow();
  assert.equal(saved().allowEverything, undefined);
});

test('a terminal restored with it on tells the host again when its shell starts; others say nothing', () => {
  const flagged = tabAsking({ allowEverything: true, restored: true }, { state: AGENT_STATE.working });
  const plain = tabAsking({ restored: true }, { state: AGENT_STATE.working });
  emit(EVENTS.terminalOpened, flagged);
  emit(EVENTS.terminalOpened, plain);
  assert.deepEqual(told(flagged), [true]);
  assert.deepEqual(told(plain), []);
});

// A team member's terminal: it allows everything while its run does, unless it's the Reviewer.
const { receiveFromHost } = await import(`${js}/host.js`);
const { HOST } = await import(`${js}/protocol.js`);
const { TEAM_ROLE, RUN_STATE } = await import(`${js}/constants.js`);

let runs = 0;
/** A running team run with a builder and a reviewer, each in a terminal whose agent waits on a permission prompt. */
function runAsking(allowEverything = false) {
  const run = { id: `run${++runs}`, state: RUN_STATE.running, allowEverything, members: [
    { id: 'b1', role: TEAM_ROLE.builder }, { id: 'r1', role: TEAM_ROLE.reviewer }] };
  const builder = tabAsking({ team: { run: run.id, member: 'b1' } });
  const reviewer = tabAsking({ team: { run: run.id, member: 'r1' } });
  receiveFromHost({ type: HOST.teamRun, run });
  return { run, builder, reviewer };
}
const runChanges = run => receiveFromHost({ type: HOST.teamRun, run: { ...run } });

test("turning a run's flag on answers its builder's waiting prompt and tells the host; the reviewer still asks", async () => {
  const { run, builder, reviewer } = runAsking();
  assert.equal(allowsEverything(builder), false);
  runChanges({ ...run, allowEverything: true });
  await settle();
  assert.equal(allowsEverything(builder), true);
  assert.equal(allowsEverything(reviewer), false);
  assert.deepEqual(typed(builder), [YES]);
  assert.deepEqual(told(builder), [true]);
  assert.deepEqual(typed(reviewer), []);
  assert.deepEqual(told(reviewer), []);
});

test("a member's next prompt is answered while the run allows everything, and not after it's turned off", async () => {
  const { run, builder } = runAsking(true);
  await settle();
  assert.deepEqual(typed(builder), [YES]);
  runChanges({ ...run, allowEverything: false });
  assert.equal(allowsEverything(builder), false);
  assert.deepEqual(told(builder), [true, false]);
  Object.assign(builder.agent, { state: AGENT_STATE.needsInput, askedAt: builder.agent.askedAt + 1000 });
  emit(EVENTS.agent, builder);
  await settle();
  assert.deepEqual(typed(builder), [YES]);
});

test("a run that's over allows nothing more", () => {
  const { run, builder } = runAsking(true);
  runChanges({ ...run, state: RUN_STATE.done });
  assert.equal(allowsEverything(builder), false);
});

test("turning it off on a member's terminal turns its run's off; a member never keeps a flag of its own", () => {
  const { run, builder, reviewer } = runAsking(true);
  setAllowEverything(builder, false);
  const sent = sentToHost.filter(m => m.type === PAGE.teamAction && m.action.endsWith('llowEverything'));
  assert.deepEqual(sent.map(m => [m.run, m.action]), [[run.id, 'noAllowEverything']]);
  setAllowEverything(reviewer, true);
  assert.equal(reviewer.allowEverything, undefined);
  assert.equal(allowsEverything(reviewer), false);
});
