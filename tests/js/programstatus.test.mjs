// Tests for programstatus.js and agentstatus.js: the reports (OSC 7501) OpenCode 2.4.6 and GitHub Copilot 1.0.122 sent through
// Termilly's pseudo console, recorded against a stand-in model, and what a terminal makes of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const { readProgramStatus } = await import('../../src/Termilly.Desktop/wwwroot/js/programstatus.js');
const { programReported, programLeft, agentLeft } = await import('../../src/Termilly.Desktop/wwwroot/js/agentstatus.js');
const { runsClaude, runningAgent, activityOf, on, EVENTS, resumeAgentCommand } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');

const base64 = (/** @type {string} */ text) => Buffer.from(text).toString('base64');
const TITLE = `title=${base64('Fix the login page')}`;
const SESSION = 'id=ses_da91c0aefffeiktdkq2EuK5WKh';

/** OpenCode: start, a prompt, a permission asked and given, the end of the turn. */
const OPENCODE_TURN = [
  'state=idle:app=opencode', `state=working:app=opencode:${TITLE}`, `state=working:${SESSION}:app=opencode:${TITLE}`,
  `state=blocked:kind=permission:app=opencode:${TITLE}:msg=${base64('Permission needs input')}`,
  `state=blocked:${SESSION}:kind=permission:app=opencode:${TITLE}:msg=${base64('Permission needs input')}`,
  `state=working:app=opencode:${TITLE}`, `state=working:${SESSION}:app=opencode:${TITLE}`,
  `state=clear:${SESSION}`, 'state=idle:app=opencode',
];
/** Copilot: the same. */
const COPILOT_TURN = [
  'state=idle:app=copilot', 'state=working:app=copilot', 'state=blocked:app=copilot:kind=permission', 'state=working:app=copilot', 'state=done:app=copilot',
];

const terminal = (agent = null) => /** @type {any} */ ({ id: 't', agent, shellMarks: true });
/** The states a terminal goes through, as each report comes in. */
const states = (tab, reports) => reports.map(r => { programReported(tab, r); return tab.agent?.state ?? null; });

test('a report is read by its keys, in any order, with unknown and malformed ones left out', () => {
  assert.deepEqual(readProgramStatus(`app=opencode:new=1:state=blocked:kind=question:Bad=2:nothing:${TITLE}:msg=${base64('Größe?').replace(/=+$/, '')}`),
    { state: 'blocked', id: null, app: 'opencode', message: 'Größe?', title: 'Fix the login page' });
  assert.equal(readProgramStatus('state=idle:state=working')?.state, 'working', 'the last one wins');
  assert.equal(readProgramStatus('state=working:id=build/test')?.id, 'build/test');
  assert.equal(readProgramStatus('state=working:app=a b')?.app, null);
});

test('a report that breaks the rules is left out whole', () => {
  for (const bad of ['?', '', 'app=opencode', 'state=sleeping', 'state=working:id=', 'state=working:id=a//b', `state=working:id=${'a'.repeat(33)}`,
    `state=working:id=${Array(9).fill('a').join('/')}`, 'state=working:msg=a', `state=working:msg=${base64('two\nlines')}`, `state=working:title=${base64('\x9b')}`,
    `state=working:msg=${'A'.repeat(2736)}`, `state=working:title=${'A'.repeat(260)}`, `state=working:${'k'.repeat(17)}=1`, `state=working:x=${'A'.repeat(4096)}`]) {
    assert.equal(readProgramStatus(bad), null, bad.slice(0, 60));
  }
});

test('OpenCode works, asks, works and is done: it says idle after work, never done', () => {
  const tab = terminal();
  assert.deepEqual(states(tab, OPENCODE_TURN), ['idle', 'working', 'working', 'needs-input', 'needs-input', 'working', 'working', 'working', 'done']);
  assert.equal(tab.agentTurns, 1, 'one turn, with the permission in it');
  assert.equal(runningAgent(tab), 'opencode');
  assert.equal(activityOf(tab)?.title, 'OpenCode finished: your turn');
});

test('OpenCode\'s record of its busy session names it: that session resumes', () => {
  sentToHost.length = 0;
  const tab = terminal();
  states(tab, OPENCODE_TURN.slice(0, 2));
  assert.equal(tab.agent.session, undefined, 'no session before its record');
  states(tab, OPENCODE_TURN.slice(2));
  assert.equal(tab.agent.session, 'ses_da91c0aefffeiktdkq2EuK5WKh');
  assert.equal(tab.agent.hadTurn, true);
  assert.equal(tab.agent.state, 'done', 'a session record changes no state');
  assert.equal(resumeAgentCommand(tab.agent.session, 'opencode'), 'opencode --session ses_da91c0aefffeiktdkq2EuK5WKh');
  // The host hears each new state with its session, as it would a hook's (a team member's turns, the status bar), and
  // that it left.
  const told = () => sentToHost.filter(m => m.type === 'agent:reported' && m.id === tab.id).map(m => `${m.state} ${m.session}`);
  assert.deepEqual(told(), ['idle null', 'working null', 'working ses_da91c0aefffeiktdkq2EuK5WKh', 'needs-input ses_da91c0aefffeiktdkq2EuK5WKh',
    'working ses_da91c0aefffeiktdkq2EuK5WKh', 'done ses_da91c0aefffeiktdkq2EuK5WKh']);
  // Its own /new moves it to another session: the host hears the old one was replaced (a team member follows it).
  const replaced = () => sentToHost.filter(m => m.type === 'agent:reported' && m.id === tab.id && m.replaced).map(m => m.session);
  assert.deepEqual(replaced(), ['ses_da91c0aefffeiktdkq2EuK5WKh'], 'the first session heard of');
  states(tab, ['state=working:id=ses_db02c0aefffeiktdkq2EuK5WKz:app=opencode']);
  assert.deepEqual(replaced(), ['ses_da91c0aefffeiktdkq2EuK5WKh', 'ses_db02c0aefffeiktdkq2EuK5WKz']);
  programLeft(tab);
  assert.equal(told().at(-1), 'exited null');
  // A crash: the host saw its program go, with no record of its leaving.
  const crashed = terminal();
  states(crashed, OPENCODE_TURN);
  agentLeft(crashed);
  const crashReports = () => sentToHost.filter(m => m.type === 'agent:reported' && m.id === crashed.id);
  assert.equal(crashReports().at(-1)?.state, 'exited');
  // Started again there in another session: that one replaces the one before the crash (a team member follows it).
  states(crashed, ['state=idle:app=opencode', 'state=working:id=ses_dc03c0aefffeiktdkq2EuK5WKy:app=opencode']);
  assert.equal(crashReports().at(-1)?.replaced, true);
  // Its terminal started over (no word of its leaving), then Claude Code ran there: Claude's leaving isn't OpenCode's.
  crashed.agent = null;
  crashed.agent = { kind: 'claude', state: 'working', source: 'hook' };
  const before = crashReports().length;
  agentLeft(crashed);
  assert.equal(crashReports().length, before);
  sentToHost.length = 0;
  states(terminal(), COPILOT_TURN);
  assert.equal(sentToHost.filter(m => m.type === 'agent:reported').length, 0, 'Copilot\'s hooks tell the host itself');
  states(tab, OPENCODE_TURN);
  states(tab, ['state=working:app=copilot', `state=working:${SESSION}:app=copilot`]);
  assert.equal(tab.agent.session, undefined, 'another agent in the terminal: its session is not OpenCode\'s, and Copilot\'s records name none');
});

test('a session record with a name no resume command can carry is left out', () => {
  const tab = terminal();
  states(tab, ['state=working:app=opencode', 'state=working:id=a.b:app=opencode']);
  assert.equal(tab.agent.session, undefined);
});

test('Copilot works, asks, works and is done', () => {
  const tab = terminal();
  assert.deepEqual(states(tab, COPILOT_TURN), ['idle', 'working', 'needs-input', 'working', 'done']);
  assert.equal(tab.agentTurns, 1);
  assert.deepEqual(states(tab, ['state=working:app=copilot', 'state=idle:app=copilot']), ['working', 'idle'], 'a refused tool ends its turn with no news');
  assert.deepEqual(states(tab, ['state=working:app=copilot', 'state=error:app=copilot']), ['working', 'error']);
  assert.equal(tab.agentTurns, 3);
});

test('the same state said again is no news', () => {
  const tab = terminal();
  let told = 0;
  on(EVENTS.agent, t => { if (t === tab) told++; });
  states(tab, ['state=working:app=copilot', 'state=done:app=copilot', 'state=done:app=copilot']);
  assert.equal(told, 2);
  tab.agent.state = 'idle'; // the user has seen it
  states(tab, ['state=done:app=copilot']);
  assert.equal(tab.agent.state, 'idle');
});

test('an agent with hooks keeps its own state, and other programs have none', () => {
  for (const source of ['hooks', 'poll']) {
    const agent = { state: 'working', source, kind: 'claude', at: 1 };
    const tab = terminal(agent);
    states(tab, [...COPILOT_TURN, 'state=clear']);
    assert.equal(tab.agent, agent);
    programLeft(tab);
    assert.equal(tab.agent, agent);
  }
  for (const app of ['app=claude-code', 'app=claude', 'app=codex', 'app=terraform', 'app=constructor', 'kind=permission']) {
    const tab = terminal();
    states(tab, [`state=blocked:${app}`]);
    assert.equal(tab.agent, null, app);
    assert.equal(tab.agentReports, undefined, app);
  }
});

test('an agent whose leaving nothing would show has no state', () => {
  const tab = terminal();
  tab.shellMarks = false;
  assert.deepEqual(states(tab, ['state=working:app=copilot']), [null]);
  assert.deepEqual(states(tab, ['state=working:app=opencode', 'state=clear']), ['working', null], 'OpenCode says so itself');
  tab.interactive = 'copilot.exe';
  assert.deepEqual(states(tab, ['state=working:app=copilot']), ['working']);
});

test('its first report takes back the dot its start drew', () => {
  const tab = terminal();
  tab.attention = true;
  states(tab, ['state=idle:app=copilot']);
  assert.equal(tab.attention, false);
  tab.attention = true;
  states(tab, ['state=working:app=copilot']);
  assert.equal(tab.attention, true);
});

test('old output shown again reports nothing', () => {
  const tab = terminal();
  tab.replaying = true;
  states(tab, COPILOT_TURN);
  assert.equal(tab.agent, null);
});

test('the state goes when the agent clears it, or leaves', () => {
  const tab = terminal();
  states(tab, ['state=working:app=opencode', 'state=clear']);
  assert.equal(tab.agent, null);
  states(tab, ['state=working:app=copilot']);
  assert.equal(runsClaude(tab), true);
  programLeft(tab);
  assert.equal(tab.agent, null);
  assert.equal(runsClaude(tab), false);
});
