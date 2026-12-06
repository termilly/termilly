// Start team run in the menus of a To do task, a Markdown file (Files and Notepad) and a GitHub issue (Git window): each
// right-click menu is opened in the app, shot in both themes, and its Start entry clicked through to the start page with
// the thing in the goal. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamstartentry.js js/todopanel.js js/filepanel.js js/notepad.js js/gitactions.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { noTour, clickText, until } from './gitsteps.mjs';

const START = 'Start team run';
const START_FILE = 'Start team run with this file';
const THEMES = ['dark', 'light'];
/** How long a menu's fade takes to finish before it is shot (ms). */
const FADE_MS = 400;
const MENU_ROW = '.context-menu .menu-row';

let repo;
let app;
let failed = false;
let taskId = '';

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

/** Right-clicks the first element matching a selector that has the words, once it shows. @param {string} selector @param {string} text */
const rightClickText = (selector, text) => until(() => app.eval((t, sel, want) => {
  const el = t.$$(sel).find(e => e.textContent.includes(want));
  if (!el) return false;
  el.setAttribute('data-e2e-target', '');
  try { t.contextmenu('[data-e2e-target]'); } finally { el.removeAttribute('data-e2e-target'); }
  return true;
}, selector, text), `${selector} "${text}" to right-click`);

/** The open menu's rows, in order. */
const rows = () => app.eval(t => t.$$('.context-menu:not([hidden]) > .menu-row .menu-label').map(l => l.textContent));

/** Shoots the open menu in each theme (the app is left dark). @param {string} name */
async function shoot(name) {
  for (const theme of THEMES) {
    await app.eval((t, value) => { t.$('html').dataset.theme = value; }, theme);
    await new Promise(resolve => setTimeout(resolve, FADE_MS));
    await app.screenshot(`${name}-${theme}`);
  }
  await app.eval(t => { t.$('html').dataset.theme = 'dark'; });
}

/** What the start page and its draft hold after a click: the workspace shown and what was added to the goal. */
const startPage = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  const form = await t.import('teamstartform.js');
  return { start: state.teamPage?.start ?? null, row: t.$$('#ws-list .run-row.new').length, draft: form.startFormOf(), page: !!t.$('.tm-start') };
});

/** The file names a draft holds. @param {{ draft: { files: string[] } }} page */
const fileNames = page => page.draft.files.map(f => f.split('\\').join('/').split('/').pop());

before(async () => {
  repo = await makeRepo({ files: { 'docs/plan.md': '# Plan\n\nDo it.\n', 'notes.txt': 'n\n' } });
  await repo.git('remote', 'add', 'origin', 'https://github.com/acme/demo.git');
  app = await startApp({ name: 'team-start-menus', folder: repo.path, gh: scenario() });
  await app.waitFor('.pane .xterm');
  await noTour(app);
  // Every panel is opened before a start page shows: Files toggled under one hangs the app at times, with or without these menus.
  taskId = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const todo = await t.import('todo.js');
    const [made] = todo.addTasks(todo.workspaceList(state.workspaces.find(w => w.id === state.activeId)), [{ text: 'Ship the thing' }]);
    (await t.import('todopanel.js')).toggleTodo();
    return made;
  });
  await app.waitFor('.td-task', { text: 'Ship the thing' });
  // The terminal that is in the repository's folder (the other one is at home).
  await app.eval(async (t, folder) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(x => x.view?.term && x.cwd === folder);
    (await t.import('filepanel.js')).toggleFiles(tab);
  }, repo.path);
  await app.waitFor('.files-item', { text: 'notes.txt' });
  await app.eval(async (t, path) => { (await t.import('notepad.js')).openInNotepad(path, () => {}); }, `${repo.path}/docs/plan.md`);
  await app.waitFor('.np-tabs [data-page]', { text: 'plan.md' });
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('a To do task\'s menu has Start team run after Edit, and it opens the start page with the task', async () => {
  await app.waitFor('.td-task', { text: 'Ship the thing' });
  await rightClickText('.td-task', 'Ship the thing');
  await app.waitFor(MENU_ROW);
  assert.deepEqual((await rows()).slice(0, 2), ['Edit', START]);
  await shoot('todo-menu');
  await clickText(app, MENU_ROW, START);
  await app.waitFor('.tm-start');
  const page = await startPage();
  assert.equal(page.row, 1);
  assert.deepEqual(page.draft.tasks, [taskId]);
});

step('a Markdown file in Files has Start team run with this file after Open in Notepad; a text file has none', async () => {
  await rightClickText('.files-item', 'notes.txt');
  await app.waitFor(MENU_ROW);
  assert.ok(!(await rows()).includes(START_FILE), 'a .txt file has no Start entry');
  await app.key('.context-menu', 'Escape');
  await until(() => app.eval(t => !t.$('.context-menu:not([hidden])')), 'the menu to close');
  await clickText(app, '.files-item', 'docs');
  await app.waitFor('.files-item', { text: 'plan.md' });
  await rightClickText('.files-item', 'plan.md');
  await app.waitFor(MENU_ROW);
  assert.deepEqual((await rows()).slice(0, 2), ['Open in Notepad', START_FILE]);
  await shoot('files-menu');
  await clickText(app, MENU_ROW, START_FILE);
  await app.waitFor('.tm-start');
  assert.deepEqual(fileNames(await startPage()), ['plan.md']);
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

step('a GitHub issue row in the Git window has Open on GitHub, Start team run, Add to To do', async () => {
  await app.click('#git-button');
  await app.waitFor('.git-win .gw-list > .cw-row');
  await clickText(app, '[data-gw-tab="issues"]', 'Issues');
  await app.waitFor('.gw-list .gw-issue-row', { text: 'Issue number 7' });
  await rightClickText('.gw-list .gw-issue-row', 'Issue number 7');
  await app.waitFor(MENU_ROW);
  assert.deepEqual(await rows(), ['Open on GitHub', START, 'Add to To do']);
  await shoot('issue-menu');
  await clickText(app, MENU_ROW, START);
  await app.waitFor('.tm-start');
  assert.deepEqual((await startPage()).draft.issues, [7]);
});
