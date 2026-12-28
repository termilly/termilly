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
  'startFiles:pick': () => ({ type: 'startFiles:found', files: [{ path: `${FOLDER}/docs/plan.md`, lines: 42 }] }),
  // A file that is gone is left out, as the host does.
  'startFiles:read': m => ({ type: 'startFiles:found', files: (m.paths ?? []).filter(path => !path.includes('missing')).map(path => ({ path, lines: 3 })) }),
};
/** @type {(() => void)[] | null} */
let held = null;
const release = () => { const replies = held ?? []; held = null; for (const reply of replies) reply(); };
const fromPage = text => {
  const message = JSON.parse(text);
  sent.push(message);
  const answer = ANSWERS[message.type]?.(message);
  if (answer) {
    const reply = () => deliver(JSON.stringify({ type: 'github:result', error: null, ...answer, requestId: message.requestId }));
    // While held, answers wait for release(): the host being slow.
    if (held) held.push(reply);
    else queueMicrotask(reply);
  }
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
const { state, on, on: listen, emit, EVENTS } = await import(`${js}store.js`);
const { teams } = await import(`${js}teamstate.js`);
const { savedGoals } = await import(`${js}savedgoals.js`);
const { ADD_KIND } = await import(`${js}teamstartadd.js`);
const { openPickList } = await import(`${js}teamstartpick.js`);
const { forgetPickIssues } = await import(`${js}teampick.js`);
const { addFrom, startTopHtml, drawStart, beginStart, inputStart, clickStart, drawPickList, openStart, startFormOf, dropStart, onPickListChanged, START_SOURCE } = await import(`${js}teamstart.js`);
const { discardDraft } = await import(`${js}teamstartform.js`);
const { forgetGitHub } = await import(`${js}github.js`);
await import(`${js}teampage.js`);
const { runRowsHtml } = await import(`${js}teamrows.js`);
const { isOpen, closePopover } = await import(`${js}popups.js`);
const { MAKE, renderNewMenu } = await import(`${js}newmenu.js`);
const { teamRunMenuItems } = await import(`${js}teamrunmenu.js`);
const { pageHtml } = await import(`${js}emptyworkspace.js`);
const { workspaceMenuItems } = await import(`${js}sidebar.js`);
const { START_RUN_COMMAND } = await import(`${js}teamcommands.js`);

const TEAM = 'full';
const ws = { id: 'w1', name: 'Termilly', color: 0, cwd: FOLDER, tasks: [] };
const task = (id, text, details) => ({ id, text, created: 1, ...(details ? { details } : {}) });
const resetWorkspace = () => {
  ws.tasks = [task('k1', 'First task', 'Do A'), task('k2', 'Second.'), task('k3', '#7 Bug')];
  ws.tasks[2].issue = { repo: 'o/r', number: 7, url: ISSUE.url };
  Object.assign(state, { workspaces: [ws], activeId: ws.id, teamPage: null, profiles: [{ id: 'claude', name: 'Claude Code', icon: 'claude', startCommand: 'claude' }] });
  Object.assign(teams, { list: [{ id: TEAM, name: 'Full team' }, { id: 'other', name: 'Other' }], runs: [], loaded: true });
  sent.length = 0;
};

/** A target as the page's click handler sees it: it finds what it's inside by selector. */
const target = (matches = {}) => ({ closest: selector => matches[selector] ?? null, classList: { contains: () => false }, dataset: {} });
const rowOf = (kind, id) => target({ '[data-tm-pick]': { dataset: { tmPick: kind, id } } });
const addOf = kind => target({ '[data-tm-start]': { dataset: { tmStart: 'add', kind } } });
const teamOf = id => target({ '[data-tm-start]': { dataset: { tmStart: 'team', id } } });
const actOf = tmStart => target({ '[data-tm-start]': { dataset: { tmStart } } });
const input = (cls, value, field) => ({ classList: { contains: c => c === cls }, value, dataset: field ? { tmField: field } : {} });
const sourceOf = source => target({ '[data-tm-source]': { dataset: { tmSource: source } } });

const typed = (field, value) => inputStart(input('', value, field), () => {});
/** What the page's menu openers were asked to show. @type {{ menu: any[], anchor: any }[]} */
const menus = [];
let pickOpened = 0;
const press = (what) => clickStart(what, { redraw() {}, openRun: id => opened.push(id), ws, openMenu: (items, anchor) => { menus.push({ menu: items, anchor }); }, openPick: () => { pickOpened++; } });
/** @type {string[]} */
const opened = [];
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const startBody = () => sent.filter(m => m.type === 'team:start').map(m => Object.fromEntries(Object.entries(m).filter(([key]) => key !== 'type' && key !== 'requestId')));

/** A fresh form for the workspace, with a team, the folder, a branch and a check typed. */
function freshForm() {
  onPickListChanged(null); // no pick list is open on a new form
  forgetPickIssues(); // the first issue answer is fetched again
  resetWorkspace();
  opened.length = 0;
  beginStart({ ...ws, id: 'other-ws' }); // another workspace's form is dropped
  beginStart(ws);
  press(teamOf(TEAM));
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
    teamId: TEAM, goal: 'First task:\nDo A\n\nSecond.\n\nExtra words', folder: FOLDER, workspace: 'w1', baseBranch: 'dev', check: 'npm test', keepCheck: true, show: true,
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

test("a caption names the run and its To do task; the goal stays the run's words", async () => {
  freshForm();
  typed('caption', '  Speed pass ');
  inputStart(input('tm-goal-box', 'Make it fast\nand measure it'), () => {});
  press(actOf('start'));
  await settle();

  const [body] = startBody();
  assert.equal(body.todoTitle, 'Speed pass');
  assert.equal(body.caption, 'Speed pass');
  assert.equal(body.goal, 'Make it fast\nand measure it');
  assert.equal(ws.tasks.find(t => t.id === body.todoTask).text, 'Speed pass');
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
  drawPickList(main);
  assert.match(html['.tm-goal-chips'], /class="tm-goal-chip"[^>]*data-kind="todo" data-id="k1"[\s\S]*<span>First task<\/span>/);

  press(target({ '[data-tm-start]': { dataset: { tmStart: 'unpick', kind: 'todo', id: 'k1' } } }));
  drawPickList(main);
  assert.equal(html['.tm-goal-chips'], '');
});

test('the sidebar lists a New team run row in the workspace whose start page shows, and in no other', () => {
  resetWorkspace();
  beginStart({ ...ws, id: 'other-ws' }); // no draft kept in ws
  assert.doesNotMatch(runRowsHtml(ws), /New team run/);
  state.teamPage = { start: ws.id };
  assert.match(runRowsHtml(ws), /<div class="tab-row run-row new focused"[^>]*>[\s\S]*<span class="name">New team run<\/span>/);
  assert.doesNotMatch(runRowsHtml({ ...ws, id: 'w2' }), /New team run/);
});

test('a draft left for another workspace keeps its row there, which opens it again; Start or its x ends it', () => {
  freshForm();
  typed('caption', '');
  inputStart(input('tm-goal-box', 'Keep this goal'), () => {});
  emit(EVENTS.startRun, ws.id);
  state.teamPage = null; // the page went: another workspace was opened
  const row = runRowsHtml(ws);
  assert.match(row, /<div class="tab-row run-row new" data-run-draft="w1"[^>]*>[\s\S]*<span class="name">Keep this goal<\/span>/);
  assert.match(row, /data-run-draft-close="w1"/);
  // Opened again from its row: the words are still there.
  emit(EVENTS.startRun, ws.id);
  assert.equal(startFormOf().goal, 'Keep this goal');
  discardDraft(ws.id);
  state.teamPage = null;
  assert.doesNotMatch(runRowsHtml(ws), /run-row new/);
});

test("the draft's row says its caption, else the goal's first three words, else New team run", () => {
  freshForm();
  state.teamPage = { start: ws.id };
  assert.match(runRowsHtml(ws), /<span class="name">New team run<\/span>/);
  inputStart(input('tm-goal-box', 'Fix the login page\nwhen it redirects'), () => {});
  assert.match(runRowsHtml(ws), /<span class="name">Fix the login<\/span>/);
  typed('caption', 'Login fix');
  assert.match(runRowsHtml(ws), /<span class="name">Login fix<\/span>/);
  assert.equal(startFormOf().caption, 'Login fix');
});

/** What the page was asked to start a run in, by the entries that ask. */
function listenForStarts() {
  /** @type {any[]} */
  const asked = [];
  on(EVENTS.startRun, workspace => asked.push(workspace));
  return asked;
}

test("a click on the + menu's Team run starts one in the workspace in front, through the menu's own handler", () => {
  resetWorkspace();
  const asked = listenForStarts();
  renderNewMenu();
  const html = byId['profile-items'].innerHTML;
  assert.deepEqual([...html.matchAll(/data-new="(\w+)"/g)].map(m => m[1]), [MAKE.teamRun, MAKE.computer, MAKE.ssh, MAKE.devices]);

  // The entry opens a submenu now; its Write a goal is today's start, asked the same way.
  openFlyout();
  assert.deepEqual(asked, []);
  teamRunMenuItems('w1')[0].action();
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
  assert.match(runRowsHtml(ws), /run-row new/);
  assert.equal(startFormOf().goal, 'Typed');
  assert.deepEqual(startFormOf().tasks, ['k1']);
});

test('openStart with a prefill resets the form for the workspace and fills each field, and the row appears', () => {
  freshForm();
  inputStart(input('tm-goal-box', 'Old words'), () => {});
  press(rowOf('todo', 'k1'));
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { goal: 'New words', files: ['D:/b.md'], tasks: ['k2'], issues: [ISSUE], team: 'other' } });
  assert.equal(state.teamPage?.start, ws.id);
  assert.match(runRowsHtml(ws), /run-row new/);
  assert.deepEqual(startFormOf(), { ws: ws.id, caption: '', goal: 'New words', team: 'other', folder: FOLDER, branch: '', check: '', show: false, allowEverything: false, files: ['D:/b.md'], tasks: ['k2'], issues: [7] });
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
  assert.deepEqual(startFormOf(), { ws: ws.id, caption: '', goal: 'Saved words', team: 'other', folder: 'D:/saved', branch: 'dev', check: 'make', show: false, allowEverything: false, files: ['D:/a.md'], tasks: ['k2'], issues: [7] });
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
  press(teamOf('other'));
  press(target({ '[data-tm-field="show"]': {} }));
  assert.deepEqual([startFormOf().team, startFormOf().show], ['other', true]);
  emit(EVENTS.startRun, ws.id);
  assert.deepEqual([startFormOf().team, startFormOf().show], ['other', true]);
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { files: ['D:/d.md'] } });
  // The page shows the first team when none is set: the default.
  assert.deepEqual([startFormOf().team, startFormOf().show], [TEAM, false]);
});

// Start page A: the Add menu, a Markdown file's chip, dropping files, and the team line.
const menuOf = () => menus.at(-1).menu.filter(entry => entry !== 'separator');
const chipsAfter = () => {
  const html = {};
  drawPickList({ querySelector: selector => ({ set innerHTML(v) { html[selector] = v; } }) });
  return html;
};

test('the page has a chip per way to add, and what one opens hangs from it', () => {
  freshForm();
  typed('check', 'npm test'); // a typed check is not asked of the host
  const chips = [...drawnStart().matchAll(/data-tm-start="add" data-kind="(\w+)"><span class="ew-glyph"><svg viewBox="0 0 16 16".*?<\/span>([^<]+)</g)];
  assert.deepEqual(chips.map(c => [c[1], c[2]]), [[ADD_KIND.file, 'Markdown file'], [ADD_KIND.todo, 'To do task'], [ADD_KIND.issues, 'GitHub issue'], [ADD_KIND.saved, 'Saved goal']]);
  menus.length = 0;
  press(addOf(ADD_KIND.saved));
  assert.equal(menus[0].anchor.dataset.kind, ADD_KIND.saved);
});

test('Add > To do task and GitHub issue open the pick list in the menu place, on their own list', async () => {
  freshForm();
  menus.length = 0;
  pickOpened = 0;
  press(addOf(ADD_KIND.issues));
  await settle();
  assert.equal(pickOpened, 1);
  assert.ok(sent.some(m => m.type === 'github:issues'));
  press(rowOf('issues', '7'));
  assert.deepEqual(startFormOf().issues, [7]);
  press(addOf(ADD_KIND.todo));
  assert.equal(pickOpened, 2);
  press(rowOf('todo', 'k1'));
  assert.deepEqual(startFormOf().tasks, ['k1']);
});

test('Add > A Markdown file picks in the host, and the file is a chip with its path from the folder and its lines', async () => {
  freshForm();
  menus.length = 0;
  press(addOf(ADD_KIND.file));
  await settle();
  assert.ok(sent.some(m => m.type === 'startFiles:pick'));
  assert.deepEqual(startFormOf().files, [`${FOLDER}/docs/plan.md`]);
  assert.match(chipsAfter()['.tm-goal-chips'], /data-kind="files"[\s\S]*<span>docs\/plan\.md<\/span><span class="tm-chip-sub">42 lines<\/span>/);
});

test('a file picked twice is one chip, and a click on its chip takes it out', async () => {
  freshForm();
  menus.length = 0;
  for (let i = 0; i < 2; i++) {
    press(addOf(ADD_KIND.file));
    await settle();
  }
  assert.equal(startFormOf().files.length, 1);
  press(target({ '[data-tm-start]': { dataset: { tmStart: 'unpick', kind: 'files', id: `${FOLDER}/docs/plan.md` } } }));
  assert.deepEqual(startFormOf().files, []);
  assert.equal(chipsAfter()['.tm-goal-chips'], '');
});

test('dropping files on the page asks the host for the Markdown ones only, and they become chips', async () => {
  freshForm();
  await dropStart([`${FOLDER}/a.md`, `${FOLDER}/b.txt`], () => {});
  await settle();
  const reads = sent.filter(m => m.type === 'startFiles:read');
  assert.deepEqual(reads.map(m => m.paths), [[`${FOLDER}/a.md`]]);
  assert.deepEqual(startFormOf().files, [`${FOLDER}/a.md`]);
  assert.match(chipsAfter()['.tm-goal-chips'], /<span>a\.md<\/span><span class="tm-chip-sub">3 lines<\/span>/);
});

test('dropping nothing Markdown asks nothing', async () => {
  freshForm();
  await dropStart([`${FOLDER}/b.txt`], () => {});
  assert.deepEqual(sent.filter(m => m.type === 'startFiles:read'), []);
});

test('Start sends the picked files in files, in the order they were added, and the words and tasks as before', async () => {
  freshForm();
  menus.length = 0;
  press(addOf(ADD_KIND.file));
  await settle();
  await dropStart([`${FOLDER}/z.md`], () => {});
  press(rowOf('todo', 'k2'));
  inputStart(input('tm-goal-box', 'Words'), () => {});
  press(actOf('start'));
  await settle();
  const [body] = startBody();
  assert.deepEqual(body.files, [`${FOLDER}/docs/plan.md`, `${FOLDER}/z.md`]);
  assert.equal(body.goal, 'Second.\n\nWords');
  assert.equal(body.todoTask, 'k2');
});

test('a run of only a file starts with its title from the file name, and makes its To do task', async () => {
  freshForm();
  menus.length = 0;
  press(addOf(ADD_KIND.file));
  await settle();
  press(actOf('start'));
  await settle();
  const [body] = startBody();
  assert.equal(body.goal, '');
  assert.equal(body.todoTitle, 'docs/plan.md');
  assert.ok(ws.tasks.some(t => t.id === body.todoTask));
});

test('Add > Saved goal lists the saved goals, and one opens the start page filled in', () => {
  freshForm();
  savedGoals.loaded = true;
  savedGoals.list = [{ id: 's1', name: 'Bump dependencies', goal: 'Saved words', files: ['D:/a.md'], tasks: ['k2'], issues: [], teamId: 'other', folder: 'D:/saved', branch: 'dev', check: 'make' }];
  menus.length = 0;
  press(addOf(ADD_KIND.saved));
  assert.deepEqual(menuOf().map(e => e.label), ['Bump dependencies']);
  menuOf()[0].action();
  assert.deepEqual([startFormOf().goal, startFormOf().team, startFormOf().files, startFormOf().tasks], ['Saved words', 'other', ['D:/a.md'], ['k2']]);
});

test('with no saved goal the Saved goal entry says so', () => {
  freshForm();
  savedGoals.list = [];
  savedGoals.loaded = true;
  menus.length = 0;
  press(addOf(ADD_KIND.saved));
  assert.deepEqual(menuOf().map(e => [e.label, e.disabled]), [['No saved goals', true]]);
});

test('a draft put away, or its workspace closed, while Start waits on GitHub starts nothing', async () => {
  for (const away of [() => discardDraft(ws.id), () => { state.workspaces = []; emit(EVENTS.workspaces); }]) {
    freshForm();
    ws.tasks = ws.tasks.filter(t => t.id !== 'k3');
    press(sourceOf('issues'));
    await settle();
    press(rowOf('issues', '7'));
    const tasks = ws.tasks.length;
    held = [];
    press(actOf('start'));
    await settle();
    away();
    release();
    await settle();
    assert.equal(startBody().length, 0);
    assert.equal(ws.tasks.length, tasks, 'no To do task was made for it');
    assert.doesNotMatch(runRowsHtml(ws), /run-row new/);
  }
});

test("a saved goal opened over a named draft renames its row in the sidebar at once", () => {
  freshForm();
  typed('caption', 'Old name');
  let told = 0;
  on(EVENTS.teamPage, () => { told++; });
  openStart(ws.id, { saved: { goal: 'Saved words here today' } });
  assert.ok(told > 0, 'the sidebar was told');
  state.teamPage = { start: ws.id };
  assert.match(runRowsHtml(ws), /<span class="name">Saved words here<\/span>/);
});

test('a Markdown answer that comes after the form moved to another workspace is not added there', async () => {
  freshForm();
  menus.length = 0;
  held = [];
  press(addOf(ADD_KIND.file));
  beginStart({ ...ws, id: 'other-ws' });
  release();
  await settle();
  assert.equal(startFormOf().ws, 'other-ws');
  assert.deepEqual(startFormOf().files, []);
});

test('a Markdown answer that comes after a saved goal was opened is not added to it, and a dropped one neither', async () => {
  freshForm();
  menus.length = 0;
  held = [];
  press(addOf(ADD_KIND.file));
  void dropStart([`${FOLDER}/late.md`], () => {});
  openStart(ws.id, { saved: { files: ['D:/a.md'] } });
  release();
  await settle();
  assert.deepEqual(startFormOf().files, ['D:/a.md']);
});

test('the files of a saved or prefilled goal get their lines, and one that is gone stays with none', async () => {
  freshForm();
  let redrawn = 0;
  openStart(ws.id, { files: [`${FOLDER}/docs/plan.md`, `${FOLDER}/missing.md`] }, () => redrawn++);
  await settle();
  assert.deepEqual(startFormOf().files, [`${FOLDER}/docs/plan.md`, `${FOLDER}/missing.md`]);
  assert.equal(redrawn, 1);
  const html = chipsAfter()['.tm-goal-chips'];
  assert.ok(html.includes('<span>docs/plan.md</span><span class="tm-chip-sub">3 lines</span>'));
  assert.ok(html.includes('<span>missing.md</span><span class="ic">'), 'the missing file is a chip without a count');
});

test('lines that arrive after the form moved on are not put on the new form', async () => {
  freshForm();
  held = [];
  openStart(ws.id, { files: [`${FOLDER}/a.md`] }, () => {});
  openStart(ws.id, { files: [`${FOLDER}/b.md`] }, () => {});
  release();
  await settle();
  assert.deepEqual(startFormOf().files, [`${FOLDER}/b.md`]);
});

test('the open issue list is drawn again when a slow first answer arrives, in the popup the Add menu opened', async () => {
  freshForm();
  const list = { innerHTML: '' };
  const popup = element('popup');
  popup.querySelector = selector => (selector === '.tm-pick-list' ? list : element());
  const make = globalThis.document.createElement;
  globalThis.document.createElement = () => popup;
  try {
    held = [];
    // The page's redraw replaces main, and the chip with it: the open list must not cause one.
    const anchor = { isConnected: true, closest: () => null };
    let pageDrawn = 0;
    const then = { redraw() { pageDrawn++; anchor.isConnected = false; }, openRun() {}, ws, openMenu() {}, openPick: at => openPickList(at, ws, then) };
    Object.assign(anchor, { dataset: { tmStart: 'add', kind: ADD_KIND.issues } });
    clickStart({ closest: selector => (selector === '[data-tm-start]' ? anchor : null), dataset: {} }, then);
    assert.match(popup.innerHTML, /Loading/);
    release();
    await settle();
    assert.match(list.innerHTML, /#7 Bug/);
    assert.equal(pageDrawn, 0);
    assert.equal(anchor.isConnected, true);
  } finally {
    globalThis.document.createElement = make;
  }
});

test('Add > Saved goal draws the page again when its files lines arrive, and keeps a file that is gone', async () => {
  freshForm();
  savedGoals.loaded = true;
  savedGoals.list = [{ id: 's2', name: 'With files', goal: 'G', files: [`${FOLDER}/docs/plan.md`, `${FOLDER}/missing.md`], tasks: [], issues: [], teamId: 'other', folder: FOLDER, branch: '', check: '' }];
  let drawn = 0;
  const then = { redraw() { drawn++; }, openRun() {}, ws, openMenu: (items, anchor) => { menus.push({ menu: items, anchor }); }, openPick() {} };
  menus.length = 0;
  held = [];
  clickStart(addOf(ADD_KIND.saved), then);
  menuOf()[0].action();
  const before = drawn;
  assert.ok(!chipsAfter()['.tm-goal-chips'].includes('3 lines'));
  release();
  await settle();
  assert.equal(drawn, before + 1);
  assert.ok(chipsAfter()['.tm-goal-chips'].includes('<span>docs/plan.md</span><span class="tm-chip-sub">3 lines</span>'));
  assert.deepEqual(startFormOf().files, [`${FOLDER}/docs/plan.md`, `${FOLDER}/missing.md`]);
});

/**
 * The page as mounted: its main part draws the start page through the real drawStart. Setting innerHTML takes the old Add
 * chips out and puts new ones in, as in the app; drawStart puts the old ones back. A chip is an element to
 * openPopover (nodeType), and counts how often a popup is placed against it.
 */
function mountedPage() {
  const page = { draws: 0, chips: '', add: null, placed: 0 };
  const newAdd = () => {
    const button = {
      nodeType: 1, isConnected: true, dataset: { tmStart: 'add', kind: ADD_KIND.issues }, ownerDocument: globalThis.document, classList: { add() {}, remove() {}, contains: () => false }, matches: () => false,
      getBoundingClientRect: () => { page.placed++; return { top: 300, bottom: 328, left: 40, right: 100, width: 60, height: 28 }; },
      closest: selector => (selector === '[data-tm-start]' ? button : selector === '.tm-main' ? main : null),
      replaceWith: kept => { kept.isConnected = true; page.add = kept; },
    };
    return button;
  };
  const main = {
    set innerHTML(html) { page.draws++; if (page.add) page.add.isConnected = false; page.add = newAdd(); },
    querySelector: selector => (selector === '.tm-adds' ? page.add : selector === '.tm-goal-chips' ? { set innerHTML(html) { page.chips = html; } } : element()),
  };
  page.main = main;
  page.redraw = () => drawStart(main, ws);
  page.redraw();
  return page;
}

/** A click on the mounted page's GitHub issue chip, with the real render and the real pick popup; its list element is returned. */
function openIssueListOn(page) {
  const popup = element('popup');
  const list = { innerHTML: '' };
  popup.querySelector = selector => (selector === '.tm-pick-list' ? list : element());
  const make = globalThis.document.createElement;
  globalThis.document.createElement = () => popup;
  const then = { redraw: page.redraw, openRun() {}, ws, openMenu() {}, openPick: anchor => openPickList(anchor, ws, then) };
  clickStart(page.add, then);
  return { list, then, restore: () => { globalThis.document.createElement = make; } };
}

test('with the issue list open, the first issue answer, a file drop, a saved goal count and a teams change keep the same Add chips and place the list against it', async () => {
  freshForm();
  const page = mountedPage();
  const anchor = page.add;
  held = [];
  // A saved goal opened, its files being counted; then the issue list is opened and a file dropped, all still on their way.
  openStart(ws.id, { files: [`${FOLDER}/docs/plan.md`, `${FOLDER}/missing.md`] }, page.redraw);
  const open = openIssueListOn(page);
  try {
    void dropStart([`${FOLDER}/docs/other.md`], page.redraw);
    // The teams changed while the host's answers are still on their way: the page is drawn again, the chips kept.
    const drawsBefore = page.draws;
    page.redraw();
    assert.equal(page.draws, drawsBefore + 1);
    assert.equal(page.add, anchor);
    assert.equal(anchor.isConnected, true);
    const placedOpen = page.placed;
    release();
    await settle();
    assert.match(open.list.innerHTML, /#7 Bug/);
    assert.ok(page.placed > placedOpen, 'the list was placed against the kept chip again');
    const chips = page.chips;
    assert.ok(chips.includes('<span>docs/plan.md</span><span class="tm-chip-sub">3 lines</span>'), chips);
    assert.ok(chips.includes('<span>docs/other.md</span><span class="tm-chip-sub">3 lines</span>'), chips);
    assert.ok(chips.includes('<span>missing.md</span><span class="ic">'), 'the missing file stays, with no count');

    assert.equal(page.add, anchor);
    assert.equal(anchor.isConnected, true);
    assert.equal(page.draws, drawsBefore + 1, 'the answers drew nothing of the page');
  } finally {
    open.restore();
  }
});

test('a second pick list replaces the first, and the first one closing leaves the second updating', async () => {
  freshForm();
  const page = mountedPage();
  const first = openIssueListOn(page);
  first.restore();
  held = [];
  const second = openIssueListOn(page);
  try {
    release();
    await settle();
    assert.match(second.list.innerHTML, /#7 Bug/);
  } finally {
    second.restore();
  }
});

test('with no list open, an answer from the host draws the page', async () => {
  freshForm();
  const page = mountedPage();
  const before = page.draws;
  await dropStart([`${FOLDER}/a.md`], page.redraw);
  assert.equal(page.draws, before + 1);
});

test('Saved goal picked before the host has sent the goals shows Loading, then the goals when they arrive', () => {
  freshForm();
  savedGoals.loaded = false;
  savedGoals.list = [];
  menus.length = 0;
  press(addOf(ADD_KIND.saved));
  assert.deepEqual(menuOf().map(e => [e.label, e.disabled]), [['Loading', true]]);
  savedGoals.list = [{ id: 's3', name: 'Late goal', goal: 'G', files: [], tasks: [], issues: [], teamId: 'other', folder: FOLDER, branch: '', check: '' }];
  savedGoals.loaded = true;
  emit(EVENTS.savedGoals);
  assert.deepEqual(menuOf().map(e => e.label), ['Late goal']);
});

// + menu B: Start a team run opens a submenu of ways in.
const GOAL = { id: 's1', name: 'Bump dependencies', goal: 'Saved words', files: ['D:/a.md'], tasks: ['k2'], issues: [], teamId: 'other', folder: 'D:/saved', branch: 'dev', check: 'make' };
/** What each event asked for, whole. */
const listenForDetails = () => {
  const asked = [];
  on(EVENTS.startRun, detail => asked.push(detail));
  return asked;
};

test('the Start a team run submenu lists the four ways in, then a Saved goals heading with each goal and its team', () => {
  resetWorkspace();
  savedGoals.loaded = true;
  savedGoals.list = [GOAL];
  const items = teamRunMenuItems('w1');
  assert.deepEqual(items.map(e => e.label), ['Write a goal', 'From a Markdown file', 'From a To do task', 'From a GitHub issue', 'Saved goals', 'Bump dependencies']);
  assert.equal(items[4].heading, true);
  assert.equal(items[5].detail, 'Other');
  assert.ok(items[0].icon.includes('circle'), 'the team icon');
});

test('the submenu entries start the run page: Write a goal as today, the others with what to add or fill in', () => {
  resetWorkspace();
  savedGoals.loaded = true;
  savedGoals.list = [GOAL];
  const asked = listenForDetails();
  const items = teamRunMenuItems('w1');
  for (const i of [0, 1, 2, 3, 5]) items[i].action();
  assert.deepEqual(asked.slice(-5), ['w1', { workspace: 'w1', add: 'file' }, { workspace: 'w1', add: 'todo' }, { workspace: 'w1', add: 'issues' },
    { workspace: 'w1', goal: GOAL }]);
});

test('with no saved goal the submenu says so under its heading, and before the host answers it says Loading', () => {
  resetWorkspace();
  savedGoals.list = [];
  savedGoals.loaded = true;
  assert.deepEqual(teamRunMenuItems('w1').slice(4).map(e => [e.label, e.disabled]), [['Saved goals', undefined], ['No saved goals', true]]);
  savedGoals.loaded = false;
  assert.deepEqual(teamRunMenuItems('w1').slice(5).map(e => [e.label, e.disabled]), [['Loading', true]]);
});

test('the + menu entry keeps its name and data-new, and says it opens more', () => {
  resetWorkspace();
  renderNewMenu();
  assert.match(byId['profile-items'].innerHTML, /data-new="teamRun" aria-haspopup="menu">[\s\S]*?<span class="menu-label">Team run<\/span>\s*<button class="menu-pin"(?:(?!<\/button>)[\s\S])*<\/button>\s*<span class="new-arrow">›<\/span>/);
});

test('addFrom opens the Add menu on a source: the file asks first, a task or issue opens its list', async () => {
  freshForm();
  const anchor = { id: 'add' };
  const main = { querySelector: () => anchor };
  pickOpened = 0;
  const then = { redraw() {}, openRun() {}, ws, openMenu() {}, openPick: a => { assert.equal(a, anchor); pickOpened++; } };
  addFrom('todo', main, then);
  assert.equal(pickOpened, 1);
  addFrom('issues', main, then);
  assert.equal(pickOpened, 2);
  await settle();
  assert.ok(sent.some(m => m.type === 'github:issues'));
  sent.length = 0;
  addFrom('file', main, then);
  await settle();
  assert.ok(sent.some(m => m.type === 'startFiles:pick'));
  assert.deepEqual(startFormOf().files, [`${FOLDER}/docs/plan.md`]);
});

// The submenu as the page builds it: its rows are the elements popups.js makes, clicked and keyed as a user would.
/** Runs fn while the elements the page creates are collected, the menu first, then a row for each entry. */
function collecting(fn) {
  const made = [];
  const make = globalThis.document.createElement;
  globalThis.document.createElement = () => {
    const el = element();
    el.focused = 0;
    el.focus = function () { this.focused++; };
    // The menu finds its rows as the page does: the buttons the page made in it.
    if (!made.length) el.querySelectorAll = () => rowsOf(made);
    made.push(el);
    return el;
  };
  try { fn(); } finally { globalThis.document.createElement = make; }
  return made;
}
/** The rows of a submenu made while collecting: its buttons, not its heading or detail lines. */
const rowsOf = made => made.slice(1).filter(el => String(el.className).startsWith('menu-row'));
/** The + menu's find box, counting how often it gets the keys. */
const findBox = byId['new-find'];
findBox.focused = 0;
findBox.focus = () => { findBox.focused++; };
/** The + menu's Team run row as a click or the pointer finds it, in the list drawn last. */
const teamRunRow = () => target({ '.new-row': { dataset: { i: /data-i="(\d+)" data-new="teamRun"/.exec(byId['profile-items'].innerHTML)[1] } } });
/** The menu drawn anew, and its Team run clicked. */
const openFlyout = () => { findBox.listeners.input[0](); return collecting(() => byId['profile-items'].listeners.click[0]({ target: teamRunRow() })); };
const rowOf1 = (made, i) => made[1 + i].listeners.click[0];

test('each submenu row, clicked in the real submenu, does what its entry says', () => {
  resetWorkspace();
  savedGoals.loaded = true;
  savedGoals.list = [GOAL];
  const asked = listenForDetails();
  for (const i of [0, 1, 2, 3, 5]) rowOf1(openFlyout(), i)();
  assert.deepEqual(asked.slice(-5), ['w1', { workspace: 'w1', add: 'file' }, { workspace: 'w1', add: 'todo' }, { workspace: 'w1', add: 'issues' },
    { workspace: 'w1', goal: GOAL }]);
});

test('Left and Escape close the submenu and give the keys back to the find box, the + menu staying open', () => {
  resetWorkspace();
  byId['profile-menu'].hidden = false;
  const made = openFlyout();
  assert.ok(isOpen(made[0]));
  findBox.focused = 0;
  made[0].listeners.keydown[0]({ key: 'ArrowLeft', preventDefault() {} });
  assert.deepEqual([isOpen(made[0]), findBox.focused], [false, 1]);
  const again = openFlyout();
  closePopover(again[0]); // what Escape does: the top popover closes
  assert.equal(findBox.focused, 2);
});

test('one submenu is open at a time, a click on its row leaves it open, and typing in the + menu closes it', () => {
  resetWorkspace();
  const first = openFlyout();
  const second = openFlyout();
  assert.deepEqual([isOpen(first[0]), isOpen(second[0])], [false, true]);
  assert.deepEqual(collecting(() => byId['profile-items'].listeners.click[0]({ target: teamRunRow() })), []);
  assert.deepEqual([isOpen(second[0]), rowsOf(second)[0].focused], [true, 1]); // and gets the keys
  findBox.value = 'team';
  findBox.listeners.input[0]();
  assert.equal(isOpen(second[0]), false);
  findBox.value = '';
});

test('the + menu drawn again (profiles or settings changed) closes the submenu, so no key goes to a button that is gone', () => {
  resetWorkspace();
  byId['profile-menu'].hidden = false;
  const made = openFlyout();
  assert.ok(isOpen(made[0]));
  renderNewMenu(); // nothing it shows changed
  assert.equal(isOpen(made[0]), true);
  state.profiles = [...state.profiles, { id: 'new', name: 'New', icon: 'cmd' }];
  renderNewMenu();
  assert.equal(isOpen(made[0]), false);
  state.profiles = state.profiles.slice(0, -1);
});

test('pointing at Team run opens its submenu and leaves the keys in the find box; Right puts them in it', () => {
  resetWorkspace();
  findBox.value = 'team run';
  findBox.selectionStart = findBox.value.length;
  findBox.listeners.input[0](); // Team run is the best match, so it's picked
  const pointed = collecting(() => byId['profile-items'].listeners.mousemove.at(-1)({ target: teamRunRow() }));
  assert.deepEqual([isOpen(pointed[0]), rowsOf(pointed).some(row => row.focused)], [true, false]);
  const right = { key: 'ArrowRight', prevented: false, preventDefault() { this.prevented = true; } };
  findBox.selectionStart = 2; // inside what's typed, Right moves the caret
  findBox.listeners.keydown.at(-1)(right);
  assert.equal(right.prevented, false);
  findBox.selectionStart = findBox.value.length;
  const keyed = collecting(() => findBox.listeners.keydown.at(-1)(right));
  assert.deepEqual([isOpen(pointed[0]), isOpen(keyed[0]), right.prevented], [false, true, true]);
  findBox.value = '';
});

test('saved goals that arrive while the submenu is open replace its Loading, in the one submenu, the keys staying on their row', () => {
  resetWorkspace();
  savedGoals.loaded = false;
  savedGoals.list = [];
  const first = openFlyout();
  assert.ok(isOpen(first[0]));
  // The keys are on From a GitHub issue (the fourth row) when the goals arrive.
  globalThis.document.activeElement = rowsOf(first)[3];
  const asked = listenForDetails();
  const later = collecting(() => {
    savedGoals.list = [GOAL];
    savedGoals.loaded = true;
    emit(EVENTS.savedGoals);
  });
  assert.deepEqual([isOpen(first[0]), isOpen(later[0])], [false, true]);
  assert.deepEqual(rowsOf(later).map(row => row.focused), [0, 0, 0, 1, 0, 0]);
  rowOf1(later, 5)();
  assert.deepEqual(asked.at(-1), { workspace: 'w1', goal: GOAL });
  delete globalThis.document.activeElement;
});

// Opening a saved goal asks GitHub about each of its issues, by repository and number (not the picker's first page).
const issueAnswers = { 3: { error: 'HTTP 404: Not Found (https://api.github.com/repos/o/r/issues/3)' }, 2: { error: "GraphQL: Could not resolve to a Repository with the name o/r." }, 6: { error: 'HTTP 502: timed out' }, 5: { state: 'open', title: 'Moved here', url: 'https://github.com/x/y/issues/5' }, 8: { state: 'open', title: 'Redirected', number: 5 }, 7: { state: 'open', title: 'Bug' }, 42: { state: 'open', title: 'Far down the list' }, 9: { state: 'closed', title: 'Done' } };
/** Reopens a saved goal with these issues, GitHub answering from issueAnswers (a number not there is gone). */
async function reopenWith(refs, { tasks = [] } = {}) {
  const plain = ANSWERS['github:issue'];
  ANSWERS['github:issue'] = m => (issueAnswers[m.number]?.error ? { error: issueAnswers[m.number].error } : issueAnswers[m.number] ? { data: { ...ISSUE, number: m.number, url: `https://github.com/o/r/issues/${m.number}`, ...issueAnswers[m.number] } } : { error: 'GraphQL: Could not resolve to an Issue with the number of 404. (repository.issue)' });
  freshForm();
  savedGoals.loaded = true;
  savedGoals.list = [{ id: 's9', name: 'Mixed', goal: 'Words', files: [], tasks, issues: refs, teamId: TEAM, folder: FOLDER, branch: '', check: '' }];
  menus.length = 0;
  press(addOf(ADD_KIND.saved));
  menuOf()[0].action();
  return () => { ANSWERS['github:issue'] = plain; };
}

test('a reopened saved goal keeps an open issue that is not on the first page of the folder\'s issues, with its title', async () => {
  const restore = await reopenWith(['o/r#7', 'o/r#42']);
  await settle();
  restore();
  assert.deepEqual(startFormOf().issues, [7, 42]);
  assert.match(chipsAfter()['.tm-goal-chips'], /#42 Far down the list/);
});

test('a reopened saved goal leaves out a closed, deleted or other repository\'s issue and says so in one line', async () => {
  const restore = await reopenWith(['o/r#7', 'o/r#9', 'o/r#404', 'x/y#7'], { tasks: ['k1', 'gone'] });
  await settle();
  restore();
  assert.deepEqual(startFormOf().issues, [7]);
  assert.deepEqual(startFormOf().tasks, ['k1']);
  const html = []; drawStart({ querySelector: () => element(), set innerHTML(v) { html.push(v); } }, ws);
  assert.match(html[0], /Left out, as they are done or gone: 1 task, 3 issues\./);
});

test('Start waits for the issues of a reopened saved goal to be checked, so a closed one is never started from', async () => {
  held = [];
  const restore = await reopenWith(['o/r#7', 'o/r#9']);
  press(actOf('start'));
  await settle();
  assert.equal(startBody().length, 0);
  release();
  await settle();
  restore();
  assert.equal(startBody().length, 1);
  assert.deepEqual(startBody()[0].alsoTasks, []);
  assert.equal(startBody()[0].todoTask, 'k3'); // issue 7's task; issue 9 was closed and is not in the run
  assert.ok(!sent.some(m => m.type === 'github:issue' && m.number === 9 && sent.findIndex(x => x.type === 'team:start') < sent.indexOf(m)));
});

test('opening the issue picker while a reopened goal\'s issues are checked does not cancel the check', async () => {
  held = [];
  const restore = await reopenWith(['o/r#7', 'o/r#42']);
  press(sourceOf('issues'));
  typed('search', 'bug');
  release();
  await settle();
  restore();
  assert.deepEqual(startFormOf().issues, [7, 42]);
});

test('an issue GitHub answers with from another repository or another number is not the saved one, and is left out', async () => {
  const restore = await reopenWith(['o/r#5', 'o/r#8', 'o/r#7']);
  await settle();
  restore();
  assert.deepEqual(startFormOf().issues, [7]);
});

test('Start pressed while a reopened goal is checked starts nothing when another goal has been opened meanwhile', async () => {
  held = [];
  const restore = await reopenWith(['o/r#7']);
  press(actOf('start'));
  openStart('w1', { goal: 'Another goal', team: TEAM, folder: FOLDER });
  release();
  await settle();
  restore();
  assert.equal(startBody().length, 0);
  assert.deepEqual(opened, []);
});

/** Presses Save goal, as the real button does; the popover it opens, so its Save button can be pressed. */
function pressSave(name) {
  const made = [];
  const create = globalThis.document.createElement;
  globalThis.document.createElement = () => { const el = element(); made.push(el); return el; };
  const anchor = { nodeType: 1, closest: () => null, matches: () => false, parentElement: null, dataset: { tmStart: 'save' }, classList: { add() {}, remove() {} }, ownerDocument: globalThis.document, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10, x: 0, y: 0 }) };
  press(target({ '[data-tm-start]': anchor }));
  globalThis.document.createElement = create;
  const pop = made[0];
  pop.querySelector = selector => (selector === '[data-save-name]' ? { value: name, select() {}, focus() {} } : null);
  const clickSave = () => pop.listeners.click[0]({ target: { closest: () => ({ dataset: { save: 'save' } }) } });
  /** Enter, as the popover's keydown handler gets it from the element that has the focus. */
  clickSave.enterOn = (/** @type {'name' | 'button'} */ where) => pop.listeners.keydown[0]({ key: 'Enter', target: { closest: selector => (where === 'name' && selector === '[data-save-name]' ? {} : null) } });
  return clickSave;
}

test('Save goal pressed while a reopened goal is checked keeps the issues that are still open', async () => {
  held = [];
  ANSWERS['savedGoals:save'] = () => ({ type: 'team:done', error: null });
  const restore = await reopenWith(['o/r#7', 'o/r#9']);
  const save = pressSave('Again');
  save();
  await settle();
  assert.equal(sent.filter(m => m.type === 'savedGoals:save').length, 0);
  release();
  await settle();
  restore();
  delete ANSWERS['savedGoals:save'];
  assert.deepEqual(sent.filter(m => m.type === 'savedGoals:save').map(m => [m.goal.name, m.goal.issues]), [['Again', ['o/r#7']]]);
});

test('a replacement draft starts at once while the old one still waits for GitHub, and the old one starts nothing', async () => {
  held = [];
  const restore = await reopenWith(['o/r#7']);
  press(actOf('start')); // the old draft, waiting for its issue check
  openStart('w1', { goal: 'Replacement', team: TEAM, folder: FOLDER });
  press(actOf('start'));
  await settle();
  assert.deepEqual(startBody().map(b => b.goal), ['Replacement']);
  release();
  await settle();
  restore();
  assert.equal(startBody().length, 1);
});

test('with GitHub not available the saved issues are not added, the note says why, and saving again keeps no half reference', async () => {
  const status = ANSWERS['github:status'];
  ANSWERS['github:status'] = () => ({ data: { available: false, reason: null } });
  forgetGitHub();
  ANSWERS['savedGoals:save'] = () => ({ type: 'team:done', error: null });
  const restore = await reopenWith(['o/r#7']);
  await settle();
  const html = []; drawStart({ querySelector: () => element(), set innerHTML(v) { html.push(v); } }, ws);
  pressSave('Again')();
  await settle();
  restore();
  ANSWERS['github:status'] = status;
  forgetGitHub();
  delete ANSWERS['savedGoals:save'];
  assert.deepEqual(startFormOf().issues, []);
  assert.match(html[0], /Left out, GitHub is not available: 1 issue./);
  assert.deepEqual(sent.filter(m => m.type === 'savedGoals:save').map(m => m.goal.issues), [[]]);
});

test('Save goal keeps a picked issue with its own repository, whatever repository a refreshed GitHub status reports', async () => {
  freshForm();
  press(sourceOf('issues'));
  await settle();
  press(rowOf('issues', '7'));
  const status = ANSWERS['github:status'];
  ANSWERS['github:status'] = () => ({ data: { available: true, repo: 'x/y', defaultBranch: 'main' } }); // refreshed: another repository
  forgetGitHub();
  ANSWERS['savedGoals:save'] = () => ({ type: 'team:done', error: null });
  pressSave('Again')();
  await settle();
  ANSWERS['github:status'] = status;
  forgetGitHub();
  delete ANSWERS['savedGoals:save'];
  assert.deepEqual(sent.filter(m => m.type === 'savedGoals:save').map(m => m.goal.issues), [['o/r#7']]);
});

test('a Start whose answer comes after a replacement draft opened does not clear it or open its run', async () => {
  freshForm();
  typed('folder', FOLDER);
  inputStart({ classList: { contains: c => c === 'tm-goal-box' }, value: 'First goal', dataset: {} }, () => {});
  held = [];
  press(actOf('start'));
  await settle();
  assert.equal(startBody().length, 1); // sent, its answer held
  openStart('w1', { goal: 'Replacement', team: TEAM, folder: FOLDER });
  release();
  await settle();
  assert.deepEqual(opened, []);
  assert.equal(startFormOf().goal, 'Replacement');
  assert.equal(startFormOf().ws, 'w1');
});

test('the rendered + submenu opens a saved goal as Add does: chips without the closed, missing or taken ones, and the note', async () => {
  const plain = ANSWERS['github:issue'];
  ANSWERS['github:issue'] = m => (issueAnswers[m.number] ? { data: { ...ISSUE, number: m.number, url: `https://github.com/o/r/issues/${m.number}`, ...issueAnswers[m.number] } } : { error: 'Could not resolve to an Issue' });
  freshForm();
  Object.assign(teams, { runs: [{ id: 'run9', state: 'running', members: [], inbox: [], todo: { task: 'k1' }, alsoTodo: ['deleted'] }] }); // a team has k1, and still lists a task that is deleted
  savedGoals.loaded = true;
  savedGoals.list = [{ ...GOAL, tasks: ['k2', 'gone', 'k1', 'deleted'], issues: ['o/r#7', 'o/r#9', 'o/r#404'] }];
  const made = openFlyout();
  rowOf1(made, 5)(); // the saved goal, in the rendered submenu
  await settle();
  ANSWERS['github:issue'] = plain;
  const chips = chipsAfter()['.tm-goal-chips'];
  assert.match(chips, /Second./);
  assert.match(chips, /#7 Bug/);
  assert.doesNotMatch(chips, /First task|#9|#404/);
  const html = []; drawStart({ querySelector: () => element(), set innerHTML(v) { html.push(v); } }, ws);
  assert.match(html[0], /Left out, as they are done or gone: 2 tasks, 2 issues. Left out, as a team has it already: 1 task./);
});

test('Enter on the focused Save button, which then clicks, writes the goal once; Enter in the name saves too; a second press while it is written adds nothing', async () => {
  freshForm();
  ANSWERS['savedGoals:save'] = () => ({ type: 'team:done', error: null });
  const save = pressSave('Again');
  save.enterOn('button'); // the button's own click follows
  save();
  save();
  await settle();
  assert.equal(sent.filter(m => m.type === 'savedGoals:save').length, 1);
  const named = pressSave('Named');
  named.enterOn('name');
  named.enterOn('name');
  await settle();
  delete ANSWERS['savedGoals:save'];
  assert.deepEqual(sent.filter(m => m.type === 'savedGoals:save').map(m => m.goal.name), ['Again', 'Named']);
});

test('a goal being saved is not saved again from another Save goal popover for the same draft, even before the host has answered', async () => {
  freshForm();
  held = []; // a slow host
  ANSWERS['savedGoals:save'] = () => ({ type: 'team:done', error: null });
  pressSave('First')();
  await settle();
  pressSave('Second')(); // dismissed with Escape, opened again, submitted before the first answer
  await settle();
  release();
  await settle();
  delete ANSWERS['savedGoals:save'];
  assert.deepEqual(sent.filter(m => m.type === 'savedGoals:save').map(m => m.goal.name), ['First']);
});

test('an issue lookup that fails (a timeout, signed out) is not called done or gone: it is told as not checked, and a missing one still is gone', async () => {
  const restore = await reopenWith(['o/r#7', 'o/r#6', 'o/r#404']);
  await settle();
  restore();
  assert.deepEqual(startFormOf().issues, [7]);
  const html = []; drawStart({ querySelector: () => element(), set innerHTML(v) { html.push(v); } }, ws);
  assert.match(html[0], /Left out, as it is done or gone: 1 issue. Left out, GitHub is not available: 1 issue./);
});

test('a repository-level 404 after a successful status does not confirm an issue is gone: it is told as not checked', async () => {
  const restore = await reopenWith(['o/r#7', 'o/r#3', 'o/r#2']);
  await settle();
  restore();
  assert.deepEqual(startFormOf().issues, [7]);
  const html = []; drawStart({ querySelector: () => element(), set innerHTML(v) { html.push(v); } }, ws);
  assert.match(html[0], /^(?!.*done or gone).*Left out, GitHub is not available: 2 issues./s);
});

test('the new run\'s bar holds only its close cross: the name is the page\'s title, typed there, and the workspace is under it', () => {
  const html = startTopHtml();
  assert.doesNotMatch(html, /tm-caption/);
  freshForm();
  typed('check', 'npm test'); // a typed check is not asked of the host
  typed('caption', 'Speed <pass>');
  assert.match(drawnStart(), /<input class="ew-title tm-caption" data-tm-field="caption" value="Speed &lt;pass&gt;" placeholder="New team run"[^]*In Termilly\. Nothing changes before you approve the plan\./);
  assert.doesNotMatch(html, /tm-meta|tm-ws-dot/);
  assert.match(html, /<button class="pane-btn" data-tm-start="cancel" title="Cancel"/, 'a close cross cancels, as the Cancel button does');
});

test('the teams are chips, the picked one on, with its members under them; Manage teams opens Settings', () => {
  freshForm();
  typed('check', 'npm test'); // a typed check is not asked of the host
  const on = () => [...drawnStart().matchAll(/<button class="ew-chip([^"]*)" data-tm-start="team" data-id="(\w+)" aria-pressed="(\w+)"/g)].map(m => [m[2], m[1].trim(), m[3]]);
  assert.deepEqual(on(), [[TEAM, 'ew-default', 'true'], ['other', '', 'false']]);
  press(teamOf('other'));
  assert.deepEqual(on(), [[TEAM, '', 'false'], ['other', 'ew-default', 'true']]);
  const asked = [];
  listen(EVENTS.openSettings, section => asked.push(section));
  press(actOf('manageTeams'));
  assert.deepEqual(asked, ['teams']);
});

test('a redraw leaves the keyboard and the caret where you type', () => {
  freshForm();
  typed('check', 'npm test'); // a typed check is not asked of the host
  const calls = [];
  const box = { dataset: {}, classList: { contains: c => c === 'tm-goal-box' }, selectionStart: 2, selectionEnd: 5 };
  const again = { focus: how => calls.push(['focus', how]), setSelectionRange: (...at) => calls.push(['caret', ...at]) };
  const main = { innerHTML: '', ownerDocument: { activeElement: box }, contains: el => el === box, querySelector: s => (s === '.tm-goal-box' ? again : null) };
  drawStart(main, ws);
  assert.deepEqual(calls, [['focus', { preventScroll: true }], ['caret', 2, 5]]);
});

test('a redraw keeps the page scrolled where it was and the goal as tall as you made it', () => {
  freshForm();
  typed('check', 'npm test'); // a typed check is not asked of the host
  let box = { style: { height: '200px' }, scrollTop: 35 };
  let top = 90;
  const page = {
    get scrollTop() { return top; },
    // The browser clamps scrolling until the enlarged goal makes the page tall enough.
    set scrollTop(value) { top = Math.min(value, box.style.height ? 100 : 0); },
  };
  drawStart({
    set innerHTML(html) { top = 0; box = { style: { height: '' }, scrollTop: 0 }; },
    querySelector: s => ({ '.tm-start': page, '.tm-goal-box': box })[s] ?? null,
  }, ws);
  assert.deepEqual([top, box.style.height, box.scrollTop], [90, '200px', 35]);
});

// Allow everything on the start page: members run every command without asking.
const ALLOW = target({ '[data-tm-field="allowEverything"]': {} });
const drawnStart = () => { const html = []; drawStart({ querySelector: () => element(), set innerHTML(v) { html.push(v); } }, ws); return html[0]; };

// Drawn only after Start: drawing asks the host for the folder's check, which this host never answers, and Start waits for it.
test('Allow everything is off by default: Start sends no flag and the switch shows off', async () => {
  freshForm();
  assert.equal(startFormOf().allowEverything, false);
  inputStart(input('tm-goal-box', 'Make it'), () => {});
  press(actOf('start'));
  await settle();
  assert.equal('allowEverything' in startBody()[0], false);
  freshForm();
  assert.match(drawnStart(), /aria-checked="false" data-tm-field="allowEverything" title="Members run every command without asking. You still approve the plan and the end."><span class="switch"><span><\/span><\/span>Allow everything</);
});

test('Allow everything switched on is sent with the start and shows on; the next run\'s form starts off', async () => {
  freshForm();
  press(ALLOW);
  inputStart(input('tm-goal-box', 'Make it'), () => {});
  press(actOf('start'));
  await settle();
  assert.equal(startBody()[0].allowEverything, true);
  drawnStart(); // the started run's form was let go: the next one is new
  assert.equal(startFormOf().allowEverything, false);
});

test('Allow everything switched on shows on', () => {
  freshForm();
  typed('check', 'npm test'); // a typed check is not asked of the host
  press(ALLOW);
  assert.match(drawnStart(), /aria-checked="true" data-tm-field="allowEverything"/);
});

test('Allow everything comes after the terminals switch', () => {
  freshForm();
  const html = drawnStart();
  assert.ok(html.indexOf('data-tm-field="show"') < html.indexOf('data-tm-field="allowEverything"'));
});

test('a saved goal with Allow everything fills the switch again; a prefill without it starts off, a bare open keeps it', () => {
  freshForm();
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { saved: { ...SAVED, allowEverything: true } } });
  assert.equal(startFormOf().allowEverything, true);
  emit(EVENTS.startRun, ws.id);
  assert.equal(startFormOf().allowEverything, true);
  emit(EVENTS.startRun, { workspace: ws.id, prefill: { saved: SAVED } });
  assert.equal(startFormOf().allowEverything, false);
});

test('Save goal is a link on the left, then Cancel and Start; a click puts the draft away and leaves the page', () => {
  freshForm();
  typed('goal', 'Half a thought');
  const html = []; drawStart({ querySelector: () => element(), set innerHTML(v) { html.push(v); } }, ws);
  assert.match(html.at(-1), /<button class="ew-link tm-save-button"[^>]*>.*Save goal<\/button><span class="ew-gap"><\/span><button class="btn tm-cancel-button" data-tm-start="cancel">Cancel<\/button><button class="btn primary tm-start-button"/);
  let left = 0;
  clickStart(actOf('cancel'), { redraw() {}, openRun() {}, ws, openMenu() {}, openPick() {}, leave: () => { left++; } });
  assert.equal(left, 1, 'the page goes back to the terminals');
  assert.equal(startFormOf().ws, '', 'the draft is put away, as its row\'s cross does');
  beginStart(ws);
  assert.equal(startFormOf().goal, '', 'opened again, the page starts empty');
});
