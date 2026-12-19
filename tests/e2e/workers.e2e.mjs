// @ts-check
// Workers (research/mockups/worker-path A): an agent starts another on part of its job with start_worker; the worker's
// terminal is hidden, listed right under its starter in the sidebar, with a card in the starter's chat while it's at it;
// its report, its question or the news that it stopped is typed to the starter, and the keyboard stays where it was.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/workers.js js/workerrules.js js/workercards.js js/agenttyping.js js/sidebar.js src/Termilly.Agent/Mcp.Workers.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

let app;
let failed = false;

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

/** A worker method called as the starter's MCP server would; its error message when it's refused. */
const call = (method, args) => app.eval(async (t, method, args) => {
  const { state, runningAgent } = await t.import('store.js');
  const { callApi } = await t.import('api.js');
  const from = [...state.tabs.values()].find(tab => runningAgent(tab) === 'codex' && !tab.worker)?.id;
  try {
    return await callApi(method, { ...args, from });
  } catch (e) {
    return { error: e.message };
  }
}, method, args);

/** The workers: name, state, whether hidden. */
const workers = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].filter(tab => tab.worker).map(tab => ({ id: tab.id, name: tab.name, state: tab.worker.state, hidden: !!tab.setAside }));
});

/** What the fake Codex logged: its screen drawn, its keys, the prompts it was sent. */
async function keys() {
  try {
    return (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
  } catch { return []; }
}

/** The prompts the starter (the fake Codex) was sent. */
const prompts = async () => (await keys()).filter(e => e.event === 'prompt').map(e => e.text);

/** The shown workspace's rows: each terminal's name, with ">" before a worker's. */
const rows = () => app.eval(() => [...globalThis.document.querySelectorAll('.ws-item .tab-tree .tab-row')]
  .map(r => `${r.classList.contains('worker-row') ? '> ' : ''}${r.querySelector('.name').textContent}`));

/** The cards in the starter's chat: who, job, state, and what it asks. */
const cards = () => app.eval(() => [...globalThis.document.querySelectorAll('.cv-worker')]
  .map(c => [...c.querySelectorAll('.cv-worker-who, .cv-worker-job, .cv-worker-state, .cv-worker-says')].map(e => e.textContent).join(' | ')));

before(async () => {
  app = await startApp({ name: 'workers', agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000 } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { state, GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const { typeAtPrompt } = await t.import('terminals.js');
    const tab = [...state.tabs.values()].find(x => x.view?.term);
    tab.name = 'Starter';
    typeAtPrompt(tab, 'codex');
  });
  await until(() => app.eval(async t => {
    const { state, runningAgent } = await t.import('store.js');
    return [...state.tabs.values()].some(tab => runningAgent(tab) === 'codex');
  }), 'the shell recognizes Codex');
  // The shim asks Codex its version first, which the fake answers as an agent would: the starter is the start after it.
  await until(async () => (await app.agentCalls()).some(c => c.agent === 'codex' && c.args?.length > 1), 'Codex itself started');
  await until(async () => (await keys()).filter(e => e.event === 'ready').length === 2, 'Codex drew its screen');
});

after(async () => { await app?.stop({ failed }); });

step('a worker is refused without an agent, a job or a prompt', async () => {
  assert.match((await call('worker_start', { agent: 'gemini', name: 'Review', prompt: 'x' })).error, /agent is claude, codex, copilot or opencode/);
  assert.match((await call('worker_start', { agent: 'claude', name: '', prompt: 'x' })).error, /name/);
  assert.match((await call('worker_start', { agent: 'claude', name: 'Review', prompt: '' })).error, /prompt/);
  assert.deepEqual(await workers(), []);
});

step('a worker starts hidden under its starter, reports, and the starter is woken with it', async () => {
  const focused = () => app.eval(async t => (await t.import('panes.js')).focusedTab()?.name);
  const started = await call('worker_start', { agent: 'claude', name: 'Review the change', prompt: 'Review it.' });
  assert.equal(started.error, undefined);
  assert.match(started.next, /reports back by itself/);
  assert.equal(await focused(), 'Starter', 'the keyboard stays with the starter');
  assert.deepEqual(await rows(), ['Starter', '> Claude · Review the change']);
  await until(async () => (await workers())[0]?.state === 'done', 'the worker reported');
  assert.equal((await workers())[0].hidden, true);
  await until(async () => (await prompts()).some(p => p.includes('reports: All good. Nothing to fix.')), 'the report was typed to the starter');
  const [woken] = await prompts();
  assert.match(woken, /^\[Termilly\] Your worker Claude \(Review the change, terminal \w+\) reports: All good\. Nothing to fix\.$/);
  assert.deepEqual(await cards(), [], 'a worker that reported has no card');
  assert.ok((await app.agentCalls()).some(c => c.worker && /report_back/.test(c.prompt ?? '')), 'the worker was told how to report');
});

step('a worker that asks shows on a card, and goes on when its starter answers', async () => {
  const started = await call('worker_start', { agent: 'claude', name: 'Run the tests', prompt: 'Ask first.' });
  await until(async () => (await workers()).find(w => w.id === started.id)?.state === 'asked', 'the worker asked');
  await until(async () => (await prompts()).some(p => /asks: Tests too\? Answer it with send_to_terminal to terminal/.test(p)), 'the question was typed to the starter');
  // The chat, where the cards are: the fake draws its own screen, so the starter opened in the Native view.
  await app.click('.view-btn:not([hidden])');
  await until(() => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].some(r => r.textContent.trim().startsWith('Chat'))), 'the view menu');
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.trim().startsWith('Chat')).click());
  await until(async () => (await cards()).length === 1, 'its card shows');
  assert.deepEqual(await cards(), ['Claude | Run the tests | Asked Codex | Tests too?']);
  await until(() => app.eval(() => !globalThis.document.querySelector('.context-menu') && globalThis.document.querySelector('.cv-worker').getBoundingClientRect().height > 0), 'the card in sight');
  await new Promise(resolve => setTimeout(resolve, 1500)); // the screen is drawn a moment after the page
  await app.screenshot('worker-asked');
  // The starter answers as it was told to: typed into the worker, which it opened.
  const answered = await call('send', { pane: started.id, text: 'Yes, all of them', enter: true });
  assert.equal(answered.error, undefined);
  await until(async () => (await prompts()).some(p => p.includes('reports: Done, as answered: Yes, all of them')), 'its report after the answer');
  assert.deepEqual(await cards(), []);
});

step('a worker that stops without a report has its starter told', async () => {
  const started = await call('worker_start', { agent: 'codex', name: 'Look around', prompt: 'Say nothing.' });
  assert.equal(started.error, undefined);
  await until(async () => (await workers()).find(w => w.id === started.id)?.state === 'stopped', 'the worker stopped');
  await until(async () => (await prompts()).some(p => /Your worker Codex \(Look around, terminal \w+\) stopped without a report/.test(p)), 'the starter was told');
});

step('a worker whose agent quits before a turn, or is closed with a question open, has its starter told', async () => {
  const told = async job => (await prompts()).some(p => p.includes(`(${job}, terminal`) && p.includes('stopped without a report'));
  const quit = await call('worker_start', { agent: 'claude', name: 'Quit early', prompt: 'Exit at once.' });
  await until(async () => (await workers()).find(w => w.id === quit.id)?.state === 'stopped', 'the worker that quit is stopped');
  await until(() => told('Quit early'), 'the starter was told it quit');
  const asks = await call('worker_start', { agent: 'claude', name: 'Ask and go', prompt: 'Ask first.' });
  await until(async () => (await workers()).find(w => w.id === asks.id)?.state === 'asked', 'the worker asked');
  await app.eval(async (t, id) => {
    const { state } = await t.import('store.js');
    (await t.import('panes.js')).closeTab(state.tabs.get(id));
  }, asks.id);
  await until(() => told('Ask and go'), 'the starter was told it is gone');
});

step('a worker cannot start workers, and a click on its row shows it', async () => {
  const [first] = await workers();
  const refused = await app.eval(async (t, from) => {
    try { return await (await t.import('api.js')).callApi('worker_start', { agent: 'claude', name: 'More', prompt: 'x', from }); } catch (e) { return { error: e.message }; }
  }, first.id);
  assert.match(refused.error, /worker can’t start workers/);
  await app.eval((t, id) => globalThis.document.querySelector(`.tab-row[data-tab="${id}"]`).click(), first.id);
  await until(async () => (await workers()).find(w => w.id === first.id)?.hidden === false, 'the worker shows');
  await app.screenshot('worker-shown');
});
