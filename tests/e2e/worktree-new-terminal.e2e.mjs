// @ts-check
// A new terminal in a worktree from the + menu (research/mockups/worktree-new-terminal, B), in a workspace whose
// terminals work in its folder: an agent's or shell's row has two worktree buttons there, an agent opens at once in a
// worktree on a placeholder branch, a shell asks its branch first, and the workspace's setting stays as it was. The
// second button lists the branches to start from (research/mockups/worktree-branch-buttons), as the workspace menu's
// Worktrees start from does.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/newworktree.js js/newmenu.js js/branchlist.js js/workspaceworktrees.js js/worktreeopen.js js/worksinrules.js js/listcursor.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until } from './gitsteps.mjs';

let app;
let repo;
let failed = false;

/** @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** The workspace on the repository, and its terminals' worktrees. */
const workspace = () => app.eval(async (t, folder) => {
  const { state } = await t.import('store.js');
  const ws = state.workspaces.find(w => w.cwd === folder);
  if (!ws) return null;
  const tabs = [...state.tabs.values()].filter(x => x.wsId === ws.id);
  return {
    id: ws.id, agentsWorkIn: ws.agentsWorkIn ?? null, count: tabs.length,
    worktreesFrom: ws.worktreesFrom ?? null,
    trees: tabs.filter(x => x.worktree).map(x => ({ profile: x.profile, branch: x.worktree.branch, base: x.worktree.base ?? null, unnamed: !!x.worktree.unnamed, path: x.worktree.path, cwd: x.startCwd })),
  };
}, repo.path);

/** The + menu's rows, by name, with whether each has the branch button. */
const menuRows = () => app.eval(() => [...globalThis.document.querySelectorAll('#profile-items .new-row')]
  .map(r => ({ name: r.querySelector('.menu-label')?.textContent?.trim(), button: !!r.querySelector('[data-worktree]') })));

/** Opens the + menu for the workspace. */
const openMenu = () => app.eval(async (t, folder) => {
  const { state } = await t.import('store.js');
  const ws = state.workspaces.find(w => w.cwd === folder);
  (await t.import('newmenu.js')).openNewMenu(globalThis.document.getElementById('new-button'), ws.id);
}, repo.path);

/** The id of the profile that starts the fake Codex, and of a plain shell. */
const profiles = () => app.eval(async t => {
  const { state, isRemoteProfile } = await t.import('store.js');
  const { agentOfCommand } = await t.import('agentkinds.js');
  const local = state.profiles.filter(p => !isRemoteProfile(p));
  return { agent: local.find(p => agentOfCommand(p.startCommand) === 'codex')?.name, shell: local.find(p => !agentOfCommand(p.startCommand))?.name };
});

/** Clicks a worktree button on the row named: the first (the workspace's branch) or the list's. @param {string} name @param {'here' | 'pick'} [kind] */
const clickButton = (name, kind = 'here') => app.eval((t, name, kind) => {
  const row = [...globalThis.document.querySelectorAll('#profile-items .new-row')].find(r => r.querySelector('.menu-label')?.textContent?.trim() === name);
  row.dispatchEvent(new globalThis.MouseEvent('mousemove', { bubbles: true }));
  row.querySelector(`[data-worktree="${kind}"]`).click();
}, name, kind);

/** The branch list's tabs and rows, once it lists the repository's branches. */
const listShown = async () => {
  await until(async () => app.eval(() => !!globalThis.document.querySelector('.bl-pop .bp-row')), 'the branch list');
  return app.eval(() => ({
    tabs: [...globalThis.document.querySelectorAll('.bl-pop [data-tab]')].map(b => b.textContent),
    rows: [...globalThis.document.querySelectorAll('.bl-pop .bp-row .bp-name')].map(r => r.textContent.trim()),
  }));
};

/** Clicks the row of the branch list named. @param {string} name */
const pickInList = name => app.eval((t, name) => [...globalThis.document.querySelectorAll('.bl-pop .bp-row')].find(r => r.querySelector('.bp-name').textContent.trim() === name).click(), name);

before(async () => {
  repo = await makeRepo({ files: { 'a.txt': 'one\n' }, branches: ['develop'] });
  app = await startApp({ name: 'worktree-new-terminal', agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000 } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async (t, folder) => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    (await t.import('workspaces.js')).createWorkspace({ name: 'shop', cwd: folder });
  }, repo.path);
  await until(async () => app.eval(async (t, folder) => !!(await t.import('gitstatus.js')).repoOf(folder), repo.path), 'the workspace known as a repository');
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('agents and shells of this computer have the branch button; other rows do not', async () => {
  const { agent, shell } = await profiles();
  await openMenu();
  await app.waitFor('#profile-items .new-row');
  const rows = await menuRows();
  assert.equal(rows.find(r => r.name === agent)?.button, true, 'the agent');
  assert.equal(rows.find(r => r.name === shell)?.button, true, 'the shell');
  assert.equal(rows.find(r => r.name === 'Team run')?.button, false);
  await app.screenshot('worktree-new-terminal-menu');
});

step('an agent opens at once in a worktree on a placeholder branch, and the workspace still works in its folder', async () => {
  const { agent } = await profiles();
  await clickButton(agent);
  await until(async () => (await workspace()).trees.length === 1, 'the agent in a worktree');
  const ws = await workspace();
  const [tree] = ws.trees;
  assert.deepEqual({ branch: tree.branch, unnamed: tree.unnamed, cwd: tree.cwd }, { branch: 'agent/task-1', unnamed: true, cwd: tree.path });
  assert.equal(fs.existsSync(path.join(tree.path, 'a.txt')), true);
  assert.equal(ws.agentsWorkIn, null, 'the workspace setting is left alone');
});

step('a shell asks its branch first, then opens in a worktree on it, not named by any prompt', async () => {
  const { shell } = await profiles();
  await openMenu();
  await app.waitFor('#profile-items .new-row');
  await clickButton(shell);
  await app.waitFor('.dialog [name=branch]');
  await app.screenshot('worktree-new-terminal-shell');
  await app.eval(() => {
    const input = globalThis.document.querySelector('.dialog [name=branch]');
    input.value = 'work/try-it';
    input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
  });
  await app.click('.dialog [data-ok]');
  await until(async () => (await workspace()).trees.length === 2, 'the shell in a worktree');
  const tree = (await workspace()).trees.find(x => x.branch === 'work/try-it');
  assert.ok(tree, 'on the branch given');
  assert.equal(tree.unnamed, false);
  assert.equal((await repo.git('-C', tree.path, 'branch', '--show-current')).trim(), 'work/try-it');
});

step('a plain click on a row still opens the terminal in the workspace folder', async () => {
  const { shell } = await profiles();
  const before = await workspace();
  await openMenu();
  await app.waitFor('#profile-items .new-row');
  await app.eval((t, name) => [...globalThis.document.querySelectorAll('#profile-items .new-row')].find(r => r.querySelector('.menu-label')?.textContent?.trim() === name).click(), shell);
  await until(async () => (await workspace()).count === before.count + 1, 'one more terminal');
  assert.equal((await workspace()).trees.length, before.trees.length, 'not in a worktree');
});

step('a branch the repository has already is refused in the card', async () => {
  const { shell } = await profiles();
  await openMenu();
  await app.waitFor('#profile-items .new-row');
  await clickButton(shell);
  await app.waitFor('.dialog [name=branch]');
  await until(async () => app.eval(() => globalThis.document.querySelectorAll('.dialog [name=base] option').length > 1), 'the branches listed');
  await app.eval(() => { globalThis.document.querySelector('.dialog [name=branch]').value = 'main'; });
  await app.click('.dialog [data-ok]');
  await until(async () => app.eval(() => !globalThis.document.querySelector('.dialog [data-error]').hidden), 'the reason');
  assert.equal(await app.eval(() => globalThis.document.querySelector('.dialog [data-error]').textContent), 'main is there already. Pick another name.');
  await app.click('.dialog [data-cancel]');
});

step('Alt+Enter in the find box opens the picked row in a worktree', async () => {
  const { agent } = await profiles();
  const before = (await workspace()).trees.length;
  await openMenu();
  await app.waitFor('#profile-items .new-row');
  await app.eval((t, name) => {
    const input = globalThis.document.getElementById('new-find');
    input.value = name;
    input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
    input.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true }));
  }, agent);
  await until(async () => (await workspace()).trees.length === before + 1, 'one more terminal in a worktree');
});

step('the second button lists the branches, the one checked out first, and opens the agent from the branch picked', async () => {
  const { agent } = await profiles();
  const before = (await workspace()).trees.length;
  await openMenu();
  await app.waitFor('#profile-items .new-row');
  await clickButton(agent, 'pick');
  const shown = await listShown();
  assert.deepEqual(shown.tabs, ['Local', 'Remote']);
  assert.deepEqual(shown.rows.slice(0, 1), ['The branch checked out']);
  assert.ok(shown.rows.includes('develop'), 'a local branch');
  await app.screenshot('worktree-new-terminal-branches');
  await pickInList('develop');
  await until(async () => (await workspace()).trees.length === before + 1, 'one more terminal in a worktree');
  assert.equal((await workspace()).trees.at(-1).base, 'develop');
});

step('the workspace menu picks the branch worktrees start from in the same list, and the first button says so', async () => {
  await app.eval(async (t, folder) => {
    const { state } = await t.import('store.js');
    const ws = state.workspaces.find(w => w.cwd === folder);
    const item = (await t.import('sidebar.js')).workspaceMenuItems(ws).find(i => i.label === 'Worktrees start from');
    item.panel(globalThis.document.getElementById('new-button'), { side: 'right', nested: true, onClose: () => {} });
  }, repo.path);
  await listShown();
  await pickInList('develop');
  await until(async () => (await workspace()).worktreesFrom === 'develop', 'the workspace starts worktrees from develop');
  await openMenu();
  await app.waitFor('#profile-items .new-row');
  const title = await app.eval(() => globalThis.document.querySelector('#profile-items [data-worktree="here"]').title);
  assert.equal(title, 'New worktree from develop (Alt+Enter)');
});
