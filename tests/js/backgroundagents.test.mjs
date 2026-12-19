// Tests for agents an agent runs in the background (src/Termilly.Desktop/wwwroot/js/subagents.js, store.js and
// backgroundtasks.js), shown as its background tasks are: its spinner and "done" wait for them, the chip in its bar
// counts them, and Settings' sidebar switch covers them too.
// Run with: node --test tests/js/backgroundagents.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (as tests/js/agentrows.test.mjs).
/** @type {(text: string) => void} */
let deliver = () => {};
globalThis.window = { addEventListener() {}, external: { receiveMessage: cb => { deliver = cb; }, sendMessage() {} } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, agentChanged, activityOf, ACTIVITY } = await import(`${js}store.js`);
const { subagentsListed } = await import(`${js}subagents.js`);
const { showTaskChip } = await import(`${js}backgroundtasks.js`);
const { TASK_STATE, AGENT_STATE } = await import(`${js}constants.js`);

state.settings.agents ??= {};
state.settings.interface ??= {};

const host = m => deliver(JSON.stringify(m));
const subagent = (id, event, fields = {}) => host({ type: 'subagent', id, event, ...fields });

/** A terminal whose agent started agents in the background (and, optionally, foreground ones and background tasks). */
function tabWith(id, { background = 0, foreground = 0, tasks = 0 } = {}) {
  const tab = { id, wsId: 'w1', title: id, shellTasks: Array.from({ length: tasks }, (_, i) => ({ id: `k${i}`, state: TASK_STATE.running, startedAt: 1 })) };
  state.tabs.set(id, tab);
  const launch = (n, bg, prefix) => {
    for (let i = 0; i < n; i++) {
      subagent(id, 'PreToolUse', { toolUseId: `${prefix}${i}`, description: 'Look', subagentType: 'Explore', background: bg });
      subagent(id, 'PostToolUse', { toolUseId: `${prefix}${i}`, launchedId: `${prefix}a${i}` });
    }
  };
  launch(background, true, 'b');
  launch(foreground, false, 'f');
  return tab;
}
/** The agent's turn ends. */
const turnEnds = tab => { tab.agent = { state: AGENT_STATE.done, kind: 'claude', at: 1 }; agentChanged(tab); };

test('an agent whose turn ended while its background agents run still spins, and says what it waits for', () => {
  const tab = tabWith('spin', { background: 2 });
  turnEnds(tab);
  assert.deepEqual(activityOf(tab), { kind: ACTIVITY.spin, title: 'Waiting for 2 agents' });
});

test('agents and background tasks are both waited for, in one line', () => {
  const tab = tabWith('both', { background: 1, tasks: 2 });
  turnEnds(tab);
  assert.equal(activityOf(tab)?.title, 'Waiting for 1 agent and 2 background tasks');
});

test('background tasks alone read as before', () => {
  const tab = tabWith('tasks', { tasks: 1 });
  turnEnds(tab);
  assert.equal(activityOf(tab)?.title, 'Waiting for 1 background task');
});

test('a foreground subagent is not waited for: it ends with the turn', () => {
  const tab = tabWith('fore', { foreground: 1 });
  turnEnds(tab);
  assert.equal(activityOf(tab)?.kind, ACTIVITY.done);
});

test('"done" waits for the background agents, and comes once the last one stops', () => {
  const tab = tabWith('held', { background: 2 });
  turnEnds(tab);
  assert.equal(tab.agent.heldDone, true);
  subagent(tab.id, 'SubagentStop', { agentId: 'ba0', message: 'Found it' });
  assert.equal(tab.agent.heldDone, true, 'one still runs');
  subagent(tab.id, 'SubagentStop', { agentId: 'ba1', message: 'Found it' });
  assert.equal(tab.agent.heldDone, false);
  assert.equal(activityOf(tab)?.kind, ACTIVITY.done);
});

test('"done" still waits for a background task after the last agent stops', () => {
  const tab = tabWith('mixed', { background: 1, tasks: 1 });
  turnEnds(tab);
  subagent(tab.id, 'SubagentStop', { agentId: 'ba0' });
  assert.equal(tab.agent.heldDone, true);
  assert.equal(activityOf(tab)?.title, 'Waiting for 1 background task');
});

test('a session that ends while its background agents run does not release its held "done" as news', () => {
  const tab = tabWith('exit', { background: 1 });
  turnEnds(tab);
  host({ type: 'agent', id: tab.id, state: AGENT_STATE.exited, source: 'hooks', event: 'SessionEnd' });
  assert.equal(tab.agent.heldDone, true);
});

test('the chip in the terminal bar counts background agents and tasks', () => {
  const chip = { hidden: true, innerHTML: '' };
  showTaskChip(tabWith('chip1', { background: 2, tasks: 1 }), chip);
  assert.equal(chip.hidden, false);
  assert.match(chip.innerHTML, /2 agents · 1 task$/);
  showTaskChip(tabWith('chip2', { background: 1 }), chip);
  assert.match(chip.innerHTML, /1 agent$/);
  showTaskChip(tabWith('chip3', { tasks: 2 }), chip);
  assert.match(chip.innerHTML, /2 tasks$/);
  showTaskChip(tabWith('chip4', { foreground: 1 }), chip);
  assert.equal(chip.hidden, true);
});

test('the sidebar switch hides subagents as it hides background tasks', () => {
  const tab = tabWith('side', { background: 1 });
  state.settings.agents.tasksInSidebar = false;
  try {
    assert.equal(subagentsListed(tab).length, 0);
  } finally {
    delete state.settings.agents.tasksInSidebar;
  }
  assert.equal(subagentsListed(tab).length, 1);
});
