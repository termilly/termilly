// @ts-check
// Copilot's permission prompts, end to end through Termilly's hook helper, fed Copilot's own payloads (toolName,
// sessionId) as its plugin would. Copilot asks the hook even for Termilly's own MCP tools, which it may use without
// asking: no card for those, so a question has no Allow row beside it. A command's prompt shows "Allow all from now
// on"; pressed, the next prompt is answered allow by the hook itself, with no card. A question the agent asks with
// notify_user ("May I run it?") still waits for the user: Allow everything answers permissions, never questions.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: src/Termilly.Agent/Agents/CopilotAgent.cs src/Termilly.Agent/HookDecision.cs src/Termilly.App/AgentHooks.cs
// js/alloweverything.js js/allowallbutton.js js/inboxrows.js js/inboxpanel.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const SESSION = randomUUID();
const ALLOW_ALL = 'Allow all from now on';
/** What the hook prints for Copilot when the terminal allows everything (AgentDefinitions.cs CopilotAllow). */
const COPILOT_ALLOW = '{"behavior":"allow"}';
/** How long something is watched that must not happen (ms). */
const NOT_HAPPENING_MS = 1500;
/** Copilot's PermissionRequests, in the order the steps send them. */
const REQUESTS = [
  { toolName: 'termilly/notify_user', toolInput: { title: 'May I run `echo one`?', ui: 'approve' } },
  { toolName: 'powershell', toolInput: { command: 'echo one' } },
  { toolName: 'powershell', toolInput: { command: 'echo two' } },
];

let app;
let failed = false;
const work = path.join(tmpdir(), `termilly-copilot-${process.pid}`);

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** A file of the run's folder. @param {string} name */
const file = name => path.join(work, name);

/** Whether a file is there. @param {string} name */
const exists = name => access(file(name)).then(() => true, () => false);

/**
 * The script the terminal runs: Copilot's session starts, then each request goes to the helper once the test says
 * go, its reply kept. The terminal stays busy between them, as it would with Copilot running.
 */
async function writeScript() {
  await mkdir(work, { recursive: true });
  await writeFile(file('start.json'), JSON.stringify({ session_id: SESSION, source: 'startup', cwd: work }));
  await Promise.all(REQUESTS.map((request, i) => writeFile(file(`request${i}.json`),
    JSON.stringify({ hookName: 'permissionRequest', sessionId: SESSION, cwd: work, permissionSuggestions: [], ...request }))));
  const lines = [`cd '${work}'`, 'termilly-hook hook 1 SessionStart copilot < start.json', 'touch started'];
  REQUESTS.forEach((_, i) => lines.push(`while [ ! -f go${i} ]; do sleep 0.1; done`,
    `termilly-hook hook 1 PermissionRequest copilot < request${i}.json > reply${i}.txt`, `touch done${i}`));
  lines.push('while [ ! -f end ]; do sleep 0.1; done');
  await writeFile(file('hooks.sh'), lines.join('\n') + '\n');
}

/** Sends request i through the helper and returns what it printed for Copilot. @param {number} i */
async function request(i) {
  await writeFile(file(`go${i}`), '');
  await until(() => exists(`done${i}`), `request ${i} answered`);
  return (await readFile(file(`reply${i}.txt`), 'utf8')).trim();
}

/** The terminal as the user sees it: its flag, its agent's state, and the Allow all button on its notification row. */
const shown = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()][0];
  return { on: tab.allowEverything === true, agent: tab.agent?.state ?? null, kind: tab.agent?.kind ?? null,
    allowAll: t.$('.inbox-row[data-pane] .allow-all-btn')?.textContent.trim() ?? null };
});

/** Waits a moment and returns what's shown then: for checks that something didn't happen. */
const shownAfterAMoment = async () => {
  await new Promise(resolve => setTimeout(resolve, NOT_HAPPENING_MS));
  return shown();
};

before(async () => {
  await rm(work, { recursive: true, force: true });
  await writeScript();
  app = await startApp({ name: 'copilot-permissions' });
  await app.waitFor('.xterm');
  await until(() => app.eval(async t => !![...(await t.import('store.js')).state.tabs.values()][0]?.shellMarks), 'the first prompt');
  await app.eval(async (t, script) => {
    const { state } = await t.import('store.js');
    const { send } = await t.import('host.js');
    const { PAGE } = await t.import('protocol.js');
    send(PAGE.input, { id: [...state.tabs.values()][0].id, data: `sh '${script}'\r` });
  }, file('hooks.sh'));
  await until(() => exists('started'), 'Copilot\'s session started');
  await app.click('#inbox-button');
});

after(async () => {
  await writeFile(file('end'), '').catch(() => null);
  await app?.stop({ failed });
  await rm(work, { recursive: true, force: true });
});

step('a PermissionRequest for Termilly\'s own tool shows no card and gets no answer', async () => {
  assert.equal(await request(0), '', 'the helper prints nothing: Copilot goes on as it allows the tool anyway');
  const now = await shownAfterAMoment();
  assert.notEqual(now.agent, 'needs-input');
  assert.equal(now.allowAll, null, 'no Allow row');
});

step('a command\'s PermissionRequest waits, with "Allow all from now on" on its row', async () => {
  assert.equal(await request(1), '', 'not allowed yet: Copilot asks on its screen');
  const now = await until(async () => { const s = await shown(); return s.allowAll ? s : null; }, `"${ALLOW_ALL}" on the row`);
  assert.equal(now.agent, 'needs-input');
  assert.equal(now.kind, 'copilot');
  assert.equal(now.allowAll, ALLOW_ALL);
  await app.screenshot('copilot-allow-all-row');
});

step('"Allow all from now on" turns it on, and the next command is allowed by the hook with no card', async () => {
  await app.click('.inbox-row[data-pane] .allow-all-btn');
  await until(async () => (await shown()).on, 'allows everything');
  assert.equal(await request(2), COPILOT_ALLOW);
  const now = await shownAfterAMoment();
  assert.equal(now.on, true);
  assert.equal(now.allowAll, null, 'no row asks');
});

step('a question asking to run a command still waits for the user while it allows everything', async () => {
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { callApi } = await t.import('api.js');
    const from = [...state.tabs.values()][0].id;
    Promise.resolve(callApi('notify', { id: 'run', ui: 'approve', title: 'May I run `whoami`?', from }))
      .then(answer => { globalThis.__answer = answer; });
  });
  const card = '.inbox-feed .q-card[data-question="q:run"]';
  await app.waitFor(`${card}.waiting`);
  await new Promise(resolve => setTimeout(resolve, NOT_HAPPENING_MS));
  assert.equal(await app.eval(() => globalThis.__answer ?? null), null, 'not answered for the user');
  await app.click(`${card} [data-q="approve"]`);
  assert.deepEqual(await until(() => app.eval(() => globalThis.__answer ?? null), 'the answer'), { approved: true });
});
