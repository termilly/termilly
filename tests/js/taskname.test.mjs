// Tests for agent terminals named by their task (src/Termilly.Desktop/wwwroot/js/taskname.js): the first prompt's words
// at once, then Claude Code's title or the agent's answer; never over the user's own name, and once a session.
// Run with: node --test tests/js/taskname.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, tabTitle, nameToKeep, saveNow, EVENTS } = await import(`${js}/store.js`);
const { shortName, firstWords, titleName, taskNameReport, taskNameItems, TASK_NAME_FROM, TITLE_WAIT_MS } = await import(`${js}/taskname.js`);

const { receiveFromHost } = await import(`${js}/host.js`);
const { PAGE, HOST } = await import(`${js}/protocol.js`);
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
/** Its first turn ended, and the wait for its title is over. @param {any} tab */
function turnEnded(tab) {
  taskNameReport(tab, { event: HOOK_EVENT.stop, session: tab.agent.session });
}
/** @param {any} tab */
const asked = tab => sentToHost.filter(m => m.type === PAGE.tasknameAsk && m.id === tab.id);
/** @param {any} tab @param {string} name @param {string} [session] */
const named = (tab, name, session = 's1') => receiveFromHost({ type: HOST.tasknameNamed, id: tab.id, session, name });
/** @param {any} tab @param {string} title */
const titled = (tab, title) => emit(EVENTS.terminalTitle, { tab, title });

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

test('a title names the task without its spinner, but not by the agent’s own name', () => {
  assert.equal(titleName('✳ Fix Login Memory', AGENT_KIND.claude), 'Fix Login Memory');
  assert.equal(titleName('⠂ Claude Code', AGENT_KIND.claude), null);
});

test('before any prompt the terminal is called after its agent, as before', () => {
  assert.equal(tabTitle(agentTab(AGENT_KIND.claude)), 'Claude Code');
});

test('the first prompt names a Codex terminal at once, and Codex is asked for a better name', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  assert.equal(tabTitle(tab), 'Fix the login');
  assert.deepEqual(asked(tab).map(m => [m.agent, m.session, m.prompt]), [[AGENT_KIND.codex, 's1', PROMPT]]);
  named(tab, 'Login Memory Fix\n');
  assert.equal(tabTitle(tab), 'Login Memory Fix');
});

test('Claude Code’s title names its terminal, and Claude isn’t asked', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  titled(tab, '✳ Remember Login');
  turnEnded(tab);
  mock.timers.tick(TITLE_WAIT_MS);
  assert.equal(tabTitle(tab), 'Remember Login');
  assert.equal(asked(tab).length, 0);
});

test('a title that comes just after the turn ends still names it, and Claude isn’t asked', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  turnEnded(tab);
  titled(tab, '✳ Remember Login');
  mock.timers.tick(TITLE_WAIT_MS);
  assert.equal(tabTitle(tab), 'Remember Login');
  assert.equal(asked(tab).length, 0);
});

test('Claude is asked only when its first turn ends without a title', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  turnEnded(tab);
  assert.equal(asked(tab).length, 0);
  mock.timers.tick(TITLE_WAIT_MS);
  turnEnded(tab);
  mock.timers.tick(TITLE_WAIT_MS);
  assert.equal(asked(tab).length, 1);
});

test('a name is given once a session: later prompts and titles leave it, a new session names it again', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  titled(tab, '✳ Remember Login');
  prompted(tab, 's1', 'Now write the tests');
  titled(tab, '✳ Write Tests');
  assert.equal(tabTitle(tab), 'Remember Login');
  tab.agent.session = 's2';
  assert.equal(tabTitle(tab), 'Claude Code');
  prompted(tab, 's2', 'Write the tests');
  assert.equal(tabTitle(tab), 'Write the tests');
});

test('an answer for another session, or after a title, changes nothing', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  named(tab, 'Old Session', 's0');
  assert.equal(tabTitle(tab), 'Fix the login');
  const claude = agentTab(AGENT_KIND.claude);
  prompted(claude);
  titled(claude, '✳ Remember Login');
  named(claude, 'Late Answer');
  assert.equal(tabTitle(claude), 'Remember Login');
});

test('an agent in WSL or on another computer isn’t asked by this one; a server’s terminal isn’t named', () => {
  const remote = agentTab(AGENT_KIND.codex);
  remote.agent.remote = true;
  prompted(remote);
  assert.equal(tabTitle(remote), 'Fix the login');
  assert.equal(asked(remote).length, 0);
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell', source: 'local' }, { id: 'srv', name: 'build server', source: 'ssh' }]);
  const ssh = agentTab(AGENT_KIND.codex, { profile: 'srv' });
  prompted(ssh);
  assert.equal(ssh.taskName, undefined);
  assert.equal(asked(ssh).length, 0);
});

test('a name kept from another session isn’t shown, nor changed by a late answer', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  tab.agent = null;
  tab.interactive = 'codex';
  assert.equal(tabTitle(tab), 'Codex');
  named(tab, 'Late Answer');
  assert.equal(tab.taskName.name, 'Fix the login');
});

test('the user’s own name always wins, and the terminal isn’t named while it has one', () => {
  const tab = agentTab(AGENT_KIND.codex, { name: 'Auth work' });
  prompted(tab);
  assert.equal(tabTitle(tab), 'Auth work');
  assert.equal(asked(tab).length, 0);
  assert.equal(tab.taskName, undefined);
});

test('a rename to the task name keeps following it; the agent’s name typed in is kept as the user’s', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  assert.equal(nameToKeep(tab, 'Fix the login'), null);
  assert.equal(nameToKeep(tab, 'Codex'), 'Codex');
});

test('with the setting off, or the terminal’s switch off, it’s called after its agent and nothing is asked', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  state.settings.agents.nameByTask = false;
  assert.equal(tabTitle(tab), 'Codex');
  state.settings.agents.nameByTask = true;
  tab.taskNameOff = true;
  assert.equal(tabTitle(tab), 'Codex');
  const off = agentTab(AGENT_KIND.codex, { taskNameOff: true });
  prompted(off);
  assert.equal(asked(off).length, 0);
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

test('the task name is kept across restarts, without what was asked', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  named(tab, 'Login Fix');
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'W', root: { kind: 'leaf', tabId: tab.id } }]);
  tab.wsId = 'w1';
  saveNow();
  const saved = sentToHost.filter(m => m.type === PAGE.stateSave).at(-1).state.tabs.find((/** @type {any} */ t) => t.id === tab.id);
  assert.deepEqual(saved.taskName, { session: 's1', name: 'Login Fix', from: TASK_NAME_FROM.model });
});
