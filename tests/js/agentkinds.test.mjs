// Tests for agentkinds.js: which agent a running program is, and what resumes each one's session.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENTS, agentKind, agentOfProgram, resumableKind } from '../../src/Termilly.Desktop/wwwroot/js/agentkinds.js';
import { UNATTENDED, unattendedProblem, agentCommand, readResult, readsToo, replyIn } from '../../src/Termilly.Desktop/wwwroot/js/agentcli.js';
import { fitPlan, reviewersFor, KNOWN_AGENTS, RUN } from '../../src/Termilly.Desktop/wwwroot/js/todoplan.js';

test('a running program is its agent, with or without .exe and in any case', () => {
  assert.equal(agentOfProgram('codex.exe'), 'codex');
  assert.equal(agentOfProgram('Codex.EXE'), 'codex');
  assert.equal(agentOfProgram('codex'), 'codex');
  assert.equal(agentOfProgram('claude.exe'), 'claude');
  assert.equal(agentOfProgram('claude'), 'claude');
});

test('other programs, and none, are no agent', () => {
  for (const program of ['ssh.exe', 'vim', 'codexx', 'node.exe', '', null, undefined]) {
    assert.equal(agentOfProgram(program), null, String(program));
  }
});

test('each agent resumes its own way, and none named is Claude Code', () => {
  assert.equal(agentKind('codex').resume('abc'), 'codex resume abc');
  assert.equal(agentKind('claude').resume('abc'), 'claude --resume abc');
  assert.equal(agentKind(undefined).name, 'Claude Code');
  assert.equal(agentKind('').name, 'Claude Code');
  assert.equal(resumableKind(undefined), 'claude');
  assert.equal(resumableKind('codex'), 'codex');
});

test('every agent has a name, an icon and a program', () => {
  for (const [id, agent] of Object.entries(AGENTS)) {
    assert.ok(agent.name && agent.short && agent.icon && agent.program, id);
  }
});

test('the agents said to run unattended are those with a module for it', () => {
  assert.deepEqual(Object.keys(AGENTS).filter(kind => AGENTS[kind].unattended), Object.keys(UNATTENDED));
});

test('an agent saved as null runs as Claude Code, as it always did', () => {
  assert.equal(unattendedProblem(null), null);
  assert.equal(agentCommand('Hi', { kind: null, json: true }), agentCommand('Hi', { kind: 'claude', json: true }));
  assert.equal(readResult('{"type":"result","result":"Hi"}', null).reply, 'Hi');
});

test('Copilot and OpenCode are known by their program, and offered only for what they have', () => {
  for (const kind of ['copilot', 'opencode']) {
    assert.equal(agentOfProgram(`${kind}.exe`), kind);
    assert.equal(agentKind(kind).icon, kind);
  }
  // OpenCode's session is named by its records (agentstatus.js): it resumes too.
  assert.equal(resumableKind('opencode'), 'opencode');
  assert.deepEqual([agentKind('opencode').exit, agentKind('copilot').exit], ['/exit', '/exit'], 'both can be put to sleep');
  // Copilot's hooks say its session: it resumes as Claude Code and Codex do.
  assert.equal(resumableKind('copilot'), 'copilot');
  assert.equal(agentKind('copilot').resume?.('7d1e2f30'), 'copilot --resume=7d1e2f30');
  assert.deepEqual([agentKind('copilot').name, agentKind('opencode').name], ['GitHub Copilot', 'OpenCode']);
  // Each starts on a prompt its own way (teamagentwords.js), so To do's Implement offers all four.
  assert.deepEqual([...KNOWN_AGENTS], ['claude', 'codex', 'copilot', 'opencode']);
  // Copilot's hooks take an allow; OpenCode's permission prompts can't be answered for it.
  assert.deepEqual(['claude', 'codex', 'copilot', 'opencode'].map(kind => agentKind(kind).allowsAll), [true, true, true, false]);
});

// An agent with the basics only: what it lacks is left out, never done as Claude Code does it.
const OTHER = 'other';

test('an agent Termilly does not know keeps its own name and supports nothing', () => {
  const other = agentKind(OTHER);
  assert.deepEqual([other.name, other.short, other.program], [OTHER, OTHER, OTHER]);
  assert.deepEqual([other.resume, other.exit, other.usage, other.limits], [null, null, null, null]);
  assert.deepEqual([other.compact, other.suggestsPrompts, other.reprintsOnResize, other.unattended, other.asksUnattended], [false, false, false, false, false]);
  assert.equal(resumableKind(OTHER), null);
});

test('an agent that cannot run unattended never runs as Claude Code', () => {
  assert.throws(() => agentCommand('Hi', { kind: OTHER, json: true }), /can’t run other out of sight/);
  assert.equal(unattendedProblem(OTHER), 'Termilly can’t run other out of sight.');
  assert.equal(readResult('{"type":"result","result":"Hi"}', OTHER), null);
  assert.deepEqual(readsToo(OTHER, '/tmp/files'), []);
});

test('an agent that cannot run unattended does its work in a terminal and reviews nothing', () => {
  const installed = ['claude', OTHER];
  assert.equal(fitPlan({ by: OTHER, run: RUN.silent }, installed).run, RUN.terminal);
  assert.equal(fitPlan({ by: 'claude', run: RUN.silent }, installed).run, RUN.silent);
  assert.deepEqual(fitPlan({ by: 'claude', reviewers: [OTHER] }, installed).reviewers, []);
  assert.deepEqual(reviewersFor('claude', installed), []);
});

test('a kept report has its reply, whichever agent ran', () => {
  assert.equal(replyIn('{"type":"result","result":"From Claude"}'), 'From Claude');
  assert.equal(replyIn('{"type":"item.completed","item":{"type":"agent_message","text":"From Codex"}}'), 'From Codex');
  assert.equal(replyIn('plain output'), null);
});
