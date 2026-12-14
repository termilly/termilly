// @ts-check
// Settings for agents' worktrees (research/mockups/worktrees, Settings): how their branches are named, and that a
// merged worktree is removed with its branch. The rows are in Settings, Agents, Worktrees.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/worksin.js js/worksinrules.js js/worktreedone.js js/worktree.js js/settings/agents.js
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
let tree = '';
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

/** The prompts the fake Codex was sent. */
async function prompts() {
  try {
    return (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(e => e.event === 'prompt').map(e => e.text);
  } catch { return []; }
}

/** The Chat view of the terminal in use. */
async function termillyView() {
  await app.click('.pane.focused .view-btn:not([hidden])');
  await until(() => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].some(r => r.textContent.trim().startsWith('Chat'))), 'the view menu');
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.trim().startsWith('Chat')).click());
  await app.waitFor('.pane.focused .compact-view:not([hidden]) .cv-input:not([readonly])');
}

/** A file committed in a folder. */
async function commit(folder, file, text, message) {
  fs.writeFileSync(path.join(folder, file), text);
  await repo.git('-C', folder, 'add', file);
  await repo.git('-C', folder, 'commit', '-q', '-m', message);
}

/** The agent's turn ends: the page looks at the worktree again. */
const turnEnds = () => app.eval(async t => {
  const { emit, EVENTS } = await t.import('store.js');
  emit(EVENTS.agent, (await t.import('panes.js')).focusedTab());
});

/** The done card in the chat in use (null when there is none), and the terminal's line in the sidebar. */
const card = () => app.eval(async t => {
  const doc = globalThis.document;
  const el = doc.querySelector('.pane.focused .cv-done');
  const text = (/** @type {string} */ sel) => el?.querySelector(sel)?.textContent ?? '';
  const id = (await t.import('panes.js')).focusedTab()?.id;
  return {
    card: el ? { state: el.className.replace('cv-done ', ''), who: text('.cv-done-who'), job: text('.cv-done-job'), says: text('.cv-done-state'), warn: text('.cv-done-warn'),
      files: [...el.querySelectorAll('.cv-done-files > span')].map(s => s.textContent.trim()), buttons: [...el.querySelectorAll('button')].map(b => b.textContent) } : null,
    line: doc.querySelector(`.branch-line[data-tab="${id}"]`)?.textContent ?? null,
  };
});

/** Clicks a button of the card. @param {string} label */
async function press(label) {
  const button = () => app.eval((t, label) => {
    const b = [...globalThis.document.querySelectorAll('.pane.focused .cv-done button:not([data-done-pick])')].find(x => x.textContent === label);
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }, label);
  await until(button, `the button ${label}`);
}

before(async () => {
  repo = await makeRepo({ files: { 'a.txt': 'one\ntwo\n' } });
  tree = path.join(`${repo.path}.worktrees`, 'alex-add-a-readme');
  app = await startApp({ name: 'worktree-settings', folder: repo.path, agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000 } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async (t, folder) => {
    const { state, wsById, emit, EVENTS, GROUPS } = await t.import('store.js');
    const { updateSettings } = await t.import('preferences.js');
    updateSettings(GROUPS.uiState, { tourSeen: true });
    updateSettings('agents', { branchNames: 'alex/{task}', afterMerge: 'remove-branch' });
    Object.assign(/** @type {any} */ (wsById(state.activeId)), { cwd: folder, agentsWorkIn: 'worktree' });
    emit(EVENTS.workspaces);
    const { focusedTab } = await t.import('panes.js');
    (await t.import('terminals.js')).typeAtPrompt(focusedTab(), 'codex');
  }, repo.path);
  await until(async () => (await app.agentCalls()).some(c => c.agent === 'codex' && c.args?.length > 1), 'Codex itself started');
  await termillyView();
  await app.eval(() => {
    const input = globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-input');
    input.value = 'Add a readme';
    input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
    globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-send').click();
  });
  await until(() => app.eval(async t => (await t.import('panes.js')).focusedTab()?.worktree?.branch === 'alex/add-a-readme'), 'the terminal in the worktree');
  await until(async () => (await prompts()).includes('Add a readme'), 'the prompt reached the agent');
  await termillyView();
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('the branch is named as Settings say, and rows name it without its start', async () => {
  assert.match(await repo.git('branch', '--list', 'alex/add-a-readme'), /alex\/add-a-readme/);
  await until(async () => (await card()).line === 'add-a-readme', 'the row names the branch, short');
});

step('a merge removes the worktree and its branch: the terminal closes, the work is in the repository', async () => {
  await commit(tree, 'README.md', 'Hello\n', 'Add a readme');
  await turnEnds();
  await press('Merge');
  await until(() => fs.existsSync(path.join(repo.path, 'README.md')), 'the file in the repository');
  await until(() => !fs.existsSync(tree), 'the worktree gone');
  await app.waitFor('.toast', { text: 'Merged into main. The worktree is removed.' });
  assert.equal((await repo.git('branch', '--list', 'alex/add-a-readme')).trim(), '', 'its branch went with it');
  assert.equal(await app.eval(async t => [...(await t.import('store.js')).state.tabs.values()].filter(x => x.worktree).length), 0, 'its terminal closed');
});

step('Settings has the rows of where the work goes when an agent is done', async () => {
  await app.eval(async t => (await t.import('settings.js')).openSettings('agents'));
  const row = name => app.eval((t, name) => {
    const el = [...globalThis.document.querySelectorAll('.set-row')].find(r => r.textContent.trim().startsWith(name));
    return el ? { value: el.querySelector('input')?.value ?? el.querySelector('.switch')?.getAttribute('aria-checked') ?? el.querySelector('.seg .active')?.textContent ?? el.querySelector('.dropdown-label')?.textContent, greyed: el.classList.contains('needs-off') } : null;
  }, name);
  await until(async () => (await row('Branch names'))?.value === 'alex/{task}', 'Branch names, as set');
  assert.ok(await row('Worktrees at once'));
  assert.equal((await row('After a merge')).value, 'Remove it and the branch');
  assert.equal((await row('Merge kind')).value, 'Merge');
  assert.equal((await row('When an agent is done, suggest')).value, 'Last used');
  await app.eval(() => globalThis.document.querySelector('[data-setting-text="agents.branchNames"]').scrollIntoView({ block: 'center' }));
  await new Promise(r => setTimeout(r, 600));
  await app.screenshot('settings-worktrees');
});
