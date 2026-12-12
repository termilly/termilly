// @ts-check
// Where a new agent works (research/mockups/worktrees, Start A): beside the Termilly view's box, an agent with no
// prompt yet says "This folder" or "Its own worktree"; with a worktree picked, the first prompt makes it (a branch
// named after the prompt), the agent starts there in the terminal's place and gets the prompt.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// A terminal in a worktree says so (See A): the mark and the branch on its row, the branch in its title bar, and the
// window's status bar follows the terminal in use into its worktree.
// A repository's set-up command runs in the new worktree before the agent starts (Set-up): a card in the chat says how
// it stands, and one that fails leaves the call to the user.
// Covers: js/worktreesetup.js js/worktreesetuprules.js src/Termilly.App/WorktreeSetup.cs js/worksin.js js/worksinrules.js js/compact.js js/worktreeplace.js js/worktreeplacerules.js js/windowbar.js src/Termilly.App/Worktrees.cs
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

/**
 * Where the page says the terminal in use works: its row's mark and second line, its title bar's branch, and the
 * window's status bar.
 */
const place = () => app.eval(async t => {
  const doc = globalThis.document;
  const id = (await t.import('panes.js')).focusedTab()?.id;
  const row = doc.querySelector(`.tab-row[data-tab="${id}"]`);
  const text = (/** @type {string} */ sel) => doc.querySelector(sel)?.textContent ?? null;
  const title = doc.querySelector('.pane.focused .pane-worktree');
  return {
    mark: !!row?.querySelector('.wt-mark'), line: text(`.branch-line[data-tab="${id}"]`), title: title && !title.hidden ? title.textContent : null,
    bar: [text('#window-statusbar .sb-worktree'), text('#window-statusbar .sb-branch-name')],
  };
});

/** The set-up card in the chat in use: its words and buttons, or null when there is none. */
const card = () => app.eval(() => {
  const el = globalThis.document.querySelector('.pane.focused .cv-setup');
  const text = (/** @type {string} */ sel) => el?.querySelector(sel)?.textContent ?? '';
  return el ? { state: el.className.replace('cv-setup ', ''), who: text('.cv-setup-who'), job: text('.cv-setup-job'), says: text('.cv-setup-state'), out: text('.cv-setup-out'),
    buttons: [...el.querySelectorAll('button')].map(b => b.textContent) } : null;
});

/** Clicks a button of the set-up card. @param {string} label */
const press = label => app.eval((t, label) => [...globalThis.document.querySelectorAll('.pane.focused .cv-setup button')].find(b => b.textContent === label).click(), label);

/** A new terminal in the repository with Codex in the Termilly view. */
async function newAgent() {
  const before = (await terminals()).map(x => x.id);
  await app.eval(async (t, folder) => { (await t.import('panes.js')).newTab({ cwd: folder }); }, repo.path);
  // The new one has the keyboard, and its shell is at its prompt in the repository.
  await until(async () => !before.includes(await focusedId()), 'the new terminal in use');
  await until(() => app.eval(async (t, folder) => (await t.import('panes.js')).focusedTab()?.cwd === folder, repo.path), 'its shell in the repository');
  await startCodex();
}

/** The set-up command of the repository, as Settings keep it. @param {string} command */
const setCommand = command => app.eval(async (t, folder, command) => {
  const { state } = await t.import('store.js');
  const { withCommand } = await t.import('worktreesetuprules.js');
  (await t.import('preferences.js')).updateSettings('agents', { setupCommands: withCommand(state.settings.agents.setupCommands, folder, command) });
}, repo.path, command);

/** The terminal in use. */
const focusedId = () => app.eval(async t => (await t.import('panes.js')).focusedTab()?.id);

/** Types codex at the shell of the terminal in use, waits for it, and shows it in the Termilly view. */
async function startCodex() {
  const started = async () => (await app.agentCalls()).filter(c => c.agent === 'codex' && c.args?.length > 1).length;
  const before = await started();
  await app.eval(async t => {
    const { focusedTab } = await t.import('panes.js');
    (await t.import('terminals.js')).typeAtPrompt(focusedTab(), 'codex');
  });
  // The shim asks Codex its version first, which the fake answers as an agent would: the agent is the start after it.
  await until(async () => (await started()) > before, 'Codex itself started');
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
  await app.eval(async (t, folder) => {
    const { state, wsById, emit, EVENTS, GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    // The workspace is the repository's, as one opened for it is: the window's bar names its branch.
    /** @type {any} */ (wsById(state.activeId)).cwd = folder;
    emit(EVENTS.workspaces);
  }, repo.path);
  await startCodex();
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('a new agent\'s box says This folder, and a click picks a worktree of its own', async () => {
  await until(async () => (await where())?.text === 'This folder', 'the button');
  await until(async () => (await place()).bar[1] === 'main', 'the window\'s bar on main');
  assert.deepEqual(await place(), { mark: false, line: null, title: null, bar: [null, 'main'] }, 'a terminal in the repository itself says nothing more');
  await app.click('.pane.focused .compact-view:not([hidden]) [data-cv-tool="where"]');
  await app.waitFor('.context-menu:not([hidden]) .menu-row');
  const rows = await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-name')].map(r => r.textContent));
  assert.deepEqual(rows, ['This folder', 'Its own worktree', 'Set-up command']);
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

step('the terminal says where it works: on its row, in its title bar and on the window\'s status bar', async () => {
  await until(async () => (await place()).bar[0] !== null, 'the window\'s bar in the worktree');
  assert.deepEqual(await place(), { mark: true, line: 'fix-the-login-page', title: 'fix-the-login-page', bar: ['worktree of main', 'agent/fix-the-login-page'] });
  // A file the agent would change: the row counts it.
  fs.writeFileSync(path.join(`${repo.path}.worktrees`, 'agent-fix-the-login-page', 'new.txt'), 'x\n');
  // Git is asked again every 15 s while the window is in front (and at once when an agent's hook reports a change).
  await until(async () => (await place()).line === 'fix-the-login-page · 1 changed', 'the change on the row', 30_000);
  await app.screenshot('works-in-row');
});

step('an agent in a worktree only names its branch: nothing to pick', async () => {
  await app.click('.pane.focused .view-btn:not([hidden])');
  await until(() => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].some(r => r.textContent.trim().startsWith('Termilly'))), 'the view menu');
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.trim().startsWith('Termilly')).click());
  await until(async () => (await where())?.fixed === true, 'the button, fixed');
  assert.deepEqual(await where(), { text: 'agent/fix-the-login-page', place: 'worktree', fixed: true });
  await app.screenshot('works-in-branch');
});

step('the workspace starts new agents in a worktree; a second prompt of the same words gets a branch of its own', async () => {
  const count = (await terminals()).length;
  await app.eval(async (t, folder) => {
    const { state, wsById, emit, EVENTS } = await t.import('store.js');
    /** @type {any} */ (wsById(state.activeId)).agentsWorkIn = 'worktree';
    emit(EVENTS.workspaces);
    (await t.import('panes.js')).newTab({ cwd: folder });
  }, repo.path);
  await until(async () => (await terminals()).length === count + 1, 'another terminal');
  await app.waitFor('.pane.focused .xterm');
  await startCodex();
  await until(async () => (await where())?.text === 'Its own worktree', 'the workspace’s choice on the button');
  // The terminal in use is in the repository itself again: the bar is the workspace's, and beside a worktree the agent names its branch.
  await until(async () => (await place()).line === 'main', 'the branch on the row');
  assert.deepEqual(await place(), { mark: false, line: 'main', title: null, bar: [null, 'main'] });
  await sendPrompt('Fix the login page');
  await until(async () => (await terminals()).some(x => x.branch === 'agent/fix-the-login-page-2'), 'the second worktree, numbered');
  assert.ok(fs.existsSync(`${repo.path}.worktrees${path.sep}agent-fix-the-login-page-2`));
});

step('the Works in menu sets the repository\'s set-up command, and it runs in the new worktree before the agent starts', async () => {
  // Room for the chat: the terminals of the steps before go.
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { closeTab } = await t.import('panes.js');
    for (const tab of [...state.tabs.values()].filter(x => x.worktree)) closeTab(tab);
  });
  await newAgent();
  await app.click('.pane.focused .compact-view:not([hidden]) [data-cv-tool="where"]');
  await app.waitFor('.context-menu:not([hidden]) .menu-row');
  const row = () => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].filter(r => r.textContent.includes('Set-up command')).map(r => [r.querySelector('.menu-name').textContent, r.querySelector('.menu-detail').textContent]));
  assert.deepEqual(await row(), [['Set-up command', 'None']]);
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.includes('Set-up command')).click());
  await app.waitFor('dialog [name="command"], .modal [name="command"], [name="command"]');
  await new Promise(r => setTimeout(r, 400));
  await app.screenshot('works-in-setup-dialog');
  await app.eval(() => {
    const field = globalThis.document.querySelector('[name="command"]');
    field.value = 'echo ready > setup-ran.txt';
    field.closest('.modal, dialog, .dialog').querySelector('[data-ok]').click();
  });
  await until(() => app.eval(async (t, folder) => (await t.import('worktreesetup.js')).setupCommand(folder), repo.path), 'the command kept');
  await sendPrompt('Add a readme');
  const folder = path.join(`${repo.path}.worktrees`, 'agent-add-a-readme');
  await until(() => fs.existsSync(path.join(folder, 'setup-ran.txt')), 'the command ran in the worktree');
  await until(async () => (await terminals()).some(x => x.branch === 'agent/add-a-readme'), 'the terminal in the worktree');
  await until(async () => (await keys()).some(e => e.event === 'prompt' && e.text === 'Add a readme'), 'the prompt reached the agent');
});

step('a set-up that fails leaves the call to the user: run it again, or remove the worktree and keep the prompt', async () => {
  await setCommand('echo run >> runs.txt; echo no lockfile 1>&2; exit 3');
  await newAgent();
  const count = (await terminals()).length;
  await sendPrompt('Break the build');
  const folder = path.join(`${repo.path}.worktrees`, 'agent-break-the-build');
  await until(async () => (await card())?.state === 'failed', 'the card, failed');
  assert.deepEqual(await card(), { state: 'failed', who: 'Set-up failed', job: 'echo run >> runs.txt; echo no lockfile 1>&2; exit 3', says: 'exit 3', out: 'no lockfile',
    buttons: ['Start Codex anyway', 'Run it again', 'Remove the worktree'] });
  await app.screenshot('works-in-setup-failed');
  assert.equal((await terminals()).length, count, 'the agent has not started in the worktree');
  await press('Run it again');
  await until(() => fs.readFileSync(path.join(folder, 'runs.txt'), 'utf8').trim().split('\n').length === 2, 'the command ran again');
  await until(async () => (await card())?.state === 'failed', 'the card, failed again');
  await press('Remove the worktree');
  await until(() => !fs.existsSync(folder), 'the worktree gone');
  await until(async () => !(await card()), 'the card gone');
  assert.equal((await repo.git('branch', '--list', 'agent/break-the-build')).trim(), '', 'its branch went with it');
  assert.equal(await app.eval(() => globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-input').value), 'Break the build', 'the prompt is back in the box');
  assert.equal((await where())?.text, 'Its own worktree', 'the box still offers the choice');
});

step('a set-up that runs on can be skipped: the agent starts and gets the prompt', async () => {
  await setCommand('sleep 60');
  await app.click('.pane.focused .compact-view:not([hidden]) .cv-send');
  await until(async () => (await card())?.state === 'running', 'the card, running');
  const running = await card();
  assert.deepEqual([running.who, running.job, running.out, running.buttons], ['Setting up the worktree', 'agent/break-the-build', 'sleep 60', ['Skip the rest', 'Stop']]);
  await new Promise(r => setTimeout(r, 300));
  await app.screenshot('works-in-setup-running');
  await press('Skip the rest');
  await until(async () => (await terminals()).some(x => x.branch === 'agent/break-the-build'), 'the terminal in the worktree');
  await until(async () => (await keys()).some(e => e.event === 'prompt' && e.text === 'Break the build'), 'the prompt reached the agent');
});
