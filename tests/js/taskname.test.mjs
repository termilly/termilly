// Tests for agent terminals named by their task (src/Termilly.Desktop/wwwroot/js/taskname.js): a session's first prompt's
// first words at once, then after every prompt its agent's name for the session's topic; never over the user's own name.
// Run with: node --test tests/js/taskname.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, tabTitle, nameToKeep, saveNow } = await import(`${js}/store.js`);
const { shortName, firstWords, taskNameReport, taskNameItems, agentTaskName, agentNamedTask } = await import(`${js}/taskname.js`);
const { PAGE, HOST } = await import(`${js}/protocol.js`);
const { receiveFromHost } = await import(`${js}/host.js`);
const { programReported } = await import(`${js}/agentstatus.js`);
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

/** @param {any} tab */
const asked = tab => sentToHost.filter(m => m.type === PAGE.tasknameAsk && m.id === tab.id);
/** The answer to the last question sent for a session. @param {any} tab @param {string} name @param {string} [session] */
const named = (tab, name, session = 's1') => receiveFromHost({ type: HOST.tasknameNamed, id: tab.id, session, name,
  request: asked(tab).filter(m => m.session === session).at(-1)?.request ?? 0 });

beforeEach(() => {
  sentToHost.length = 0;
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell', source: 'local' }]);
  state.settings.agents.nameByTask = true;
});

test('a name is at most five words (or as many as asked), without signs, and not too long', () => {
  assert.equal(shortName('"Fix the Login Bug." now please'), 'Fix the Login Bug now');
  assert.equal(shortName('"Fix Login Bug." now', 3), 'Fix Login Bug');
  assert.equal(shortName('Internationalization Accessibility Improvements'), 'Internationalization Accessibility');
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

test('its agent is asked to name the first prompt, and its name replaces the first words', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab, 's1', 'what would be the release notes for 1.11.0 ? put it in a notepad');
  assert.deepEqual(asked(tab).map(m => [m.agent, m.session, m.name, m.prompts]),
    [[AGENT_KIND.claude, 's1', 'What would be', ['what would be the release notes for 1.11.0 ? put it in a notepad']]]);
  named(tab, 'Release notes for 1.11.0');
  assert.equal(tabTitle(tab), 'Release notes for 1.11.0');
});

test('every prompt asks again, with the session’s prompts so far and its name now, so the name follows the topic', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  named(tab, 'Login memory fix');
  prompted(tab, 's1', 'Now write the tests');
  const { request, ...last } = asked(tab).at(-1);
  assert.deepEqual(last, { type: PAGE.tasknameAsk, id: tab.id, session: 's1', agent: AGENT_KIND.codex,
    name: 'Login memory fix', prompts: [PROMPT, 'Now write the tests'] });
  assert.ok(request > asked(tab)[0].request);
  named(tab, 'Login memory fix and tests');
  assert.equal(tabTitle(tab), 'Login memory fix and tests');
  assert.equal(sentToHost.filter(m => m.type !== PAGE.stateSave && m.type !== PAGE.tasknameAsk).length, 0);
});

test('only the last prompts are sent, each shortened', () => {
  const tab = agentTab(AGENT_KIND.claude);
  for (let i = 1; i <= 8; i++) prompted(tab, 's1', `step ${i} ${'x'.repeat(1000)}`);
  const { prompts } = asked(tab).at(-1);
  assert.equal(prompts.length, 6);
  assert.ok(prompts[0].startsWith('step 3 '));
  assert.ok(prompts.every((/** @type {string} */ p) => p.length === 400));
});

test('an answer to an earlier prompt, after a newer one was sent, changes nothing', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  prompted(tab, 's1', 'Now the release notes');
  receiveFromHost({ type: HOST.tasknameNamed, id: tab.id, session: 's1', name: 'Login memory fix', request: asked(tab)[0].request });
  assert.equal(tabTitle(tab), 'Fix the login');
  named(tab, 'Login fix and release notes');
  assert.equal(tabTitle(tab), 'Login fix and release notes');
});

test('a prompt sent while naming is off makes an answer still on its way late', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  const early = asked(tab)[0].request;
  tab.taskNameOff = true;
  prompted(tab, 's1', 'Now the release notes');
  tab.taskNameOff = undefined;
  receiveFromHost({ type: HOST.tasknameNamed, id: tab.id, session: 's1', name: 'Login memory fix', request: early });
  assert.equal(tabTitle(tab), 'Fix the login');
});

test('prompts aren’t saved, and a terminal that keeps no history sends only its latest', () => {
  const tab = agentTab(AGENT_KIND.claude, { noHistory: true });
  prompted(tab);
  prompted(tab, 's1', 'Now the release notes');
  assert.deepEqual(asked(tab).at(-1).prompts, ['Now the release notes']);
  assert.deepEqual(tab.taskNames, [{ session: 's1', name: 'Fix the login' }]);
});

test('an agent’s name is at most five words', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  named(tab, 'Make the sidebar faster with many terminals open');
  assert.equal(tabTitle(tab), 'Make the sidebar faster with');
});

test('an answer for a session it never asked about, or after a rename, changes nothing', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  named(tab, 'Old session', 's0');
  assert.equal(tabTitle(tab), 'Fix the login');
  assert.equal(tab.taskNames.length, 1);
  const renamed = agentTab(AGENT_KIND.codex);
  prompted(renamed);
  renamed.name = 'Auth work';
  named(renamed, 'Late answer');
  assert.equal(tabTitle(renamed), 'Auth work');
});

test('an agent in WSL or on another computer isn’t asked by this one', () => {
  const tab = agentTab(AGENT_KIND.codex);
  tab.agent.remote = true;
  prompted(tab);
  assert.equal(tabTitle(tab), 'Fix the login');
  assert.equal(asked(tab).length, 0);
});

test('a first prompt with no words to name it still is the one its agent names', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab, 's1', 'please');
  assert.equal(tabTitle(tab), 'Claude Code');
  prompted(tab, 's1', 'Write the tests');
  assert.equal(asked(tab).length, 2);
  named(tab, 'Polite request');
  assert.equal(tabTitle(tab), 'Polite request');
});

test('later prompts leave the first words until the agent answers; a new session is named afresh', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  prompted(tab, 's1', 'Now write the tests');
  assert.equal(tabTitle(tab), 'Fix the login');
  tab.agent.session = 's2';
  assert.equal(tabTitle(tab), 'Claude Code');
  prompted(tab, 's2', 'Write the tests');
  assert.equal(tabTitle(tab), 'Write the tests');
});

test('a session resumed is called by its own name again, and goes on from its own prompts', () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab);
  named(tab, 'Login memory fix');
  prompted(tab, 's2', 'Write the tests');
  prompted(tab, 's1', 'one more thing');
  assert.equal(tabTitle(tab), 'Login memory fix');
  assert.deepEqual(asked(tab).map(m => [m.session, m.name, m.prompts.length]),
    [['s1', 'Fix the login', 1], ['s2', 'Write the tests', 1], ['s1', 'Login memory fix', 2]]);
});

test('a late answer for an earlier session names that session, not the running one', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  prompted(tab, 's2', 'Write the tests');
  named(tab, 'Login memory fix', 's1');
  assert.equal(tabTitle(tab), 'Write the tests');
  tab.agent.session = 's1';
  assert.equal(tabTitle(tab), 'Login memory fix');
});

test('a server’s terminal isn’t named: it’s called after the server', () => {
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell', source: 'local' }, { id: 'srv', name: 'build server', source: 'ssh' }]);
  const ssh = agentTab(AGENT_KIND.codex, { profile: 'srv' });
  prompted(ssh);
  assert.equal(tabTitle(ssh), 'build server');
  assert.equal(asked(ssh).length, 0);
});

test('a name kept from another session isn’t shown', () => {
  const tab = agentTab(AGENT_KIND.codex);
  prompted(tab);
  tab.agent = null;
  tab.interactive = 'codex';
  assert.equal(tabTitle(tab), 'Codex');
});

test('the user’s own name always wins and its agent isn’t asked meanwhile; its prompts still count once it’s cleared', () => {
  const tab = agentTab(AGENT_KIND.codex, { name: 'Auth work' });
  prompted(tab);
  assert.equal(tabTitle(tab), 'Auth work');
  assert.equal(asked(tab).length, 0);
  tab.name = null;
  prompted(tab, 's1', 'Now write the tests');
  assert.equal(tabTitle(tab), 'Fix the login');
  assert.deepEqual(asked(tab).map(m => m.prompts), [[PROMPT, 'Now write the tests']]);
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
  assert.equal(asked(off).length, 0);
  state.settings.agents.nameByTask = false;
  const settingOff = agentTab(AGENT_KIND.codex);
  prompted(settingOff);
  assert.equal(settingOff.taskNames, undefined);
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
  assert.deepEqual(saved.taskNames, [{ session: 's1', name: 'Fix the login' }]);
});

/** OpenCode's report of its busy session, with the title it gave it. @param {string} title */
const openCodeSession = title => `state=working:id=ses_d8c223418ffeXFomkfifdldteP:app=opencode:title=${Buffer.from(title).toString('base64')}`;

test('OpenCode names its sessions itself: its title is the terminal\'s name, with nothing asked', () => {
  const tab = agentTab(AGENT_KIND.openCode, { agent: null, shellMarks: true });
  programReported(tab, 'state=working:app=opencode');
  programReported(tab, openCodeSession('New session - 2026-12-14T09:30:00.000Z'));
  assert.equal(tabTitle(tab), 'OpenCode', 'not named yet');
  programReported(tab, openCodeSession('Fix the login page redirect after sign in'));
  assert.equal(tabTitle(tab), 'Fix the login page redirect');
  assert.equal(asked(tab).length, 0);
});

test('OpenCode\'s title names nothing with naming off, or in a terminal the user named', () => {
  state.settings.agents.nameByTask = false;
  const off = agentTab(AGENT_KIND.openCode, { agent: null, shellMarks: true });
  programReported(off, 'state=working:app=opencode');
  programReported(off, openCodeSession('Fix the login page'));
  assert.equal(tabTitle(off), 'OpenCode');
  state.settings.agents.nameByTask = true;
  const mine = agentTab(AGENT_KIND.openCode, { agent: null, shellMarks: true, name: 'Mine' });
  programReported(mine, 'state=working:app=opencode');
  programReported(mine, openCodeSession('Fix the login page'));
  assert.equal(tabTitle(mine), 'Mine');
});

test('Copilot is named as Claude Code is: its prompt hook reports, its agent is asked', () => {
  const tab = agentTab(AGENT_KIND.copilot);
  prompted(tab);
  assert.equal(tabTitle(tab), 'Fix the login');
  assert.equal(asked(tab).at(-1)?.agent, 'copilot');
});

test('a wait for the agent’s name for a prompt gets it once it comes', async () => {
  const tab = agentTab(AGENT_KIND.claude);
  prompted(tab, 's1', 'image 1 can we add a branch menu');
  const waiting = agentTaskName(tab, 1000);
  named(tab, 'Branch dropdown menu mockup');
  assert.equal(await waiting, 'Branch dropdown menu mockup');
});

test('a wait for the agent’s name ends with none when no one was asked, or no name comes in time', async () => {
  state.settings.agents.nameByTask = false;
  const off = agentTab(AGENT_KIND.claude);
  prompted(off);
  assert.equal(await agentTaskName(off, 1000), null);
  state.settings.agents.nameByTask = true;
  const slow = agentTab(AGENT_KIND.claude);
  prompted(slow);
  const late = agentTaskName(slow, 10);
  mock.timers.tick(10);
  assert.equal(await late, null);
});

test('a session resuming after a restart has its name back from the start, not the agent\'s until it reports in', () => {
  const kept = [{ session: 's1', name: 'Fix the login' }];
  // Still under the resume cover: nothing has reported yet.
  const waiting = agentTab(AGENT_KIND.claude, { agent: undefined, taskNames: kept, resumingSession: 's1', resuming: { session: 's1', kind: AGENT_KIND.claude } });
  assert.equal(tabTitle(waiting), 'Fix the login');
  // Its cover is gone and its program runs, but its hooks haven't named its session yet.
  const running = agentTab(AGENT_KIND.claude, { agent: { source: 'program', kind: AGENT_KIND.claude }, taskNames: kept, resumingSession: 's1' });
  assert.equal(tabTitle(running), 'Fix the login');
  // Nothing resuming and no agent: its shell's name.
  assert.equal(tabTitle(agentTab(AGENT_KIND.claude, { agent: undefined, taskNames: kept, resumingSession: 's1' })), 'PowerShell');
});

test('a new session in a resumed terminal goes by its own name once its agent says which it is', () => {
  const tab = agentTab(AGENT_KIND.claude, { taskNames: [{ session: 's1', name: 'Fix the login' }], resumingSession: 's1' });
  tab.agent.session = 's2';
  assert.equal(tabTitle(tab), 'Claude Code');
});

test('a resume called off before its command went, or given up, leaves no session to name the terminal by', async () => {
  const { startResuming, cancelResume } = await import(`${js}/resuming.js`);
  const { prepareStart } = await import(`${js}/terminals.js`);
  const tab = agentTab(AGENT_KIND.claude, { agent: undefined, taskNames: [{ session: 's1', name: 'Fix the login' }] });
  prepareStart(tab, { resumeSession: 's1', resumeKind: AGENT_KIND.claude });
  startResuming(tab, 's1', AGENT_KIND.claude);
  assert.equal(tab.resumingSession, 's1');
  assert.equal(tabTitle(tab), 'Fix the login');
  cancelResume(tab);
  assert.equal(tab.resumingSession, null);
  assert.equal(tabTitle(tab), 'PowerShell');
});

test('a wait for the agent’s name ends with the one an agent that names its sessions itself gives', async () => {
  const tab = agentTab(AGENT_KIND.opencode);
  prompted(tab, 's1', 'put the icon as an overlay');
  const waiting = agentTaskName(tab, 1000);
  agentNamedTask(tab, 'Icon overlay');
  assert.equal(await waiting, 'Icon overlay');
});
