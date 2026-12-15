// @ts-check
// Agent guides (research/mockups/agent-guides, A): Settings › Agents › Guides lists what Termilly tells the agents it
// starts; a row opens its text, which the user edits for this computer or for the workspace's repository (its
// .termilly/guides file), and Reset gives ours back. An agent in a worktree gets the guides, with where it is,
// in the answer to its hooks, its prompt staying as typed; they go into a worker's prompt before how it reports.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/settings/agentguides.js js/guides.js js/guidesatstart.js js/guiderules.js js/worksin.js js/workers.js src/Termilly.App/RepoGuides.cs src/Termilly.App/AgentGuides.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until } from './gitsteps.mjs';

/** The fake Codex's session. */
const SESSION = 'e2e-guides';
let app;
let repo;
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

/** The Guides group's rows: name and chip. */
const rows = () => app.eval(() => [...globalThis.document.querySelectorAll('#set-body .gd-row')]
  .map(r => `${r.querySelector('.gd-name b').textContent}: ${r.querySelector('.tm-instr-chip').textContent}`));

/** Clicks the first element matching a selector whose text starts with some words. */
const clickText = (selector, words) => until(() => app.eval((t, selector, words) => {
  const el = [...globalThis.document.querySelectorAll(selector)].find(e => e.textContent.trim().startsWith(words));
  el?.click();
  return !!el;
}, selector, words), `${selector} ${words}`);

/** Types into the open guide's text, as the user would. */
const type = text => app.eval((t, text) => {
  const field = globalThis.document.querySelector('#set-body [data-guide-text]');
  field.value = text;
  field.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
}, text);

/** What the fake agents logged of a kind: their prompts, what their hooks printed. @param {string} event */
async function logged(event) {
  try {
    return (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(e => e.event === event);
  } catch { return []; }
}

before(async () => {
  repo = await makeRepo({ files: { 'a.txt': 'one\n' } });
  app = await startApp({ name: 'agent-guides', folder: repo.path, agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000, hooks: SESSION } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async (t, folder) => {
    const { state, wsById, emit, EVENTS, GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    Object.assign(/** @type {any} */ (wsById(state.activeId)), { cwd: folder });
    emit(EVENTS.workspaces);
  }, repo.path);
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('Settings › Agents lists the guides, each saying whose it is', async () => {
  await app.eval(async t => (await t.import('settings.js')).openSettings('agents'));
  await until(async () => (await rows()).length === 4, 'the guides');
  assert.deepEqual(await rows(), ['Every agent: Not used', 'In a worktree: Default', 'Workers: Default', 'Reviewers: Default']);
  await app.screenshot('guides-list');
});

step('the page stays as drawn once it is open: its switches are not made again', async () => {
  const redraws = await app.eval(async () => {
    let count = 0;
    const watch = new globalThis.MutationObserver(() => count++);
    await new Promise(resolve => setTimeout(resolve, 500)); // the repository's guides are in by now
    watch.observe(globalThis.document.getElementById('set-body'), { childList: true });
    await new Promise(resolve => setTimeout(resolve, 1000));
    watch.disconnect();
    return count;
  });
  assert.equal(redraws, 0);
});

step('a guide edited for this computer says Edited, and Reset gives ours back', async () => {
  await clickText('#set-body .gd-row', 'In a worktree');
  await app.waitFor('#set-body [data-guide-text]');
  assert.match(await app.eval(() => globalThis.document.querySelector('#set-body [data-guide-text]').value), /say in a short message what changed/);
  await type('Commit with a one-line message.');
  await until(async () => (await rows()).includes('In a worktree: Edited'), 'the chip says Edited');
  assert.deepEqual(await app.eval(async t => (await t.import('store.js')).state.settings.agents.guides.worktree), { text: 'Commit with a one-line message.', version: 1 });
  await app.screenshot('guide-edited');
  await clickText('#set-body .tm-ed-head [data-guide-reset]', 'Reset to default');
  await until(async () => (await rows()).includes('In a worktree: Default'), 'ours again');
  assert.equal(await app.eval(async t => !('worktree' in (await t.import('store.js')).state.settings.agents.guides)), true, 'ours is not kept as an edit');
});

step('a guide for this repository is its .termilly/guides file', async () => {
  await clickText('#set-body [data-guide-scope]', 'This repository');
  await until(() => app.eval(() => !!globalThis.document.querySelector('#set-body .gd-path')), 'the file it is');
  await type('Commit when you finish. Run the tests first.');
  const file = path.join(repo.path, '.termilly', 'guides', 'worktree.md');
  await until(() => fs.existsSync(file), 'the file written');
  await until(() => fs.readFileSync(file, 'utf8') === 'Commit when you finish. Run the tests first.', 'its text');
  assert.ok((await rows()).includes('In a worktree: This repository'));
});

step('an agent in a worktree gets the repository\'s guide and where it is besides its prompt, which stays as typed', async () => {
  await app.eval(async t => (await t.import('settings/page.js')).closeSettings());
  await app.eval(async t => {
    const { state, wsById, emit, EVENTS } = await t.import('store.js');
    Object.assign(/** @type {any} */ (wsById(state.activeId)), { agentsWorkIn: 'worktree' });
    emit(EVENTS.workspaces);
    const { focusedTab } = await t.import('panes.js');
    (await t.import('terminals.js')).typeAtPrompt(focusedTab(), 'codex');
  });
  await until(async () => (await app.agentCalls()).some(c => c.agent === 'codex' && c.args?.length > 1), 'Codex itself started');
  await app.click('.pane.focused .view-btn:not([hidden])');
  await clickText('.context-menu .menu-row', 'Chat');
  await app.waitFor('.pane.focused .compact-view:not([hidden]) .cv-input:not([readonly])');
  await app.eval(() => {
    const input = globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-input');
    input.value = 'Add a readme';
    input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
    globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-send').click();
  });
  await until(async () => (await logged('hook')).length >= 2, 'the hooks of its first prompt');
  assert.deepEqual((await logged('prompt')).map(e => e.text), ['Add a readme']);
  const [start, prompt] = await logged('hook');
  assert.match(JSON.parse(start.said).hookSpecificOutput.additionalContext, /^Commit when you finish\. Run the tests first\.\n\nYou work in .+, a worktree on branch agent\/add-a-readme\.$/);
  assert.equal(prompt.said, '', 'once a session');
});

step('the Chat view shows the guides folded under the first prompt', async () => {
  await app.click('.pane.focused .view-btn:not([hidden])');
  await clickText('.context-menu .menu-row', 'Chat');
  await until(() => app.eval(async (t, session) => (await t.import('panes.js')).focusedTab().compact?.session === session, SESSION), 'the Chat view on its session');
  const pane = await app.eval(async t => (await t.import('panes.js')).focusedTab().id);
  await app.eval((t, id, session) => t.fromHost('compact:lines', { id, session, reset: true, lines: [
    { key: 'p1', kind: 'prompt', text: 'Add a readme', done: true }, { key: 'r1', kind: 'reply', text: 'Added.', done: true },
    { key: 'p2', kind: 'prompt', text: 'Thanks', done: true },
  ] }), pane, SESSION);
  const heads = () => app.eval(() => [...globalThis.document.querySelectorAll('.pane.focused .cv-guides')].map(e => e.textContent.trim()));
  await until(async () => (await heads()).length === 1, 'one, under the first prompt');
  assert.deepEqual(await heads(), ['Guides']);
  await app.screenshot('chat-guides-folded');
  await app.click('.pane.focused .cv-guides-head');
  await until(async () => (await heads())[0].includes('Run the tests first.'), 'its text');
  await app.screenshot('chat-guides-open');
});

step('an agent started on a prompt of Termilly\'s gets none, the next one in its terminal does', async () => {
  const told = await app.eval(async t => {
    const tab = (await t.import('panes.js')).focusedTab();
    const { callApi } = await t.import('api.js');
    const ask = async session => !!(await callApi('guides', { pane: tab.id, session })).text;
    tab.briefed = true;
    return [await ask('task'), await ask('task'), await ask('mine')];
  });
  assert.deepEqual(told, [false, false, true]);
});

step('a worker gets its guides before how it reports', async () => {
  const started = await app.eval(async t => {
    const { state, runningAgent } = await t.import('store.js');
    const from = [...state.tabs.values()].find(tab => runningAgent(tab) === 'codex' && !tab.worker)?.id;
    try { return await (await t.import('api.js')).callApi('worker_start', { agent: 'claude', name: 'Look', prompt: 'Look around.', from }); } catch (e) { return { error: e.message }; }
  });
  assert.equal(started.error, undefined);
  await until(async () => (await app.agentCalls()).some(c => c.worker && /Look around\./.test(c.prompt ?? '')), 'the worker started');
  const prompt = (await app.agentCalls()).find(c => c.worker && /Look around\./.test(c.prompt ?? '')).prompt;
  assert.match(prompt, /^Look around\.\s+Do only the job you were given\..*\s+You are a worker another agent started in Termilly\./);
});
