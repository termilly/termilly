// Tests that pin today's ways to start a team run, so new ways in leave them as they are: the start page's form
// reaching the host's team:start unchanged (src/Termilly.Desktop/wwwroot/js/teamstart.js), the New team run row in the
// sidebar's list (teamrows.js), and the entries that ask for the start page (the + menu, the empty workspace page).
// Run with: node --test tests/js/teamstartways.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// The page's own timers and intervals must not keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

// A page that answers like the host: each message the page sends is answered as the host would.
/** @type {(text: string) => void} */
let deliver = () => {};
/** @type {any[]} */
const sent = [];
const FOLDER = 'D:/repo';
const ISSUE = { number: 7, title: 'Bug', url: 'https://github.com/o/r/issues/7', body: 'Body', labels: [], comments: [] };
const ANSWERS = {
  'github:status': () => ({ data: { available: true, repo: 'o/r', defaultBranch: 'main' } }),
  'github:issues': () => ({ data: { issues: [ISSUE] } }),
  'github:issue': () => ({ data: ISSUE }),
  'team:start': () => ({ type: 'team:started', run: 'run1', error: null }),
};
const fromPage = text => {
  const message = JSON.parse(text);
  sent.push(message);
  const answer = ANSWERS[message.type]?.();
  if (answer) queueMicrotask(() => deliver(JSON.stringify({ type: 'github:result', error: null, ...answer, requestId: message.requestId })));
};

const loose = () => new Proxy({}, { get: (t, p) => (p in t || typeof p === 'symbol' ? t[p] : () => {}), set: (t, p, v) => { t[p] = v; return true; } });
/** An element that keeps what's put in it and the listeners added to it. */
const element = (id = '') => {
  const listeners = {};
  const el = {
    id, innerHTML: '', hidden: false, dataset: {}, style: loose(), value: '', children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    removeEventListener() {}, setAttribute() {}, getAttribute: () => null, append() {}, appendChild() {}, focus() {},
    querySelector: () => element(), querySelectorAll: () => [], closest: () => null, contains: () => false,
    getContext: () => ({ fillRect() {}, getImageData: () => ({ data: [0, 0, 0, 0] }), set fillStyle(v) {}, clearRect() {} }), get ownerDocument() { return globalThis.document; }, firstElementChild: null, nextElementSibling: null,
    listeners, content: null, parentElement: null, parentNode: null, offsetWidth: 0, offsetHeight: 0, scrollTop: 0, scrollHeight: 0, clientWidth: 0, clientHeight: 0,
  };
  const lenient = new Proxy(el, { get: (t, p) => (p in t || typeof p === 'symbol' || p === 'then' ? t[p] : () => element()), set: (t, p, v) => { t[p] = v; return true; } });
  el.content = lenient;
  el.parentElement = lenient;
  el.firstElementChild = lenient;
  el.nextElementSibling = lenient;
  return lenient;
};
/** @type {Record<string, ReturnType<typeof element>>} */
const byId = {};
globalThis.window = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, addEventListener() {}, external: { receiveMessage: cb => { deliver = cb; }, sendMessage: fromPage }, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.document = {
  defaultView: globalThis.window,
  documentElement: element('html'), body: element('body'), hasFocus: () => true, addEventListener() {},
  getElementById: id => (byId[id] ??= element(id)), createElement: () => element(), querySelector: () => element(), querySelectorAll: () => [],
};

globalThis.devicePixelRatio = 1;
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window.document = globalThis.document;
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.addEventListener = () => {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
globalThis.CSS = { escape: s => s };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, emit, EVENTS } = await import(`${js}store.js`);
const { teams } = await import(`${js}teamstate.js`);
const { beginStart, inputStart, clickStart, drawPickList, openStart, startFormOf, START_SOURCE } = await import(`${js}teamstart.js`);
await import(`${js}teampage.js`);
const { runRowsHtml } = await import(`${js}teamrows.js`);
const { MAKE, renderNewMenu } = await import(`${js}newmenu.js`);
const { pageHtml } = await import(`${js}emptyworkspace.js`);
const { workspaceMenuItems } = await import(`${js}sidebar.js`);
const { START_RUN_COMMAND } = await import(`${js}teamcommands.js`);

const TEAM = 'full';
const ws = { id: 'w1', name: 'Termilly', color: 0, cwd: FOLDER, tasks: [] };
const task = (id, text, details) => ({ id, text, created: 1, ...(details ? { details } : {}) });
const resetWorkspace = () => {
  ws.tasks = [task('k1', 'First task', 'Do A'), task('k2', 'Second.'), task('k3', '#7 Bug')];
  ws.tasks[2].issue = { repo: 'o/r', number: 7, url: ISSUE.url };
  Object.assign(state, { workspaces: [ws], activeId: ws.id, teamPage: null });
  Object.assign(teams, { list: [{ id: TEAM, name: 'Full team' }, { id: 'other', name: 'Other' }], runs: [], loaded: true });
  sent.length = 0;
};

/** A target as the page's click handler sees it: it finds what it's inside by selector. */
const target = (matches = {}) => ({ closest: selector => matches[selector] ?? null, classList: { contains: () => false }, dataset: {} });
const rowOf = (kind, id) => target({ '[data-tm-pick]': { dataset: { tmPick: kind, id } } });
const actOf = tmStart => target({ '[data-tm-start]': { dataset: { tmStart } } });
const input = (cls, value, field) => ({ classList: { contains: c => c === cls }, value, dataset: field ? { tmField: field } : {} });
const sourceOf = source => target({ '[data-tm-source]': { dataset: { tmSource: source } } });

const typed = (field, value) => inputStart(input('', value, field), () => {});
const press = (what) => clickStart(what, { redraw() {}, openRun: id => opened.push(id), ws });
/** @type {string[]} */
const opened = [];
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const startBody = () => sent.filter(m => m.type === 'team:start').map(m => Object.fromEntries(Object.entries(m).filter(([key]) => key !== 'type' && key !== 'requestId')));

/** A fresh form for the workspace, with a team, the folder, a branch and a check typed. */
function freshForm() {
  resetWorkspace();
  opened.length = 0;
  beginStart({ ...ws, id: 'other-ws' }); // another workspace's form is dropped
  beginStart(ws);
  inputStart({ classList: { contains: c => c === 'tm-team-pick' }, value: TEAM, dataset: {} }, () => {});
}

test('Start sends the picked tasks in order, then the typed words, with the first task as the home, and the rest as also', async () => {
  freshForm();
  press(rowOf('todo', 'k1'));
  press(rowOf('todo', 'k2'));
  inputStart(input('tm-goal-box', 'Extra words'), () => {});
  typed('branch', 'dev');
  typed('check', 'npm test');
  press(target({ '[data-tm-field="show"]': {} }));
  press(actOf('start'));
  await settle();

  assert.deepEqual(startBody(), [{
    teamId: TEAM, goal: 'First task:\nDo A\n\nSecond.\n\nExtra words', folder: FOLDER, workspace: 'w1', baseBranch: 'dev', check: 'npm test', show: true,
    todoTask: 'k1', todoOwner: 'w1', todoTitle: 'First task', alsoTasks: ['k2'],
  }]);
  assert.deepEqual(opened, ['run1']);
  press(target({ '[data-tm-field="show"]': {} })); // the switch stays as it was left: back off for the next test
});

test('a goal only written becomes a To do task of the workspace: its first line is the title, the words the details', async () => {
  freshForm();
  inputStart(input('tm-goal-box', 'Make it fast\nand measure it'), () => {});
  press(actOf('start'));
  await settle();

  const [body] = startBody();
  const made = ws.tasks.find(t => t.id === body.todoTask);
  assert.equal(made.text, 'Make it fast');
  assert.equal(made.details, 'Make it fast\nand measure it');
  assert.deepEqual({ ...body, todoTask: '' }, {
    teamId: TEAM, goal: 'Make it fast\nand measure it', folder: FOLDER, workspace: 'w1', baseBranch: '', check: '', show: false,
    todoTask: '', todoOwner: 'w1', todoTitle: 'Make it fast', alsoTasks: [],
  });
});

test('a long first line is cut to 120 characters for the title', async () => {
  freshForm();
  inputStart(input('tm-goal-box', 'x'.repeat(200)), () => {});
  press(actOf('start'));
  await settle();

  assert.equal(startBody()[0].todoTitle, 'x'.repeat(120));
});

const ISSUE_GOAL = '#7 Bug:\nhttps://github.com/o/r/issues/7\nBody';

test('an issue only picked is read in full, added to To do, and starts the run with its words as the goal', async () => {
  freshForm();
  ws.tasks = ws.tasks.filter(t => t.id !== 'k3'); // no task is linked to it yet
  press(sourceOf('issues'));
  await settle();
  press(rowOf('issues', '7'));
  press(actOf('start'));
  await settle();

  assert.deepEqual(sent.filter(m => m.type === 'github:issue').map(m => [m.root, m.number]), [[FOLDER, 7]]);
  const made = ws.tasks.find(t => t.text === '#7 Bug');
  assert.deepEqual(made.issue, { repo: 'o/r', number: 7, url: ISSUE.url });
  assert.equal(made.details, 'https://github.com/o/r/issues/7\nBody');
  assert.deepEqual(startBody(), [{
    teamId: TEAM, goal: ISSUE_GOAL, folder: FOLDER, workspace: 'w1', baseBranch: '', check: '', show: false,
    todoTask: made.id, todoOwner: 'w1', todoTitle: '#7 Bug', alsoTasks: [],
  }]);
});

test('an issue that has a To do task already goes along as that task; picked twice it goes in once', async () => {
  freshForm();
  press(sourceOf('issues'));
  await settle();
  press(rowOf('issues', '7'));
  press(rowOf('todo', 'k3'));
  press(actOf('start'));
  await settle();

  assert.ok(sent.some(m => m.type === 'github:issue' && m.number === 7));
  assert.equal(ws.tasks.filter(t => t.text === '#7 Bug').length, 1);
  assert.deepEqual(startBody(), [{
    teamId: TEAM, goal: '#7 Bug', folder: FOLDER, workspace: 'w1', baseBranch: '', check: '', show: false,
    todoTask: 'k3', todoOwner: 'w1', todoTitle: '#7 Bug', alsoTasks: [],
  }]);
});

test('Start with nothing to build, or no folder, sends nothing', async () => {
  freshForm();
  press(actOf('start'));
  typed('folder', '');
  inputStart(input('tm-goal-box', 'Words'), () => {});
  press(actOf('start'));
  await settle();

  assert.deepEqual(startBody(), []);
});

test('a picked task and picked issue show as chips over the goal, and a click on a chip takes it out', () => {
  freshForm();
  press(rowOf('todo', 'k1'));
  const html = {};
  const main = { querySelector: selector => ({ set innerHTML(v) { html[selector] = v; } }) };
  drawPickList(main, ws);
  assert.match(html['.tm-goal-chips'], /class="tm-goal-chip"[^>]*data-kind="todo" data-id="k1"[\s\S]*<span>First task<\/span>/);
  assert.equal(html['.tm-pick-count'], '1 picked');

  press(target({ '[data-tm-start]': { dataset: { tmStart: 'unpick', kind: 'todo', id: 'k1' } } }));
  drawPickList(main, ws);
  assert.equal(html['.tm-goal-chips'], '');
  assert.equal(html['.tm-pick-count'], '');
});

test('the sidebar lists a New team run row in the workspace whose start page shows, and in no other', () => {
  resetWorkspace();
  assert.doesNotMatch(runRowsHtml(ws), /New team run/);
  state.teamPage = { start: ws.id };
  assert.match(runRowsHtml(ws), /<div class="tab-row run-row new focused">[\s\S]*<span class="name">New team run<\/span>/);
  assert.doesNotMatch(runRowsHtml({ ...ws, id: 'w2' }), /New team run/);
});

/** What the page was asked to start a run in, by the entries that ask. */
function listenForStarts() {
  /** @type {any[]} */
  const asked = [];
  on(EVENTS.startRun, workspace => asked.push(workspace));
  return asked;
}

test("a click on the + menu's Start a team run starts one in the workspace in front, through the menu's own handler", () => {
  resetWorkspace();
  const asked = listenForStarts();
  const menu = byId['profile-menu'];
  menu.listeners.click[0]({ target: target({ '[data-new-kind]': { dataset: { newKind: 'agents' } } }) });
  renderNewMenu();
  const html = byId['profile-items'].innerHTML;
  assert.deepEqual([...html.matchAll(/data-new="(\w+)"/g)].map(m => m[1]), [MAKE.worktree, MAKE.teamRun, MAKE.team]);
  assert.ok(html.includes('<span class="name">Start a team run</span>'));

  menu.listeners.click[0]({ target: target({ '[data-new]': { dataset: { new: MAKE.teamRun } } }) });
  assert.deepEqual(asked, ['w1']);
});

test("the empty workspace page's chip starts a run in the workspace whose page it is", () => {
  resetWorkspace();
  state.workspaces.push({ id: 'w2', name: 'Other', color: 0, cwd: '', tasks: [] });
  const asked = listenForStarts();
  assert.ok(pageHtml(ws).includes('<button class="ew-chip" data-ew-make="teamRun">'));
  assert.ok(pageHtml(ws).includes('<span class="ew-name">Start a team run</span>'));
  const chip = { dataset: { ewMake: MAKE.teamRun }, closest: selector => (selector === '.ws-layer' ? { dataset: { ws: 'w2' } } : null) };
  const click = { target: { closest: selector => (selector === '.ew-page button' ? chip : null) } };
  // The workspace's layer has other listeners too, which don't know this click.
  for (const listener of byId.workspace.listeners.click) { try { listener(click); } catch { /* not this page's */ } }
  assert.deepEqual(asked, ['w2']);
  state.workspaces.pop();
});

test("the sidebar workspace menu's Start a team run here asks for that workspace, not the one in front", () => {
  resetWorkspace();
  const asked = listenForStarts();
  workspaceMenuItems({ ...ws, id: 'w2' }).find(entry => entry.label === 'Start a team run here').action();
  assert.deepEqual(asked, ['w2']);
});

test("the palette's Start a team run asks for the workspace in front, once the palette has closed", () => {
  resetWorkspace();
  const asked = listenForStarts();
  /** @type {(() => void)[]} */
  const later = [];
  const was = globalThis.setTimeout;
  // Only this command's own timer is caught: the modules' intervals keep their fake clock.
  globalThis.setTimeout = /** @type {any} */ (fn => later.push(fn));
  try {
    assert.equal(START_RUN_COMMAND.label, 'Start a team run');
    START_RUN_COMMAND.run();
  } finally {
    globalThis.setTimeout = was;
  }
  assert.deepEqual(asked, []);
  later[0]();
  assert.deepEqual(asked, [undefined]);
});

// openStart(ws, prefill): one way to open the start page filled in.
const SAVED = { goal: 'Saved words', team: 'other', folder: 'D:/saved', branch: 'dev', check: 'make', tasks: ['k2'], files: ['D:/a.md'], issues: [ISSUE] };

test('openStart with a bare workspace id opens the start page and keeps the form as it was', () => {
  freshForm();
  inputStart(input('tm-goal-box', 'Typed'), () => {});
  press(rowOf('todo', 'k1'));
  emit(EVENTS.startRun, ws.id);
  assert.equal(state.teamPage?.start, ws.id);
  assert.match(runRowsHtml(ws), /New team run/);
  assert.equal(startFormOf().goal, 'Typed');
  assert.deepEqual(startFormOf().tasks, ['k1']);
});

test('openStart with a prefill resets the form for the workspace and fills each field, and the row appears', () => {
  freshForm();
  inputStart(input('tm-goal-box', 'Old words'), () => {});
  press(rowOf('todo', 'k1'));
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { goal: 'New words', files: ['D:/b.md'], tasks: ['k2'], issues: [ISSUE], team: 'other' } });
  assert.equal(state.teamPage?.start, ws.id);
  assert.match(runRowsHtml(ws), /New team run/);
  assert.deepEqual(startFormOf(), { ws: ws.id, goal: 'New words', team: 'other', folder: FOLDER, branch: '', check: '', show: false, files: ['D:/b.md'], tasks: ['k2'], issues: [7] });
});

test('a prefill without a field leaves that field empty, not what the form had', () => {
  freshForm();
  typed('branch', 'old');
  press(rowOf('todo', 'k1'));
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { files: ['D:/c.md'] } });
  const form = startFormOf();
  assert.deepEqual([form.branch, form.goal, form.tasks, form.issues, form.files], ['', '', [], [], ['D:/c.md']]);
});

test('a saved goal fills the words, the team, folder, branch, check and every source', () => {
  freshForm();
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { saved: SAVED } });
  assert.deepEqual(startFormOf(), { ws: ws.id, goal: 'Saved words', team: 'other', folder: 'D:/saved', branch: 'dev', check: 'make', show: false, files: ['D:/a.md'], tasks: ['k2'], issues: [7] });
});

test('explicit prefill fields win over the saved goal under them', () => {
  freshForm();
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { saved: SAVED, goal: 'Own', tasks: ['k1'] } });
  const form = startFormOf();
  assert.deepEqual([form.goal, form.tasks, form.team, form.files], ['Own', ['k1'], 'other', ['D:/a.md']]);
});

test('openStart called directly fills the form for the workspace id and names its sources', () => {
  freshForm();
  openStart(ws.id, { tasks: ['k3'] });
  assert.deepEqual(startFormOf().tasks, ['k3']);
  assert.deepEqual(Object.keys(START_SOURCE).sort(), ['files', 'issues', 'saved', 'todo']);
});

test('a prefilled open drops the earlier team and terminals switch, but a bare open keeps them', () => {
  freshForm();
  inputStart({ classList: { contains: c => c === 'tm-team-pick' }, value: 'other', dataset: {} }, () => {});
  press(target({ '[data-tm-field="show"]': {} }));
  assert.deepEqual([startFormOf().team, startFormOf().show], ['other', true]);
  emit(EVENTS.startRun, ws.id);
  assert.deepEqual([startFormOf().team, startFormOf().show], ['other', true]);
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { files: ['D:/d.md'] } });
  // The page shows the first team when none is set: the default.
  assert.deepEqual([startFormOf().team, startFormOf().show], [TEAM, false]);
});
