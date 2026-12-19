// Many To do tasks implemented with a team at once: each task gets a run, all in the main window (none in a window of
// its own), its run page showing one of them. Both ways in are checked: Active's Implement (every open task shown) and
// Implement in the right-click menu of tasks selected with Ctrl+click and Ctrl+Shift+click. The team's members are
// fake agents (fakes/teammember.mjs). Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/todopanel.js js/todoselect.js js/teamtodo.js js/teamrun.js js/teampage.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';

let app;
let repo;
let failed = false;
const WAIT = { timeoutMs: 60000 };
/** How long one wait in the page may take: less than the test driver gives one evaluation. */
const PAGE_WAIT = { timeoutMs: 30000 };
const PANEL = '.todo-panel';
const CARD = '.td-card';
const TEAM = 'Quick fix';
/** How long the runs are left before they're looked at again, to see no window opens late, in ms. */
const STAY_MS = 3000;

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

/** @param {string} folder @param {string[]} args */
const git = (folder, ...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' }).trim();

/** Waits until a check holds. @template T @param {() => Promise<T>} read @param {(seen: T) => boolean} ok @param {string} what */
async function until(read, ok, what) {
  const end = Date.now() + WAIT.timeoutMs;
  let seen;
  while (Date.now() < end) {
    seen = await read();
    if (seen !== null && seen !== undefined && ok(seen)) return seen;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`${what}: ${JSON.stringify(seen)}`);
}

/**
 * Each run started from To do: whether any window of its own is open (a run's, or the run page's), and whether the
 * main window's run page shows it.
 */
const runsNow = () => app.eval(async t => {
  const { teams } = await t.import('teamstate.js');
  const { isDetached } = await t.import('windows.js');
  const { showsRun } = await t.import('teampage.js');
  const pages = t.$$('.team-page').filter(page => !page.ownerDocument.body.classList.contains('detached-window'));
  const shown = pages.some(page => !page.hidden);
  return teams.runs.filter(run => run.todo).map(run => ({
    id: run.id, task: run.todo.task, name: run.name, ownWindow: isDetached(`teamrun-${run.id}`) || isDetached('teamrun'),
    onMainPage: shown && showsRun(run.id),
  }));
});

/** Adds tasks to the To do of the terminal in front, the one in the repository (a list with a folder); their ids. @param {string[]} texts */
const addTasks = texts => app.eval(async (t, texts) => {
  const todo = await t.import('todo.js');
  return todo.addTasks(todo.listInFront(), texts.map(text => ({ text })));
}, texts);

/** On Implement's card: the team, then Start, then Implement in the question that lists the tasks. */
async function startTeamOnCard() {
  await app.waitFor(`${CARD} [data-card="team"]`, { text: TEAM });
  await app.eval((t, name) => [...t.$$('.td-card [data-card="team"]')].find(b => b.textContent === name).click(), TEAM);
  await app.click(`${CARD} [data-card="start"]`);
  await app.waitFor('.dialog [data-ok]');
  await app.click('.dialog [data-ok]');
}

/**
 * Waits until these tasks each have a run, the main window's run page showing one of them, then checks a moment later
 * that none opened in a window of its own. @param {string[]} tasks
 */
async function expectAttached(tasks) {
  const mine = (/** @type {any[]} */ seen) => seen.filter(r => tasks.includes(r.task));
  const ready = (/** @type {any[]} */ seen) => mine(seen).length === tasks.length && mine(seen).some(r => r.onMainPage);
  await until(runsNow, ready, 'not every task got a run shown in the main window');
  await new Promise(resolve => setTimeout(resolve, STAY_MS));
  const runs = mine(await runsNow());
  assert.equal(new Set(runs.map(r => r.id)).size, tasks.length, 'one run for each task');
  assert.deepEqual(runs.filter(r => r.ownWindow).map(r => r.name), [], 'no run opened in a window of its own');
  assert.equal(runs.filter(r => r.onMainPage).length, 1, 'the main window shows one of the runs');
  await app.screenshot(`attached-${tasks.length}`);
}

before(async () => {
  repo = await mkdtemp(path.join(tmpdir(), 'termilly-team-bulk-'));
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 'T');
  await writeFile(path.join(repo, 'readme.md'), 'hi\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'first');
  app = await startApp({ name: 'todo-team-bulk', folder: repo });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
});

after(async () => {
  await app?.stop({ failed });
  if (!repo) return;
  await rm(repo, { recursive: true, force: true }).catch(() => {});
  await rm(`${repo}.worktrees`, { recursive: true, force: true }).catch(() => {});
});

step('Active\'s Implement with a team opens each task\'s run in the main window', async () => {
  const tasks = await addTasks(['Write the first file', 'Write the second file']);
  await app.eval(async t => (await t.import('todopanel.js')).toggleTodo());
  // Active's buttons show as the pointer is over its header: it's clicked once it's on, as the pointer would.
  const implementAll = `${PANEL} [data-td="implementAll"]`;
  await until(() => app.eval((t, s) => !!t.$(s) && !t.$(s).disabled, implementAll), on => on, 'Active\'s Implement stayed off');
  await app.eval((t, s) => t.$(s).click(), implementAll);
  await startTeamOnCard();
  await expectAttached(tasks);
});

step('Implement in the right-click menu of tasks selected opens their runs in the main window', async () => {
  const tasks = await addTasks(['Write the third file', 'Write the fourth file', 'Write the fifth file']);
  const row = (/** @type {string} */ id) => `${PANEL} .td-task[data-task="${id}"]`;
  await app.waitFor(row(tasks[2]), PAGE_WAIT);
  // The third and the fifth: one Ctrl+click, then Ctrl+Shift+click takes the ones between too; Ctrl+click lets the fourth go.
  await app.click(row(tasks[0]), { ctrl: true });
  await app.click(row(tasks[2]), { ctrl: true, shift: true });
  await app.click(row(tasks[1]), { ctrl: true });
  const picked = [tasks[0], tasks[2]];
  await until(() => app.eval(t => t.$$('.todo-panel .td-task.selected').map(r => r.dataset.task)),
    ids => ids.length === picked.length && picked.every(id => ids.includes(id)), 'the tasks were not selected');
  await app.eval((t, s) => t.contextmenu(s), row(tasks[0]));
  await app.waitFor('.context-menu .menu-row', { text: 'Implement' });
  await app.eval(t => [...t.$$('.context-menu .menu-row')].find(i => i.querySelector('.menu-label')?.textContent === 'Implement').click());
  await startTeamOnCard();
  await expectAttached(picked);
});
