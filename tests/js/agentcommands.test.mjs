// Pins the whole command line of each agent's unattended runs (js/agentcli.js), in every shell and for every kind of run, as
// they were before each agent got a module of its own: a changed word here can let a read only run change files.
// The commands are in fixtures/agent-commands.json; write them again, on purpose, with UPDATE_FIXTURES=1.
// Run with: node --test tests/js/agentcommands.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { agentCommand, readResult, readsToo } from '../../src/Termilly.Desktop/wwwroot/js/agentcli.js';

const FIXTURE = new URL('./fixtures/agent-commands.json', import.meta.url);
/** A prompt with what shells trip over. */
const PROMPT = 'Fix "this" & 100% of\nit\'s $HOME';
/** Past what goes on a command line (agentInput). */
const LONG = 'x'.repeat(4000);
const SHELLS = [undefined, 'powershell', 'cmd', 'bash', 'wsl'];
const RUNS = {
  reads: {}, changes: { changes: true }, all: { changes: true, all: true }, review: { review: true },
  asks: { changes: true, ask: true }, json: { json: true }, kept: { json: true, keep: true, changes: true },
  resumed: { json: true, keep: true, changes: true, resume: 'abc-123' }, resumedReading: { json: true, resume: 'abc-123' },
  resumedReview: { json: true, review: true, resume: 'abc-123' }, resumedAll: { json: true, changes: true, all: true, resume: 'abc-123' },
  badSession: { json: true, resume: 'a; rm -rf' }, folder: { json: true, reads: '/tmp/files' },
};

const commands = () => Object.fromEntries(['claude', 'codex'].flatMap(kind => SHELLS.flatMap(shell => [
  ...Object.entries(RUNS).map(([name, run]) => [`${kind} ${shell ?? 'none'} ${name}`, agentCommand(PROMPT, { kind, shell, ...run })]),
  [`${kind} ${shell ?? 'none'} long`, agentCommand(LONG, { kind, shell, json: true }).replace(LONG, '<long>')],
])));

test('every agent\'s unattended commands are what they were', () => {
  const now = commands();
  if (process.env.UPDATE_FIXTURES) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 1)}\n`);
  assert.deepEqual(now, JSON.parse(readFileSync(FIXTURE, 'utf8')));
});

test('no agent named is Claude Code: schedules saved before there were others', () => {
  assert.equal(agentCommand(PROMPT, { json: true }), agentCommand(PROMPT, { kind: 'claude', json: true }));
});

test('only Claude Code is told a folder to read besides its own', () => {
  assert.deepEqual(readsToo('claude', '/tmp/files'), ['--add-dir', '/tmp/files']);
  assert.deepEqual(readsToo('codex', '/tmp/files'), []);
  assert.deepEqual(readsToo('claude', null), []);
});

const lines = (...events) => events.map(e => JSON.stringify(e)).join('\n');

test('Codex\'s result is its last message and its session', () => {
  const output = lines({ type: 'thread.started', thread_id: 'th-1' }, { type: 'item.completed', item: { type: 'agent_message', text: 'First' } },
    { type: 'item.completed', item: { type: 'agent_message', text: 'Last' } }, { type: 'turn.completed' });
  assert.deepEqual(readResult(`noise\n${output}`, 'codex'), { reply: 'Last', failed: false, errored: false, why: '', costUsd: null, session: 'th-1', turns: 2 });
});

test('Codex\'s failed turn says why, and no events are nothing to read', () => {
  const failed = readResult(lines({ type: 'turn.failed', error: { message: 'Out of credits' } }), 'codex');
  assert.deepEqual([failed.failed, failed.errored, failed.why], [true, true, 'Out of credits']);
  assert.equal(readResult('codex: command not found', 'codex'), null);
});
