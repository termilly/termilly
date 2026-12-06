// The four menus that start a team run, asked for through the panels' own menu builders (Files itemMenu, To do taskMenuEntries,
// the Notepad's pageMenu, the Git window's issueRowEntries): where the entry shows, in what order, what else stays in the
// menu, and the workspace and prefill that reach the start page.
// Run with: node --test tests/js/teamstartmenus.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, EVENTS } = await import(`${js}store.js`);
const { START_LABEL, START_FILE_LABEL } = await import(`${js}teamstartentry.js`);
const { itemMenu } = await import(`${js}filepanel.js`);
const { taskMenuEntries, initTodo } = await import(`${js}todopanel.js`);
const { pageMenu } = await import(`${js}notepad.js`);
const { issueRowEntries } = await import(`${js}gitactions.js`);
const { gw } = await import(`${js}gitwindowstate.js`);
const { PAGE } = await import(`${js}protocol.js`);
const { SEPARATOR } = await import(`${js}popups.js`);
await import(`${js}teampage.js`);
const { startFormOf } = await import(`${js}teamstartform.js`);

const asked = [];
on(EVENTS.startRun, detail => asked.push(detail));
const labels = entries => entries.filter(e => e !== SEPARATOR).map(e => e.label);
const entryOf = (entries, label) => entries.find(e => e.label === label);
/** Picks an entry: what it asked the start page for. */
const pick = (entries, label) => {
  asked.length = 0;
  entryOf(entries, label).action();
  return asked.splice(0);
};
/** Clicks an entry through the page's own handler: the workspace's New team run row and the form it opened. */
const clickThrough = (entries, label) => {
  state.teamPage = null;
  entryOf(entries, label).action();
  return { row: state.teamPage?.start, form: startFormOf() };
};

state.workspaces = [{ id: 'A', name: 'A', cwd: 'D:/a' }, { id: 'B', name: 'B', cwd: 'D:/b' }];
state.activeId = 'B';

// ---- Files ----
const fileRow = path => ({ path, dir: path.slice(0, path.lastIndexOf('/')), entry: { name: path.split('/').pop(), isDirectory: false } });
const filesView = (over = {}) => ({ server: null, open: new Set(), tab: { id: 'tab1', wsId: 'A', pcFiles: null, cwd: 'D:/a' }, ...over });

test('Files: a .md file offers Start team run with this file, right after Open in Notepad, in the files tab\'s workspace', () => {
  const menu = itemMenu(filesView(), fileRow('D:/a/docs/plan.md'));
  const names = labels(menu);
  assert.deepEqual(names.slice(0, 4), ['Open in Notepad', START_FILE_LABEL, 'Preview', 'Open in its app']);
  assert.deepEqual(pick(menu, START_FILE_LABEL), [{ workspace: 'A', prefill: { files: ['D:/a/docs/plan.md'] } }]);
  const { row, form } = clickThrough(menu, START_FILE_LABEL);
  assert.deepEqual([row, form.ws, form.files], ['A', 'A', ['D:/a/docs/plan.md']]);
});

test('Files: other files, folders, servers and another PC\'s files have no Start entry, and keep their other entries', () => {
  assert.ok(!labels(itemMenu(filesView(), fileRow('D:/a/x.txt'))).includes(START_FILE_LABEL));
  assert.ok(!labels(itemMenu(filesView({ server: 'host' }), fileRow('/a/plan.md'))).includes(START_FILE_LABEL));
  assert.ok(!labels(itemMenu(filesView({ tab: { id: 'tab1', wsId: 'A', pcFiles: { cwd: 'C:/their', place: 'Other PC' }, cwd: 'D:/a' } }), fileRow('D:/a/plan.md'))).includes(START_FILE_LABEL));
  const folder = itemMenu(filesView(), { path: 'D:/a/docs', dir: 'D:/a', entry: { name: 'docs', isDirectory: true } });
  assert.ok(!labels(folder).includes(START_FILE_LABEL));
  assert.ok(labels(itemMenu(filesView(), fileRow('D:/a/x.txt'))).includes('Preview'));
});

// ---- To do ----
const task = { id: 't1', text: 'Do it', done: false };
const near = {};

test('To do: Start team run follows Edit and opens the start page with the task in the list\'s workspace', () => {
  state.workspaces[0].tasks = [task];
  state.todo = { list: { kind: 'workspace', id: 'A' }, lists: {} };
  initTodo();
  const menu = taskMenuEntries(task, near);
  const names = labels(menu);
  assert.deepEqual(names.slice(0, 2), ['Edit', START_LABEL]);
  for (const kept of ['Move to', 'Delete']) assert.ok(names.includes(kept), kept);
  assert.deepEqual(pick(menu, START_LABEL), [{ workspace: 'A', prefill: { tasks: ['t1'] } }]);
  const { row, form } = clickThrough(menu, START_LABEL);
  assert.deepEqual([row, form.ws, form.tasks], ['A', 'A', ['t1']]);
});

test('To do: a finished task has no Start team run, and keeps its other entries', () => {
  const names = labels(taskMenuEntries({ ...task, done: true }, near));
  assert.ok(!names.includes(START_LABEL));
  assert.deepEqual(names.slice(0, 1), ['Edit']);
  assert.ok(names.includes('Move to'));
});

// ---- Notepad ----
test('Notepad: a .md page offers Start team run with this file in the workspace holding it, not the one in front', () => {
  const menu = pageMenu({ id: 'p', name: 'plan.md', path: 'D:/a/docs/plan.md' });
  assert.deepEqual(labels(menu), [START_FILE_LABEL, 'Copy path']);
  assert.deepEqual(pick(menu, START_FILE_LABEL), [{ workspace: 'A', prefill: { files: ['D:/a/docs/plan.md'] } }]);
  const { row, form } = clickThrough(menu, START_FILE_LABEL);
  assert.deepEqual([row, form.ws, form.files], ['A', 'A', ['D:/a/docs/plan.md']]);
});

test('Notepad: a file in no workspace goes to the one in front; an unsaved or non-.md page has no Start entry', () => {
  assert.deepEqual(pick(pageMenu({ id: 'p', name: 'x.md', path: 'E:/elsewhere/x.md' }), START_FILE_LABEL), [{ workspace: 'B', prefill: { files: ['E:/elsewhere/x.md'] } }]);
  assert.deepEqual(labels(pageMenu({ id: 'p', name: 'Page 1', path: null })), ['Copy path']);
  assert.deepEqual(labels(pageMenu({ id: 'p', name: 'a.txt', path: 'D:/a/a.txt' })), ['Copy path']);
});

// ---- Git issues ----
const issue = { number: 7, title: 'Bug', url: 'https://github.com/o/r/issues/7', labels: [], comments: 0 };
const issuesIn = (root, repo) => {
  gw.repo = { root, branch: 'main' };
  gw.github = { repo, defaultBranch: 'main' };
  return issueRowEntries(issue);
};

test('Git issues: Open on GitHub, Start team run, Add to To do, the team run in the workspace of the repository', () => {
  const menu = issuesIn('D:/a', 'o/r');
  assert.deepEqual(labels(menu), ['Open on GitHub', START_LABEL, 'Add to To do']);
  assert.deepEqual(pick(menu, START_LABEL), [{ workspace: 'A', prefill: { issues: [issue], folder: 'D:/a' } }]);
});

test('Git issues: the same number in two repositories is looked up in the repository it was clicked in', () => {
  const first = clickThrough(issuesIn('D:/a', 'o/r'), START_LABEL);
  assert.deepEqual([first.row, first.form.ws, first.form.folder, first.form.issues], ['A', 'A', 'D:/a', [7]]);
  const second = clickThrough(issuesIn('D:/b', 'o/other'), START_LABEL);
  assert.deepEqual([second.row, second.form.ws, second.form.folder, second.form.issues], ['B', 'B', 'D:/b', [7]]);
});

test('Git issues: Open on GitHub still opens the issue\'s page in the browser', () => {
  const sent = [];
  globalThis.window.external.sendMessage = text => sent.push(JSON.parse(text));
  entryOf(issuesIn('D:/a', 'o/r'), 'Open on GitHub').action();
  assert.deepEqual(sent.map(m => [m.type, m.url]), [[PAGE.openUrl, issue.url]]);
});
