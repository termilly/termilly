// Tests for "Allow everything" on a terminal (src/Termilly.Desktop/wwwroot/js/alloweverything.js): a flagged
// terminal's permission prompt is answered Yes by itself, once; questions and plan approvals still wait for the user;
// the flag is saved with the tab, sent to the host, and sent again for a terminal restored with it on.
// Run with: node --test tests/js/alloweverything.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, on, EVENTS, saveNow } = await import(`${js}/store.js`);
const { allowsEverything, setAllowEverything } = await import(`${js}/alloweverything.js`);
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
