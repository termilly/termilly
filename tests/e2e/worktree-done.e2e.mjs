// @ts-check
// The done card of an agent in a worktree (research/mockups/worktrees, Done A): under the agent's last answer the card
// says what its branch holds, and sends the work on: the changes in the Git window, a merge into the repository's
// branch (with Undo), the agent asked to commit what isn't, a pull request, or the worktree cleaned up.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/worktreedone.js js/worktreedonerules.js js/worktreeplace.js js/worktreereview.js src/Termilly.App/WorktreeWork.cs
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
/** The To do task put in a prompt with {{todo}}. */
let task = '';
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

/** Picks a view of the terminal in use. @param {string} view */
async function pickView(view) {
  await app.click('.pane.focused .view-btn:not([hidden])');
  await until(() => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].some(r => r.textContent.trim().startsWith('Chat'))), 'the view menu');
  await app.eval((t, view) => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.trim().startsWith(view)).click(), view);
}

/** The Chat view of the terminal in use. */
async function termillyView() {
  await pickView('Chat');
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

/** The done card in the chat in use (null when there is none), and what its branch mark in the sidebar says under the branch. */
const card = () => app.eval(async t => {
  const doc = globalThis.document;
  const el = doc.querySelector('.pane.focused .cv-done');
  const text = (/** @type {string} */ sel) => el?.querySelector(sel)?.textContent ?? '';
  const id = (await t.import('panes.js')).focusedTab()?.id;
  return {
    card: el ? { state: el.className.replace('cv-done ', ''), who: text('.cv-done-who'), job: text('.cv-done-job'), says: text('.cv-done-state'), warn: text('.cv-done-warn'),
      note: text('.cv-done-note'), files: [...el.querySelectorAll('.cv-done-files > span')].map(s => s.textContent.trim()),
      ways: [...el.querySelectorAll('.cv-route-title')].map(w => w.textContent.trim()), picked: el.querySelector('.cv-route.on .cv-route-title')?.textContent.trim() ?? '',
      buttons: [...el.querySelectorAll('.cv-done-acts button')].map(b => b.textContent) } : null,
    line: doc.querySelector(`.tab-row[data-tab="${id}"] .wt-mark`)?.getAttribute('title')?.split('\n')[1] ?? null,
  };
});

/** Picks a way in the card's list, by its row's first words. @param {string} title */
async function pickWay(title) {
  const picked = () => app.eval((t, title) => {
    const row = [...globalThis.document.querySelectorAll('.pane.focused .cv-done .cv-route')].find(r => r.querySelector('.cv-route-title')?.textContent.trim().startsWith(title));
    const radio = row?.querySelector('input');
    if (!radio || radio.disabled) return false;
    radio.click();
    return true;
  }, title);
  await until(picked, `the way ${title}`);
}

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
  tree = path.join(`${repo.path}.worktrees`, 'agent-add-a-readme');
  app = await startApp({ name: 'worktree-done', folder: repo.path, agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000 } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async (t, folder) => {
    const { state, wsById, emit, EVENTS, GROUPS } = await t.import('store.js');
    const { updateSettings } = await t.import('preferences.js');
    updateSettings(GROUPS.uiState, { tourSeen: true });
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
  await until(() => app.eval(async t => (await t.import('panes.js')).focusedTab()?.worktree?.branch === 'agent/add-a-readme'), 'the terminal in the worktree');
  await until(async () => (await prompts()).some(p => p === 'Add a readme'), 'the prompt reached the agent');
  await termillyView();
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

/** The To do task the agent is given, done or open. */
const taskDone = () => app.eval(async (t, id) => !!(await t.import('todo.js')).findTask(id)?.task.done, task);

step('no card while the branch holds nothing', async () => {
  await turnEnds();
  await new Promise(r => setTimeout(r, 1000));
  assert.equal((await card()).card, null);
});

step('a turn that ends with commits shows the card: the branch, its files, and where the work can go', async () => {
  await commit(tree, 'README.md', 'Hello\n', 'Add a readme');
  await turnEnds();
  await until(async () => (await card()).card?.state === 'ready', 'the card, ready');
  assert.deepEqual(await card(), {
    card: { state: 'ready', who: 'agent/add-a-readme', job: '1 commit, 1 file · from main', says: 'Ready', warn: '', note: '', files: ['README.md', '+1'],
      ways: ['Merge into main', 'Keep working on this branch', 'Open a pull request', 'Push the branch only', 'Review first', 'Set aside for later'], picked: 'Merge into main',
      buttons: ['See the changes', 'Discard', 'Merge and close', 'Merge'] },
    line: 'Ready · 1 commit',
  });
  await app.screenshot('done-ready');
});

/** The terminal's row in the workspace list, filtered to Needs you: whether it's kept, and has the dot. */
const waitingRow = () => app.eval(async t => {
  const id = (await t.import('panes.js')).focusedTab().id;
  const row = globalThis.document.querySelector(`.tab-row[data-tab="${id}"]`);
  return { kept: !!row, dot: !!row?.querySelector('.activity.needs') };
});
/** Filters the workspace list by state (js/sidebarfilterrules.js SHOW). @param {string} show */
const filterList = show => app.eval(async (t, show) => (await t.import('sidebarfilter.js')).setFilter({ show, kind: 'any' }), show);

step('while the card asks, the workspace list has the Needs you dot on the terminal, and its filter keeps it', async () => {
  // The turn's end as the agent's hooks say it; what was known of the agent comes back after.
  await app.eval(async t => {
    const { emit, EVENTS } = await t.import('store.js');
    const tab = (await t.import('panes.js')).focusedTab();
    const before = tab.agent;
    tab.agent = { state: 'done', source: 'hooks', kind: 'codex', at: Date.now(), unread: false };
    emit(EVENTS.agent, tab);
    tab.agent = before;
  });
  await filterList('needs');
  await until(async () => (await waitingRow()).dot, 'the dot on the row');
  await app.screenshot('done-needs-you');
  // Native doesn't show the card, so nothing asks there.
  await pickView('Native');
  await until(async () => !(await waitingRow()).kept, 'the row gone in Native');
  await termillyView();
  await until(async () => (await waitingRow()).dot, 'the dot back in Chat');
});

step('files that are not committed hold it back: the agent is asked to commit them', async () => {
  fs.writeFileSync(path.join(tree, 'notes.txt'), 'x\n');
  await turnEnds();
  await until(async () => (await card()).card?.state === 'uncommitted', 'the card, with a file not committed');
  const now = (await card()).card;
  assert.equal(now.warn, '1 file is changed and not committed. It stays out of a pull request or a merge.');
  assert.deepEqual(now.buttons, ['See the changes', 'Discard', 'Ask Codex to commit it', 'Merge and close', 'Merge']);
  await app.screenshot('done-uncommitted');
  await press('Ask Codex to commit it');
  await until(async () => (await prompts()).includes('Commit the changes that are not committed yet.'), 'the agent was asked');
  fs.rmSync(path.join(tree, 'notes.txt'));
  await turnEnds();
  await until(async () => (await card()).card?.state === 'ready', 'the card, ready again');
});

step('See the changes opens the Git window on the worktree, with everything on the branch', async () => {
  await press('See the changes');
  await app.waitFor('.git-win .gw-branch', { text: 'agent/add-a-readme' });
  await app.waitFor('.git-win', { text: 'README.md' });
  await new Promise(r => setTimeout(r, 400));
  await app.screenshot('done-git-window');
  await app.eval(async t => (await t.import('gitwindow.js')).closeGitWindow());
});

step('a pull request needs GitHub: without it the card says why', async () => {
  await pickWay('Open a pull request');
  await until(async () => (await card()).card?.buttons.includes('Open a pull request'), 'the button follows the way');
  await press('Open a pull request');
  await app.waitFor('.toast');
  assert.equal((await card()).card.state, 'ready');
});

step('Keep working folds the card to a line, which opens it again', async () => {
  await pickWay('Keep working');
  await press('Keep working');
  await until(async () => (await card()).card?.state === 'resting', 'the card, folded');
  assert.equal((await card()).card.job, '1 commit, not merged');
  // Answered: nothing waits here any more.
  await until(async () => !(await waitingRow()).kept, 'the row gone from Needs you');
  await filterList('all');
  await until(async () => (await waitingRow()).kept, 'the row back in the whole list');
  assert.equal((await waitingRow()).dot, false);
  await app.eval(() => globalThis.document.querySelector('.pane.focused .cv-done-line').click());
  await until(async () => (await card()).card?.state === 'ready', 'the card, open again');
  await pickWay('Merge into');
});

step('Review first starts the reviewer read-only out of sight; the card comes back with its notes', async () => {
  // The fake Codex reviews: the reviewer last picked in this repository (else it'd be another agent than Codex).
  await app.eval(async (t, folder) => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.agents, { finishReviewer: { [folder]: { agent: 'codex', model: '', effort: '' } } });
  }, repo.path);
  await pickWay('Review first');
  assert.equal(await app.eval(() => globalThis.document.querySelector('.pane.focused .cv-done [data-done-pick=reviewer]')?.textContent.trim()), 'Codex');
  await press('Start the review');
  await until(async () => (await card()).card?.says === 'Reviewing', 'the card, reviewing');
  await until(async () => (await app.agentCalls()).some(c => c.agent === 'codex' && c.args?.includes('read-only') && c.args.some(a => a.includes('report_back'))), 'the reviewer started read-only');
  // Its report, as report_back gives it.
  await app.eval(async t => {
    const { state, emit, EVENTS } = await t.import('store.js');
    const reviewer = [...state.tabs.values()].find(x => x.worker?.toCard);
    reviewer.worker = { ...reviewer.worker, state: 'done', report: '1. README.md: no title\nVERDICT: FINDINGS 1' };
    emit(EVENTS.workers, state.tabs.get(reviewer.worker.parent));
  });
  await until(async () => (await card()).card?.says === 'Reviewed', 'the card, reviewed');
  assert.deepEqual((await card()).card.buttons, ['Fix them with', 'Codex', 'Open the review', 'Go on without']);
  await press('Go on without');
  await until(async () => (await card()).card?.state === 'ready', 'the card, ready again');
  await pickWay('Merge into');
});

step('Discard asks first, with the Clean up worktree dialog', async () => {
  await press('Discard');
  await app.waitFor('h3', { text: 'Clean up worktree' });
  await app.eval(() => [...globalThis.document.querySelectorAll('h3')].find(h => h.textContent === 'Clean up worktree').closest('.modal, dialog, .dialog').querySelector('[data-cancel]').click());
  assert.ok(fs.existsSync(tree));
});

step('a task put in a later prompt with {{todo}} stays open until its work is merged', async () => {
  task = await app.eval(async t => {
    const { state, wsById } = await t.import('store.js');
    const { addTasks, workspaceList } = await t.import('todo.js');
    return addTasks(workspaceList(wsById(state.activeId)), [{ text: 'Write the readme', details: 'Say what it does.' }])[0];
  });
  await app.eval(async (t, id) => {
    const input = globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-input');
    input.value = (await t.import('compactsnippets.js')).withTask('Implement {{todo}}', id);
    input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
    globalThis.document.querySelector('.pane.focused .compact-view:not([hidden]) .cv-send').click();
  }, task);
  await until(() => app.eval(async (t, id) => !!(await t.import('panes.js')).focusedTab()?.worktree?.tasks?.includes(id), task), 'the worktree knows its task');
  assert.equal(await taskDone(), false);
});

step('Merge into main brings the work into the repository, and Undo the merge takes it out again', async () => {
  await press('Merge');
  await until(() => fs.existsSync(path.join(repo.path, 'README.md')), 'the file in the repository');
  await until(async () => (await card()).card?.state === 'merged', 'the card, merged');
  assert.deepEqual(await card(), {
    card: { state: 'merged', who: 'Merged into main', job: '1 commit', says: 'Done', warn: '', note: 'Not pushed. main isn’t on origin.', files: [], ways: [], picked: '',
      buttons: ['Keep working', 'Clean up', 'Undo the merge'] },
    line: 'Merged into main',
  });
  assert.equal(await taskDone(), true, 'its task is done with it');
  await app.screenshot('done-merged');
  await press('Undo the merge');
  await until(() => !fs.existsSync(path.join(repo.path, 'README.md')), 'the file out of the repository again');
  await until(async () => (await card()).card?.state === 'ready', 'the card, ready again');
  assert.doesNotMatch(await repo.git('log', '-1', '--format=%s'), /^Merge/, 'the merge commit is gone');
  assert.equal(await taskDone(), false, 'its task is open again');
});

step('a branch that would conflict says so, and offers to ask the agent to update it', async () => {
  await commit(tree, 'a.txt', 'one\nTWO there\n', 'There');
  await commit(repo.path, 'a.txt', 'one\nTWO here\n', 'Here');
  await turnEnds();
  await until(async () => (await card()).card?.state === 'conflicts', 'the card, with conflicts');
  const now = (await card()).card;
  assert.equal(now.warn, '1 file would conflict with main: a.txt');
  assert.equal(now.says, 'Conflicts');
  assert.deepEqual(now.buttons, ['See the changes', 'Discard', 'Ask Codex to update the branch']);
  await press('Ask Codex to update the branch');
  await until(async () => (await prompts()).includes('Merge the latest main into this branch and resolve the conflicts.'), 'the agent was asked');
});

step('Set aside closes the terminal and keeps the worktree; the workspace menu opens it again', async () => {
  await pickWay('Set aside');
  await press('Set aside');
  await until(() => app.eval(async t => ![...(await t.import('store.js')).state.tabs.values()].some(x => x.worktree?.branch === 'agent/add-a-readme')), 'the terminal closed');
  assert.ok(fs.existsSync(tree), 'the worktree stays');
  const rows = await app.eval(async t => {
    const { state, wsById } = await t.import('store.js');
    return (await t.import('sidebar.js')).workspaceMenuItems(wsById(state.activeId)).filter(r => r.label === 'Set aside' || r.label === 'add-a-readme').map(r => r.label);
  });
  assert.deepEqual(rows, ['Set aside', 'add-a-readme']);
  await app.eval(async t => {
    const { state, wsById } = await t.import('store.js');
    (await t.import('sidebar.js')).workspaceMenuItems(wsById(state.activeId)).find(r => r.label === 'add-a-readme').action();
  });
  await until(() => app.eval(async t => [...(await t.import('store.js')).state.tabs.values()].some(x => x.worktree?.branch === 'agent/add-a-readme' && x.cwd)), 'a terminal in the worktree again');
  assert.deepEqual(await app.eval(async t => [...(await t.import('store.js')).state.tabs.values()].find(x => x.worktree?.branch === 'agent/add-a-readme').worktree.tasks), [task], 'it is still for its task');
});
