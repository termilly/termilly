// Starting a team run from the menus of a To do task, a Markdown page in the Notepad and a GitHub issue (Git window): each
// right-click menu is opened in the app, shot in both themes, and its Start entry clicked through to the start page with
// the thing in the goal. The Files menu is in team-start-files.e2e.mjs (its fixture must live outside /tmp, see there).
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamstartentry.js js/todopanel.js js/notepad.js js/gitactions.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { noTour, clickText, openGit } from './gitsteps.mjs';
import { menuSteps, START, START_FILE, MENU_ROW } from './startmenus.mjs';

let repo;
let app;
let failed = false;
let taskId = '';
const { rightClickText, rows, shoot, startPage, fileNames } = menuSteps(() => app);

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

const issue = number => ({
  number, title: `Issue number ${number}`, state: 'open', labels: [], user: { login: 'rosa' }, comments: 0,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-16T10:00:00Z', html_url: `https://github.com/acme/demo/issues/${number}`,
});
const searchArgs = ['api', '-X', 'GET', 'search/issues', '-f', 'q=repo:acme/demo is:issue is:open', '-f', 'sort=created', '-f', 'order=desc', '-f', 'per_page=50', '-f', 'page=1'];
const scenario = () => [
  { prefix: ['auth', 'token'], response: 'gho_fake' },
  { prefix: ['repo', 'view'], response: { json: { nameWithOwner: 'acme/demo', defaultBranchRef: { name: 'main' }, isPrivate: false } } },
  { prefix: ['api', 'user'], response: 'tester' },
  { args: searchArgs, response: { json: { total_count: 2, items: [issue(7), issue(6)] } } },
  { prefix: ['issue', 'view'], response: { json: { number: 7, title: 'Issue number 7', state: 'OPEN', labels: [], author: { login: 'rosa' }, createdAt: '2026-11-01T10:00:00Z', url: 'https://github.com/acme/demo/issues/7', body: 'Text', comments: [] } } },
  { prefix: ['pr', 'list'], response: { json: [] } },
  { prefix: ['run', 'list'], response: { json: [] } },
];

before(async () => {
  repo = await makeRepo({ files: { 'docs/plan.md': '# Plan\n\nDo it.\n', 'notes.txt': 'n\n' } });
  await repo.git('remote', 'add', 'origin', 'https://github.com/acme/demo.git');
  app = await startApp({ name: 'team-start-menus', folder: repo.path, gh: scenario() });
  await app.waitFor('.pane .xterm');
  await noTour(app);
  // The panels are opened before a start page shows.
  taskId = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const todo = await t.import('todo.js');
    const [made] = todo.addTasks(todo.workspaceList(state.workspaces.find(w => w.id === state.activeId)), [{ text: 'Ship the thing' }]);
    (await t.import('todopanel.js')).toggleTodo();
    return made;
  });
  await app.waitFor('.td-task', { text: 'Ship the thing' });
  await app.eval(async (t, path) => { (await t.import('notepad.js')).openInNotepad(path, () => {}); }, `${repo.path}/docs/plan.md`);
  await app.waitFor('.np-tabs [data-page]', { text: 'plan.md' });
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('a To do task\'s menu has Implement with a team after Implement, and it opens the start page with the task', async () => {
  await rightClickText('.td-task', 'Ship the thing');
  await app.waitFor(MENU_ROW);
  assert.deepEqual((await rows()).filter(row => ['Edit', 'Implement', START].includes(row)), ['Edit', 'Implement', START]);
  await shoot('todo-menu');
  await clickText(app, MENU_ROW, START);
  await app.waitFor('.tm-start');
  const page = await startPage();
  assert.equal(page.row, 1);
  assert.deepEqual(page.draft.tasks, [taskId]);
});

step('a Markdown page in the Notepad has Start team run with this file in its tab menu', async () => {
  await rightClickText('.np-tabs [data-page]', 'plan.md');
  await app.waitFor(MENU_ROW);
  assert.deepEqual((await rows()).slice(0, 2), [START_FILE, 'Copy path']);
  await shoot('notepad-menu');
  await clickText(app, MENU_ROW, START_FILE);
  await app.waitFor('.tm-start');
  assert.deepEqual(fileNames(await startPage()), ['plan.md']);
});

step('a GitHub issue row in the Git window has Open on GitHub, Implement, Implement with a team, Add to To do', async () => {
  await openGit(app);
  await clickText(app, '[data-gw-tab="issues"]', 'Issues');
  await app.waitFor('.gw-list .gw-issue-row', { text: 'Issue number 7' });
  await rightClickText('.gw-list .gw-issue-row', 'Issue number 7');
  await app.waitFor(MENU_ROW);
  assert.deepEqual(await rows(), ['Open on GitHub', 'Implement', START, 'Add to To do']);
  await shoot('issue-menu');
  await clickText(app, MENU_ROW, START);
  await app.waitFor('.tm-start');
  assert.deepEqual((await startPage()).draft.issues, [7]);
});
