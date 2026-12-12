// Tests for agent terminals named by their task (src/Termilly.Desktop/wwwroot/js/taskname.js): the first three words of a
// session's first prompt, never over the user's own name, once a session, and nothing sent anywhere.
// Run with: node --test tests/js/taskname.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, tabTitle, nameToKeep, saveNow } = await import(`${js}/store.js`);
const { shortName, firstWords, taskNameReport, taskNameItems } = await import(`${js}/taskname.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_KIND, HOOK_EVENT } = await import(`${js}/constants.js`);

const PROMPT = 'Please fix the login page so it remembers the user';
let tabs = 0;

/** A terminal running an agent in a local shell. @param {string} kind @param {object} [over] */
function agentTab(kind, over = {}) {
  const id = `t${++tabs}`;
  const tab = /** @type {any} */ ({ id, profile: 'pwsh', name: null, agent: { source: 'hooks', kind, session: 's1' }, ...over });
  state.tabs.set(id, tab);
  return tab;
}

/** The prompt hook's report, after main.js has kept its session in tab.agent. @param {any} tab @param {string} [session] */
function prompted(tab, session = 's1', prompt = PROMPT) {
  if (tab.agent) tab.agent.session = session;
  taskNameReport(tab, { event: HOOK_EVENT.userPromptSubmit, prompt, session });
}

beforeEach(() => {
  sentToHost.length = 0;
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell', source: 'local' }]);
  state.settings.agents.nameByTask = true;
});

test('a name is at most three words, without signs, and not too long', () => {
  assert.equal(shortName('"Fix Login Bug." now'), 'Fix Login Bug');
  assert.equal(shortName('Internationalization Accessibility Improvements'), 'Internationalization');
  assert.equal(shortName(' … '), null);
});

test('a prompt’s first words skip the ones that say nothing of the task', () => {
  assert.equal(firstWords(PROMPT), 'Fix the login');
  assert.equal(firstWords('Can you help me refactor the parser\nmore details'), 'Refactor the parser');
  assert.equal(firstWords('please'), null);
});

test('before any prompt the terminal is called after its agent, as before', () => {
  assert.equal(tabTitle(agentTab(AGENT_KIND.claude)), 'Claude Code');
});

test('the first prompt names the terminal by its first words, for Claude Code and Codex alike', () => {
  const claude = agentTab(AGENT_KIND.claude);
  prompted(claude);
  assert.equal(tabTitle(claude), 'Fix the login');
  const codex = agentTab(AGENT_KIND.codex);
  prompted(codex, 's1', 'add dark mode to settings');
  assert.equal(tabTitle(codex), 'Add dark mode');
});

test('only the prompt is read: nothing is sent to the host or an agent to name it', () => {
  prompted(agentTab(AGENT_KIND.codex));
  assert.deepEqual(sentToHost.filter(m => m.type !== PAGE.stateSave), []);
});

test('a name is given once a session: later prompts leave it, a new session names it again', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  prompted(tab, 's1', 'Now write the tests');
  assert.equal(tabTitle(tab), 'Fix the login');
  tab.agent.session = 's2';
  assert.equal(tabTitle(tab), 'Claude Code');
  prompted(tab, 's2', 'Write the tests');
  assert.equal(tabTitle(tab), 'Write the tests');
});

test('a server’s terminal isn’t named: it’s called after the server', () => {
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell', source: 'local' }, { id: 'srv', name: 'build server', source: 'ssh' }]);
  const ssh = agentTab(AGENT_KIND.codex, { profile: 'srv' });
  prompted(ssh);
  assert.equal(ssh.taskName, undefined);
});

test('a name kept from another session isn’t shown', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  tab.agent = null;
  tab.interactive = 'codex';
  assert.equal(tabTitle(tab), 'Codex');
});

test('the user’s own name always wins, and the terminal isn’t named while it has one', () => {
  const tab = agentTab(AGENT_KIND.codex, { name: 'Auth work' });
  prompted(tab);
  assert.equal(tabTitle(tab), 'Auth work');
  assert.equal(tab.taskName, undefined);
});

test('a rename to the task name keeps following it; the agent’s name typed in is kept as the user’s', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  assert.equal(nameToKeep(tab, 'Fix the login'), null);
  assert.equal(nameToKeep(tab, 'Codex'), 'Codex');
});

test('with the setting off, or the terminal’s switch off, it’s called after its agent', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  state.settings.agents.nameByTask = false;
  assert.equal(tabTitle(tab), 'Codex');
  state.settings.agents.nameByTask = true;
  tab.taskNameOff = true;
  assert.equal(tabTitle(tab), 'Codex');
  const off = agentTab(AGENT_KIND.codex, { taskNameOff: true });
  prompted(off);
  assert.equal(off.taskName, undefined);
});

test('the terminal menu’s switch turns it off and on for that terminal', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  const [item] = taskNameItems(tab);
  assert.equal(item.checked, true);
  item.action();
  assert.equal(tabTitle(tab), 'Codex');
  taskNameItems(tab)[0].action();
  assert.equal(tabTitle(tab), 'Fix the login');
  assert.deepEqual(taskNameItems(agentTab(AGENT_KIND.codex, { agent: null })), []);
});

test('the task name is kept across restarts', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'W', root: { kind: 'leaf', tabId: tab.id } }]);
  tab.wsId = 'w1';
  saveNow();
  const saved = sentToHost.filter(m => m.type === PAGE.stateSave).at(-1).state.tabs.find((/** @type {any} */ t) => t.id === tab.id);
  assert.deepEqual(saved.taskName, { session: 's1', name: 'Fix the login' });
});

test('a name saved by an older build shows for its session, and is saved again without what it no longer uses', () => {
  const tab = agentTab(AGENT_KIND.claude, { taskName: { session: 's1', name: 'Login Fix', from: 'model' } });
  assert.equal(tabTitle(tab), 'Login Fix');
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'W', root: { kind: 'leaf', tabId: tab.id } }]);
  tab.wsId = 'w1';
  saveNow();
  const saved = sentToHost.filter(m => m.type === PAGE.stateSave).at(-1).state.tabs.find((/** @type {any} */ t) => t.id === tab.id);
  assert.deepEqual(saved.taskName, { session: 's1', name: 'Login Fix' });
});
