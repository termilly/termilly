// The four menus that start a team run, driven the way a user does: the panel's own contextmenu handler is fired, the menu it
// shows is read back, the rendered row is clicked, and the test follows it to the workspace's New team run row
// and the draft it opened. Existing entries are checked too (what is there, in what order, and that they still act).
// Run with: node --test tests/js/teamstartmenus.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wired, rightClick, row, menuLabels, clickMenuRow, closeMenus, hostAnswers, sentToHost, made, copied } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { PAGE } = await import(`${js}protocol.js`);
await import(`${js}teampage.js`);
const { startFormOf } = await import(`${js}teamstartform.js`);
const { toggleFiles } = await import(`${js}filepanel.js`);
const { initTodo } = await import(`${js}todopanel.js`);
await import(`${js}notepad.js`);
await import(`${js}gitactions.js`);
const { gw } = await import(`${js}gitwindowstate.js`);
const { ROW } = await import(`${js}gitwindowparts.js`);
const { start } = await import(`${js}teamstartrun.js`);
const { teams } = await import(`${js}teamstate.js`);

const START = 'Implement with a team';
const START_FILE = 'Start team run with this file';
const pause = () => new Promise(resolve => setImmediate(resolve));
const settle = async () => { for (let i = 0; i < 30; i++) await pause(); };

const workspaces = () => [{ id: 'A', name: 'A', color: 0, cwd: 'D:\\a', tasks: [] }, { id: 'B', name: 'B', color: 0, cwd: 'D:\\b', tasks: [] }];
const reset = () => {
  closeMenus();
  Object.assign(state, { workspaces: workspaces(), activeId: 'B', teamPage: null });
  Object.assign(teams, { list: [{ id: 'full', name: 'Full team' }], runs: [], loaded: true });
  sentToHost.length = 0;
};
/** Where the page is after a click: the workspace whose New team run row shows, and the draft's workspace. */
const startPage = () => ({ row: state.teamPage?.start, ws: startFormOf().ws });

// ---- Notepad: right-click on a tab ----
const tabMenu = path => {
  const name = path ? path.split(String.fromCharCode(92)).pop() : 'Page 1';
  state.notepad.pages = [{ id: 'p1', name, path, text: '' }];
  wired('notepad.js', '.np-tabs').dispatch('contextmenu', rightClick({ '[data-page]': row({ page: 'p1' }) }));
};

test('Notepad: the tab menu of a .md file has Start team run with this file first; clicking it opens the workspace holding the file', () => {
  reset();
  tabMenu('D:\\a\\docs\\plan.md');
  assert.deepEqual(menuLabels(), [START_FILE, 'Copy path', 'Link to Workspace']);
  clickMenuRow(START_FILE);
  assert.deepEqual(startPage(), { row: 'A', ws: 'A' });
  assert.deepEqual(startFormOf().files, ['D:\\a\\docs\\plan.md']);
});

test('Notepad: a file in no workspace goes to the workspace in front; other pages only have Copy path and Link to Workspace', () => {
  reset();
  tabMenu('E:/elsewhere/x.md');
  clickMenuRow(START_FILE);
  assert.deepEqual(startPage(), { row: 'B', ws: 'B' });
  for (const path of ['D:\\a\\a.txt', null]) { closeMenus(); tabMenu(path); assert.deepEqual(menuLabels(), ['Copy path', 'Link to Workspace']); }
});

test('Notepad: Copy path still copies the path', () => {
  reset();
  tabMenu('D:\\a\\docs\\plan.md');
  clickMenuRow('Copy path');
  assert.deepEqual(copied, ['D:\\a\\docs\\plan.md']);
});

// ---- To do: right-click on a task ----
const open = id => ({ id, text: `Task ${id}`, created: 1 });
const done = id => ({ id, text: `Task ${id}`, created: 1, done: true });
const todoPanel = () => wired('todopanel.js', 'aside', 'click');
const listFire = (type, closest, extra = {}) => wired('todopanel.js', '.td-list', type).dispatch(type, { ...rightClick(closest), ...extra });
const taskRow = id => ({ '.td-task': row({ task: id }) });
const todoSetup = tasks => {
  reset();
  state.workspaces[0].tasks = tasks;
  state.todo = { list: { kind: 'workspace', id: 'A' }, lists: {} };
  initTodo();
};

test('To do: an open task\'s menu has Implement with a team after Implement; clicking it opens the list\'s workspace with the task', () => {
  todoSetup([open('t1')]);
  listFire('contextmenu', taskRow('t1'));
  const names = menuLabels();
  assert.deepEqual(names.slice(0, 2), ['Edit', START]);
  for (const kept of ['Move to', 'Copy', 'Delete']) assert.ok(names.some(n => n.startsWith(kept)), kept);
  clickMenuRow(START);
  assert.deepEqual(startPage(), { row: 'A', ws: 'A' });
  assert.deepEqual(startFormOf().tasks, ['t1']);
});

test('To do: a finished task has no Implement with a team', () => {
  todoSetup([done('t1')]);
  listFire('contextmenu', taskRow('t1'));
  assert.ok(!menuLabels().includes(START));
  assert.deepEqual(menuLabels(), ['Move to Active', 'Delete']);
});

test('To do: a selection of open and finished tasks starts a run with the open ones only', () => {
  todoSetup([open('t1'), done('t2'), open('t3')]);
  const click = id => todoPanel().dispatch('click', { ...rightClick(taskRow(id)), ctrlKey: true });
  click('t1'); click('t2'); click('t3');
  listFire('contextmenu', taskRow('t1'));
  clickMenuRow(START);
  assert.deepEqual(startFormOf().tasks.sort(), ['t1', 't3']);
});

// ---- Git issues: right-click on an issue row ----
const issueIn = (title) => ({ number: 7, title, url: `https://github.com/o/${title}/issues/7`, labels: [], comments: 0, state: 'OPEN' });
const issueMenu = (root, repo, issue) => {
  gw.repo = { root, branch: 'main' };
  gw.github = { repo, defaultBranch: 'main' };
  gw.items = [{ kind: 'issue', issue }];
  wired('gitwindowparts.js', '.gw-list').dispatch('contextmenu', rightClick({ [ROW]: row({ i: '0' }) }));
};

test('Git issues: the row menu is Open on GitHub, Implement, Implement with a team, Add to To do; Start opens the repository\'s workspace with the issue', () => {
  reset();
  issueMenu('D:\\a', 'o/ra', issueIn('ra'));
  assert.deepEqual(menuLabels(), ['Open on GitHub', 'Implement', START, 'Add to To do']);
  clickMenuRow(START);
  assert.deepEqual(startPage(), { row: 'A', ws: 'A' });
  assert.deepEqual([startFormOf().issues, startFormOf().folder], [[7], 'D:\\a']);
});

test('Git issues: Open on GitHub opens the issue\'s page', () => {
  reset();
  const issue = issueIn('ra');
  issueMenu('D:\\a', 'o/ra', issue);
  clickMenuRow('Open on GitHub');
  assert.deepEqual(sentToHost.filter(m => m.type === PAGE.openUrl).map(m => m.url), [issue.url]);
});

test('Git issues: Add to To do reads the issue and adds its task to the repository\'s workspace list', async () => {
  reset();
  const issue = issueIn('ra');
  hostAnswers({ [PAGE.githubIssue]: m => ({ data: { ...issue, body: 'Text', comments: [], state: 'OPEN', author: 'x', createdAt: '', updatedAt: '', root: m.root } }) });
  issueMenu('D:\\a', 'o/ra', issue);
  clickMenuRow('Add to To do');
  await settle();
  assert.ok(sentToHost.some(m => m.type === PAGE.githubIssue));
  assert.deepEqual(state.workspaces[0].tasks.map(t => t.text), ['#7 ra']);
});

test('Git issues: the same number in two repositories is read from the repository it was clicked in when Start runs', async () => {
  const answers = { 'D:\\a': issueIn('ra'), 'D:\\b': issueIn('rb') };
  for (const [root, repo, wsId] of [['D:\\a', 'o/ra', 'A'], ['D:\\b', 'o/rb', 'B']]) {
    reset();
    // The terminal in front is in the other repository: the draft's folder must not decide which issue #7 it is.
    hostAnswers({
      [PAGE.githubStatus]: () => ({ data: { available: true, repo, defaultBranch: 'main' } }),
      [PAGE.githubIssue]: m => ({ data: { ...answers[m.root], body: 'Text', comments: [], state: 'OPEN', author: 'x', createdAt: '', updatedAt: '' } }),
      [PAGE.teamCheckAsk]: () => ({ type: 'team:checkOffer', check: '' }),
      [PAGE.teamStart]: () => ({ type: 'team:started', run: 'run1', error: null }),
    });
    issueMenu(root, repo, answers[root]);
    clickMenuRow(START);
    assert.equal(startPage().ws, wsId);
    await start(state.workspaces.find(w => w.id === wsId), () => {});
    await settle();
    assert.ok(sentToHost.filter(m => m.type === PAGE.githubIssue).every(m => m.root === root && m.number === 7));
    assert.ok(state.workspaces.find(w => w.id === wsId).tasks.some(t => t.text === `#7 ${answers[root].title}`), root);
  }
});

// ---- Files: right-click on a file ----
const filesTab = { id: 'tab1', wsId: 'A', profile: 'pwsh', cwd: '/work/a', title: 'term' };
const filesPanel = () => made.find(e => e.origin === 'filepanel.js' && e.tag === 'aside' && e.listeners.contextmenu);
/** The index of a file's row in the tree: the page numbers each row (data-i). @param {string} name */
/** The name a tree row shows: what follows its icon in .files-name. */
const nameOfRow = html => { const at = html.indexOf('files-name"'); return html.slice(at, html.indexOf('</span>', at)).split('>').pop().trim(); };
const indexOfFile = name => {
  const part = filesPanel().innerHTML.split('data-i="').slice(1).find(p => nameOfRow(p) === name);
  assert.ok(part, `${name} is in the tree: ${filesPanel().innerHTML.replace(/<[^>]*>/g, ' ').replace(/s+/g, ' ').slice(0, 300)} ${JSON.stringify(sentToHost.map(m => m.type))}`);
  return part.slice(0, part.indexOf('"'));
};
/** The tree the host sends for a folder: the drive holds the folder, the folder holds two files. */
const dir = name => ({ name, isDirectory: true, size: 0 });
const treeNode = path => ({
  path, folders: path === '/' ? [{ name: 'work' }] : path === '/work' ? [{ name: 'a' }] : [],
  entries: path === '/' ? [dir('work')] : path === '/work' ? [dir('a')]
    : path === '/work/a' ? ['plan.md', 'a.txt'].map(name => ({ name, isDirectory: false, size: 1 })) : [],
});
let filesShown = false;
const filesMenu = async name => {
  reset();
  state.tabs.set('tab1', filesTab);
  hostAnswers({ [PAGE.filesTree]: m => ({ branches: m.paths.map(treeNode) }) });
  if (!filesShown) { toggleFiles(filesTab); filesShown = true; }
  await settle();
  filesPanel().dispatch('contextmenu', rightClick({ '.files-list': row({}), '[data-i]': row({ i: indexOfFile(name) }) }));
};

test('Files: a .md file\'s menu has Start team run with this file after Open in Notepad; clicking it opens the terminal\'s workspace with the file', async () => {
  await filesMenu('plan.md');
  const names = menuLabels();
  assert.deepEqual(names.slice(0, 4), ['Open in Notepad', START_FILE, 'Preview', 'Open in its app']);
  for (const kept of ['Copy path', 'Rename', 'Delete']) assert.ok(names.includes(kept), kept);
  clickMenuRow(START_FILE);
  assert.deepEqual(startPage(), { row: 'A', ws: 'A' });
  assert.deepEqual(startFormOf().files, ['/work/a/plan.md']);
});

test('Files: another file has no Start entry and keeps its own', async () => {
  await filesMenu('a.txt');
  assert.ok(!menuLabels().includes(START_FILE));
  assert.deepEqual(menuLabels().slice(0, 3), ['Open in Notepad', 'Preview', 'Open in its app']);
});
