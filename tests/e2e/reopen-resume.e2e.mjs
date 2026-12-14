// @ts-check
// A closed terminal reopened from Recently closed: one whose agent had a conversation resumes it, in the agent's
// folder; a plain shell comes back as it always did, with nothing run in it.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/palette.js js/panes.js js/agentsession.js js/snapshot.js js/closedterminals.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until } from './gitsteps.mjs';

const SESSION = '7c3d2e1f-8a9b-4c0d-9e1f-3b4c5d6e7f80';

/** @param {any} app */
const firstPrompt = app => until(() => app.eval(async t => {
  const { state } = await t.import('./store.js');
  return [...state.tabs.values()].every(tab => !!tab.shellMarks);
}), 'the shells\' first prompt');

/**
 * Closes the only terminal, with an agent session on it or none, then reopens it from Recently closed as its row does.
 * Resolves to what was kept of it.
 * @param {any} app
 * @param {{ session: string, folder: string } | null} agent
 */
const closeAndReopen = (app, agent) => app.eval(async (t, agent) => {
  const { state } = await t.import('./store.js');
  const { closeTab } = await t.import('./panes.js');
  const { reopen } = await t.import('./palette.js');
  const closed = await t.import('./closedterminals.js');
  const tab = [...state.tabs.values()][0];
  if (agent) tab.agent = { state: 'done', session: agent.session, hadTurn: true, kind: 'claude', folder: agent.folder, at: Date.now() };
  closeTab(tab);
  const deadline = Date.now() + 10000;
  let entry = null;
  while (!entry && Date.now() < deadline) {
    entry = closed.closedTerminals().find(e => e.closedAt >= tab.startedAt) ?? null;
    if (!entry) await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!entry) throw new Error('no closed entry');
  closed.closedTerminalUsed(entry.id);
  reopen(entry);
  return { agentSession: entry.agentSession ?? null, agentFolder: entry.agentFolder ?? null };
}, agent);

test('a reopened terminal resumes its agent\'s conversation in the agent\'s folder; a plain one runs nothing', async () => {
  const repo = await makeRepo({ files: { 'a.txt': 'a\n' } });
  const folder = path.join(repo.path, 'sub');
  await mkdir(folder);
  let app, failed = true;
  try {
    app = await startApp({ folder: repo.path, name: 'reopen-resume' });
    await app.waitFor('.xterm');
    await firstPrompt(app);

    // A plain shell: nothing typed into it once it's back.
    assert.deepEqual(await closeAndReopen(app, null), { agentSession: null, agentFolder: null });
    await firstPrompt(app);
    assert.equal((await app.agentCalls()).filter(call => call.agent === 'claude').length, 0, 'nothing started in a plain shell');

    // One with a Claude Code conversation: kept with its entry, and resumed in its folder.
    assert.deepEqual(await closeAndReopen(app, { session: SESSION, folder }), { agentSession: SESSION, agentFolder: folder });
    const call = await until(async () => (await app.agentCalls()).find(c => c.agent === 'claude' && c.args.includes('--resume') && c.args.includes(SESSION)), 'the session resumed');
    assert.ok(call);
    const cwd = await app.eval(async t => [...(await t.import('./store.js')).state.tabs.values()][0]?.cwd ?? null);
    assert.equal(cwd, folder, 'in the agent\'s folder');
    failed = false;
  } finally {
    await app?.stop({ failed });
    await repo.dispose();
  }
});
