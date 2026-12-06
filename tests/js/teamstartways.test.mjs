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
const { state, emit, on, EVENTS } = await import(`${js}store.js`);
const { teams } = await import(`${js}teamstate.js`);
const { beginStart, inputStart, clickStart, drawPickList } = await import(`${js}teamstart.js`);
const { runRowsHtml } = await import(`${js}teamrows.js`);
const { makeOther, MAKE, renderNewMenu } = await import(`${js}newmenu.js`);
const { pageHtml } = await import(`${js}emptyworkspace.js`);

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

test('a picked issue is read in full and goes along as its linked To do task; picked twice it goes in once', async () => {
  freshForm();
  press(sourceOf('issues'));
  await settle();
  press(rowOf('issues', '7'));
  press(rowOf('todo', 'k3'));
  press(actOf('start'));
  await settle();

  assert.ok(sent.some(m => m.type === 'github:issue' && m.number === 7));
  assert.deepEqual(startBody().map(b => [b.todoTask, b.alsoTasks, b.goal]), [['k3', [], '#7 Bug']]);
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

test('every way in asks for the start page with EVENTS.startRun, with the workspace or none for the one in front', () => {
  resetWorkspace();
  /** @type {any[]} */
  const asked = [];
  on(EVENTS.startRun, workspace => asked.push(workspace));
  makeOther(MAKE.teamRun, 'w1');
  makeOther(MAKE.teamRun, undefined);
  assert.deepEqual(asked, ['w1', 'w1']); // none: the menu's workspace, else the one in front
  emit(EVENTS.startRun);
  assert.deepEqual(asked, ['w1', 'w1', undefined]); // the palette's and the sidebar's emit as they always did
});

test('the + menu lists Start a team run among Agents and teams, after the worktree and before New team', () => {
  resetWorkspace();
  const menu = byId['profile-menu'];
  const click = menu.listeners.click[0];
  click({ target: target({ '[data-new-kind]': { dataset: { newKind: 'agents' } } }) });
  renderNewMenu();
  const html = byId['profile-items'].innerHTML;
  const names = [...html.matchAll(/data-new="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(names, [MAKE.worktree, MAKE.teamRun, MAKE.team]);
  assert.match(html, /<span class="name">Start a team run<\/span>/);
});

test('the empty workspace page has a Start a team run chip that makes the same entry', () => {
  resetWorkspace();
  assert.match(pageHtml(ws), /<button class="ew-chip" data-ew-make="teamRun">[\s\S]*<span class="ew-name">Start a team run<\/span>/);
  assert.match(pageHtml(ws), /data-ew-make="worktree"/);
});
