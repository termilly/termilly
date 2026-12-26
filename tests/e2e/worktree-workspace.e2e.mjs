// @ts-check
// Worktrees decided by the workspace (research/mockups/worktrees-workspace): New workspace takes a folder or a
// repository to clone, and for a repository asks where its agents work and which branch their worktrees start from.
// A workspace of worktrees has a mark on its row and two rows in its menu; an agent's terminal that opens there gets
// its worktree before it starts, the first prompt names the branch, and closing the terminal removes a worktree with
// nothing in it and asks about one that holds work.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/newworkspace.js js/newworkspacepage.js js/newworkspaceform.js css/newworkspace.css js/newworkspacesource.js js/newworkspacerules.js js/workspaceworktrees.js js/worktreeopen.js js/worktreeclose.js js/worktreecloserules.js js/worksinrules.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until } from './gitsteps.mjs';

let app;
let repo;
let cloned = '';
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

/** A screenshot once the page has drawn what was just done. @param {string} name */
const shot = async name => {
  await new Promise(r => setTimeout(r, 400));
  await app.screenshot(name);
};

/** Types into one of the page's fields. @param {string} name @param {string} value */
const type = (name, value) => app.eval((t, name, value) => {
  const input = globalThis.document.querySelector(`.nw-page [name=${name}]`);
  input.value = value;
  input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
}, name, value);

/** What the New workspace page shows; null when it has no form. */
const dialog = () => app.eval(() => {
  const d = globalThis.document.querySelector('.nw-page .ew-page');
  if (!d) return null;
  const shown = (/** @type {string} */ sel) => !!d.querySelector(sel) && !d.querySelector(sel).hidden;
  return {
    source: d.querySelector('[data-source] .on')?.textContent, agents: shown('[data-agents]'), from: shown('[data-from]'), noRepo: shown('[data-no-repo]'), cloning: shown('[data-cloning]'),
    folderRow: shown('[data-for=folder]'), choices: [...d.querySelectorAll('[name=from] option')].map(o => o.textContent),
    name: d.querySelector('[name=name]').value, into: d.querySelector('[name=into]').value, ok: d.querySelector('[data-ok]').textContent,
    error: shown('[data-source-error]') ? d.querySelector('[data-source-error]').textContent : '',
  };
});

/** Clicks a choice of the page by its words. @param {string} label */
const pick = label => app.eval((t, label) => [...globalThis.document.querySelectorAll('.nw-page .seg button')].find(b => b.textContent === label).click(), label);

/** The workspace made from the clone, and the terminals in worktrees there. */
const workspace = () => app.eval(async (t, folder) => {
  const { state } = await t.import('store.js');
  const ws = state.workspaces.find(w => w.cwd === folder);
  if (!ws) return null;
  const tabs = [...state.tabs.values()].filter(x => x.wsId === ws.id && x.worktree);
  return {
    id: ws.id, agentsWorkIn: ws.agentsWorkIn, worktreesFrom: ws.worktreesFrom ?? null,
    mark: globalThis.document.querySelector(`.ws-row[data-ws="${ws.id}"] .ws-wt`)?.title ?? null,
    trees: tabs.map(x => ({ id: x.id, branch: x.worktree.branch, path: x.worktree.path, base: x.worktree.base ?? null, unnamed: !!x.worktree.unnamed, cwd: x.startCwd, agent: !!x.interactive || !!x.agent })),
  };
}, cloned);

/** Opens an agent's terminal in the workspace: the profile that starts the fake Codex. */
const openAgent = () => app.eval(async (t, folder) => {
  const { state } = await t.import('store.js');
  const { agentOfCommand } = await t.import('agentkinds.js');
  const profile = state.profiles.find(p => agentOfCommand(p.startCommand) === 'codex');
  if (!profile) return false;
  (await t.import('panes.js')).newTab({ wsId: state.workspaces.find(w => w.cwd === folder).id, profile: profile.id });
  return true;
}, cloned);

/** Closes the workspace's terminal in a worktree. @param {string} id */
const close = id => app.eval(async (t, id) => {
  const { state } = await t.import('store.js');
  (await t.import('panes.js')).closeTab(state.tabs.get(id));
}, id);

const git = (/** @type {string[]} */ ...args) => repo.git('-C', cloned, ...args);

before(async () => {
  repo = await makeRepo({ files: { 'a.txt': 'one\n' }, branches: ['develop'] });
  cloned = path.join(repo.root, 'copies', 'work');
  app = await startApp({ name: 'worktree-workspace', agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000 } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    (await t.import('newworkspace.js')).openNewWorkspace();
  });
  await app.waitFor('.nw-page .ew-page');
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

/** Whether the dialog has heard the branches of the repository named. */
const branchesIn = async () => (await dialog()).choices.includes('develop');

step('any folder is asked where agents work; a repository also which branch, and any other folder says it is none yet', async () => {
  assert.deepEqual({ source: (await dialog()).source, agents: (await dialog()).agents, ok: (await dialog()).ok }, { source: 'A folder on this computer', agents: true, ok: 'Create workspace' });
  await type('cwd', repo.path);
  await until(branchesIn, 'the branches of a repository');
  assert.equal((await dialog()).from, false, 'the branch is asked only for worktrees');
  await pick('Their own worktree');
  assert.deepEqual({ choices: (await dialog()).choices, from: (await dialog()).from, noRepo: (await dialog()).noRepo }, { choices: ['The branch checked out (main)', 'develop', 'main'], from: true, noRepo: false });
  await shot('worktree-workspace-folder');
  await type('cwd', repo.root);
  await until(async () => (await dialog()).noRepo, 'the note for a folder that is no repository');
  assert.deepEqual({ agents: (await dialog()).agents, from: (await dialog()).from }, { agents: true, from: false });
  await shot('worktree-workspace-no-repo');
});

step('going to a workspace keeps what was typed, with a row in the sidebar to come back; Escape ends the page', async () => {
  const page = () => app.eval(() => {
    const row = globalThis.document.querySelector('.nw-row');
    return { shown: !globalThis.document.querySelector('.nw-page').hidden, row: row ? row.classList.contains('active') : null };
  });
  await type('name', 'billing-service');
  assert.deepEqual(await page(), { shown: true, row: true });
  await app.click('.ws-row[data-ws]');
  await until(async () => (await page()).row === false, 'the row, not marked');
  assert.equal((await page()).shown, false);
  await app.click('.nw-row');
  assert.equal((await page()).shown, true);
  assert.equal((await dialog()).name, 'billing-service');
  await app.eval(() => globalThis.document.querySelector('.nw-page [name=name]').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  await until(async () => (await page()).row === null, 'the row gone');
  assert.equal(await dialog(), null);
  await app.eval(async t => (await t.import('newworkspace.js')).openNewWorkspace());
  await app.waitFor('.nw-page .ew-page');
});

step('Clone from Git names the workspace and the folder after the repository, and lists its branches', async () => {
  await pick('Clone from Git');
  assert.deepEqual({ folderRow: (await dialog()).folderRow, ok: (await dialog()).ok }, { folderRow: false, ok: 'Clone and create' });
  assert.deepEqual({ choices: (await dialog()).choices, from: (await dialog()).from, noRepo: (await dialog()).noRepo }, { choices: ['The default branch'], from: true, noRepo: false });
  await type('url', repo.path);
  await until(branchesIn, 'the branches once the address answered');
  const d = await dialog();
  assert.equal(d.name, 'work');
  assert.match(d.into, /[\\/]work$/);
  assert.deepEqual(d.choices, ['main (the default branch)', 'develop']);
  await shot('worktree-workspace-clone');
});

step('an address that cannot be cloned says why, and makes nothing', async () => {
  await type('url', path.join(repo.root, 'nothing-here'));
  await type('into', cloned);
  await app.click('.nw-page [data-ok]');
  await until(async () => !!(await dialog()).error, 'the reason');
  assert.match((await dialog()).error, /^It could not be cloned: /);
  assert.equal(fs.existsSync(cloned), false);
  assert.equal(await workspace(), null);
});

step('the repository is cloned, and the workspace keeps the choices', async () => {
  await type('url', repo.path);
  await until(branchesIn, 'the branches again');
  await pick('Their own worktree');
  await app.eval(() => {
    const select = globalThis.document.querySelector('.nw-page [name=from]');
    select.value = 'develop';
    select.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
  });
  await app.click('.nw-page [data-ok]');
  await until(async () => !!(await workspace()), 'the workspace');
  assert.equal(fs.existsSync(path.join(cloned, 'a.txt')), true);
  const ws = await workspace();
  assert.deepEqual({ agentsWorkIn: ws.agentsWorkIn, worktreesFrom: ws.worktreesFrom }, { agentsWorkIn: 'worktree', worktreesFrom: 'develop' });
  assert.equal(await dialog(), null);
});

step('its row has the mark before the To do count, and its menu the two rows', async () => {
  await until(async () => !!(await workspace()).mark, 'the mark on the row');
  assert.equal((await workspace()).mark, 'New agents here get a worktree of their own, from develop');
  const rows = await app.eval(async (t, id) => {
    const { wsById } = await t.import('store.js');
    return (await t.import('sidebar.js')).workspaceMenuItems(wsById(id)).filter(i => typeof i !== 'string').map(i => `${i.label}${i.hint && !i.hint.includes('<kbd') ? `: ${i.hint}` : ''}`);
  }, (await workspace()).id);
  assert.deepEqual(rows.slice(rows.indexOf('Start a team run here') + 1, rows.indexOf('Start a team run here') + 3), ['Agents work in', 'Worktrees start from: develop']);
  await shot('worktree-workspace-row');
});

step('an agent’s terminal that opens there starts in a worktree of its own, from the branch named', async () => {
  // The clone's own git name, for the commits made below.
  await git('config', 'user.name', 'Termilly E2E');
  await git('config', 'user.email', 'e2e@example.invalid');
  assert.equal(await openAgent(), true, 'a profile that starts an agent');
  await until(async () => (await workspace()).trees.length === 1, 'the terminal in a worktree');
  const [tree] = (await workspace()).trees;
  assert.deepEqual({ branch: tree.branch, base: tree.base, unnamed: tree.unnamed, cwd: tree.cwd }, { branch: 'agent/task-1', base: 'develop', unnamed: true, cwd: tree.path });
  // From develop, which a fresh clone has only as origin's.
  assert.equal((await git('rev-parse', 'agent/task-1')).trim(), (await git('rev-parse', 'origin/develop')).trim());
  assert.equal(fs.existsSync(path.join(tree.path, 'a.txt')), true);
  await until(async () => (await app.agentCalls()).some(c => c.agent === 'codex' && c.cwd === tree.path), 'the agent started in the worktree');
  await shot('worktree-workspace-open');
});

step('the first prompt names the branch; the folder stays', async () => {
  const [tree] = (await workspace()).trees;
  await app.eval(async (t, id) => {
    const { state } = await t.import('store.js');
    await (await t.import('worktreeopen.js')).nameWorktree(state.tabs.get(id), { event: 'UserPromptSubmit', prompt: 'Fix the login page' });
  }, tree.id);
  const [named] = (await workspace()).trees;
  assert.deepEqual({ branch: named.branch, unnamed: named.unnamed, path: named.path }, { branch: 'agent/fix-the-login-page', unnamed: false, path: tree.path });
  assert.equal((await repo.git('-C', tree.path, 'branch', '--show-current')).trim(), 'agent/fix-the-login-page');
});

step('closed with nothing in it, the worktree and its branch go unasked', async () => {
  const [tree] = (await workspace()).trees;
  await close(tree.id);
  await until(() => !fs.existsSync(tree.path), 'the worktree gone');
  assert.equal((await git('branch', '--list', 'agent/*')).trim(), '');
  assert.equal(await app.eval(() => !!globalThis.document.querySelector('.dialog')), false, 'nothing asked');
});

step('closed with work in it, it is asked about once: kept, then removed', async () => {
  await openAgent();
  await until(async () => (await workspace()).trees.length === 1, 'another terminal in a worktree');
  const [tree] = (await workspace()).trees;
  fs.writeFileSync(path.join(tree.path, 'b.txt'), 'new\n');
  await close(tree.id);
  await app.waitFor('.dialog h3', { text: 'Keep this terminal’s worktree?' });
  assert.match(await app.eval(() => globalThis.document.querySelector('.dialog .dialog-sub').textContent), /^agent\/task-\d+: It has 1 changed file that is not committed\. Removing it deletes them\.$/);
  await shot('worktree-workspace-close');
  await app.click('.dialog [data-ok]');
  await until(() => app.eval(() => !globalThis.document.querySelector('.dialog')), 'the question answered');
  assert.equal(fs.existsSync(path.join(tree.path, 'b.txt')), true, 'kept');
  // A terminal opened in it again, closed: asked again, and removed this time.
  await app.eval(async (t, tree) => {
    const { state } = await t.import('store.js');
    const tab = (await t.import('panes.js')).newTab({ wsId: state.workspaces.find(w => w.cwd === tree.ws).id, cwd: tree.path });
    tab.worktree = { repo: tree.ws, path: tree.path, branch: tree.branch, base: tree.base };
  }, { ...tree, ws: cloned });
  await until(async () => (await workspace()).trees.length === 1, 'a terminal in it again');
  await close((await workspace()).trees[0].id);
  await app.waitFor('.dialog h3', { text: 'Keep this terminal’s worktree?' });
  await app.click('.dialog [data-danger]');
  await until(() => !fs.existsSync(tree.path), 'the worktree gone');
  assert.equal((await git('branch', '--list', 'agent/*')).trim(), '');
});

step('the repository’s set-up command runs in the new worktree before the agent starts there', async () => {
  const before = (await app.agentCalls()).length;
  await app.eval(async (t, repo) => {
    const { state } = await t.import('store.js');
    const { withCommand } = await t.import('worktreesetuprules.js');
    // Beside the worktree, so the worktree itself stays empty.
    (await t.import('preferences.js')).updateSettings('agents', { setupCommands: withCommand(state.settings.agents.setupCommands, repo, 'pwd > ../set-up-ran') });
  }, cloned);
  await openAgent();
  await until(async () => (await workspace()).trees.length === 1, 'a terminal in a worktree');
  const [tree] = (await workspace()).trees;
  const marker = path.join(path.dirname(tree.path), 'set-up-ran');
  await until(() => fs.existsSync(marker), 'the set-up command ran');
  assert.equal(fs.readFileSync(marker, 'utf8').trim(), tree.path);
  await until(async () => (await app.agentCalls()).slice(before).some(c => c.agent === 'codex' && c.cwd === tree.path), 'the agent started there after');
  await shot('worktree-workspace-setup');
  fs.rmSync(marker);
  await close(tree.id);
  await until(() => !fs.existsSync(tree.path), 'the worktree gone');
});
