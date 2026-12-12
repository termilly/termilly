// @ts-check
// Where a new agent works (research/mockups/worktrees, Start A): beside the Termilly view's box, an agent with no
// prompt yet says "This folder" or "Its own worktree"; with a worktree picked, the first prompt makes it (a branch
// named after the prompt), the agent starts there in the terminal's place and gets the prompt.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/worksin.js js/worksinrules.js js/compact.js src/Termilly.App/Worktrees.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until } from './gitsteps.mjs';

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

/** What the fake Codex logged: its screen drawn, the prompts it was sent. */
async function keys() {
  try {
    return (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
  } catch { return []; }
}

/** The button beside the box: its words, or null while it's hidden. */
const where = () => app.eval(() => {
  const button = globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) [data-cv-tool="where"]');
  return button && !button.hidden ? { text: button.textContent, place: button.dataset.place, fixed: button.disabled } : null;
});

/** The terminals: where each works. */
const terminals = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].map(tab => ({ id: tab.id, cwd: tab.startCwd, branch: tab.worktree?.branch ?? null }));
});

/** The terminal in use. */
const focusedId = () => app.eval(async t => (await t.import('panes.js')).focusedTab()?.id);

/** Types codex at the shell of the terminal in use, waits for it, and shows it in the Termilly view. @param {number} starts how many times Codex itself has started by then */
async function startCodex(starts) {
  await app.eval(async t => {
    const { focusedTab } = await t.import('panes.js');
    (await t.import('terminals.js')).typeAtPrompt(focusedTab(), 'codex');
  });
  // The shim asks Codex its version first, which the fake answers as an agent would: the agent is the start after it.
  await until(async () => (await app.agentCalls()).filter(c => c.agent === 'codex' && c.args?.length > 1).length === starts, 'Codex itself started');
  await app.click('.pane.focused .view-btn:not([hidden])');
  await until(() => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].some(r => r.textContent.trim().startsWith('Termilly'))), 'the view menu');
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.trim().startsWith('Termilly')).click());
  await app.waitFor('.pane.focused .compact-view:not([hidden]) .cv-input:not([readonly])');
}

/** Types a prompt into the box and sends it. @param {string} text */
const sendPrompt = text => app.eval((t, text) => {
  const input = globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-input');
  input.value = text;
  input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
  globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-send').click();
}, text);

before(async () => {
  repo = await makeRepo({ files: { 'a.txt': 'a\n' } });
  app = await startApp({ name: 'works-in', folder: repo.path, agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000 } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
  });
  await startCodex(1);
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('a new agent\'s box says This folder, and a click picks a worktree of its own', async () => {
  await until(async () => (await where())?.text === 'This folder', 'the button');
  await app.click('.pane.focused .compact-view:not([hidden]) [data-cv-tool="where"]');
  await app.waitFor('.context-menu:not([hidden]) .menu-row');
  const rows = await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-name')].map(r => r.textContent));
  assert.deepEqual(rows, ['This folder', 'Its own worktree']);
  await new Promise(r => setTimeout(r, 400)); // the menu fades in
  await app.screenshot('works-in-menu');
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.includes('Its own worktree')).click());
  await until(async () => (await where())?.place === 'worktree', 'the button on the worktree');
  assert.deepEqual(await where(), { text: 'Its own worktree', place: 'worktree', fixed: false });
});

step('the first prompt makes the worktree, starts the agent there in the terminal\'s place, and is sent to it', async () => {
  const before = await terminals();
  const old = await focusedId();
  await sendPrompt('Fix the login page');
  const folder = `${repo.path}.worktrees${path.sep}agent-fix-the-login-page`;
  await until(() => fs.existsSync(folder), 'the worktree\'s folder');
  await until(async () => (await terminals()).some(x => x.branch === 'agent/fix-the-login-page'), 'the terminal in the worktree');
  const now = await terminals();
  assert.equal(now.length, before.length, 'one terminal for another');
  assert.ok(!now.some(x => x.id === old), 'the terminal it started in is gone');
  assert.equal(now.find(x => x.branch)?.cwd, folder);
  assert.equal(await focusedId(), now.find(x => x.branch)?.id, 'the keyboard is in the new one');
  assert.ok((await repo.git('branch', '--list', 'agent/fix-the-login-page')).includes('agent/fix-the-login-page'));
  await until(async () => (await app.agentCalls()).some(c => c.agent === 'codex' && c.args?.length > 1 && c.cwd === folder), 'Codex started in the worktree');
  await until(async () => (await keys()).some(e => e.event === 'prompt' && e.text === 'Fix the login page'), 'the prompt reached the agent');
});

step('an agent in a worktree only names its branch: nothing to pick', async () => {
  await app.click('.pane.focused .view-btn:not([hidden])');
  await until(() => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].some(r => r.textContent.trim().startsWith('Termilly'))), 'the view menu');
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.trim().startsWith('Termilly')).click());
  await until(async () => (await where())?.fixed === true, 'the button, fixed');
  assert.deepEqual(await where(), { text: 'agent/fix-the-login-page', place: 'worktree', fixed: true });
  await app.screenshot('works-in-branch');
});

step('Settings start new agents in a worktree; a second prompt of the same words gets a branch of its own', async () => {
  const count = (await terminals()).length;
  await app.eval(async (t, folder) => {
    (await t.import('preferences.js')).updateSettings('agents', { workIn: 'worktree' });
    (await t.import('panes.js')).newTab({ cwd: folder });
  }, repo.path);
  await until(async () => (await terminals()).length === count + 1, 'another terminal');
  await app.waitFor('.pane.focused .xterm');
  await startCodex(3);
  await until(async () => (await where())?.text === 'Its own worktree', 'the setting on the button');
  await sendPrompt('Fix the login page');
  await until(async () => (await terminals()).some(x => x.branch === 'agent/fix-the-login-page-2'), 'the second worktree, numbered');
  assert.ok(fs.existsSync(`${repo.path}.worktrees${path.sep}agent-fix-the-login-page-2`));
});
