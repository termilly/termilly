// Tests for what's under a run's Map or Line (src/Termilly.Desktop/wwwroot/js/teamrunparts.js): the order of the page's
// parts, Tasks and Activity folding, Tasks following the terminals, and what a redraw keeps.
// Run with: node --test tests/js/teamrununder.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { drawRun, clickRun, showSummary } = await import(`${js}/teamrun.js`);
const { foldsOf } = await import(`${js}/teamfolds.js`);
const { state } = await import(`${js}/store.js`);

/** An element that keeps the markup it was last given and its classes; `found` answers its selectors. */
const part = () => {
  const classes = new Set();
  const el = /** @type {any} */ ({
    html: '', found: {}, classes, childNodes: [], scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientWidth: 800, dataset: {},
    set innerHTML(drawn) { el.html = drawn; }, get innerHTML() { return el.html; },
    appendChild(/** @type {any} */ node) { if (typeof node === 'string') el.html = node; },
    append() {}, addEventListener() {}, style: {}, offsetHeight: 0, querySelectorAll: () => [], setAttribute() {}, contains: () => false,
    classList: { toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => (on ? classes.add(c) : classes.delete(c)), add() {}, remove() {}, contains: (/** @type {string} */ c) => classes.has(c) },
    querySelector: (/** @type {string} */ s) => el.found[s] ?? (s === '.tm-canvas' ? part() : null),
    ownerDocument: { createElement: () => { const template = { content: { childNodes: /** @type {string[]} */ ([]) }, set innerHTML(/** @type {string} */ h) { template.content.childNodes = [h]; } }; return template; } },
  });
  return el;
};

const member = (/** @type {string} */ id, /** @type {string} */ role, more = {}) => ({ id, role, name: id, agent: 'claude', state: 'waiting', task: null, shown: false, ...more });
const LONG = `First line\n${'more of it '.repeat(30)}`;

/** A run's page: draws and clicks a run, and reads its parts. @param {string} id @param {any} [more] */
function pageOf(id, more = {}) {
  const run = /** @type {any} */ ({
    id, name: 'Export', title: '', goal: 'Export', planNote: '', state: 'running', check: '', teamBranch: 'team/export', folder: 'D:/x',
    team: { name: 'Full team', asks: {}, costLimit: 0 }, cost: 0, started: '2026-12-07T09:00:00Z', files: [], accepted: [], inbox: [], alsoTodo: [],
    tasks: [{ number: 1, title: 'Export a page', state: 'working', after: [], member: 'b1', role: 'builder', details: '' }],
    members: [member('b1', 'builder')],
    messages: [{ from: 'b1', to: 'you', kind: 'note', text: LONG, at: '2026-12-07T10:00:00Z' }],
    ...more,
  });
  const parts = /** @type {Record<string, any>} */ ({});
  const main = part();
  let shell = '';
  main.querySelector = (/** @type {string} */ s) => (parts[s] ??= part());
  Object.defineProperty(main, 'innerHTML', { set: (/** @type {string} */ h) => { shell = h; } });
  main.contains = (/** @type {any} */ node) => Object.values(parts).includes(node);
  const draw = () => drawRun(main, run, { all: false });
  const click = (/** @type {Record<string, string>} */ data, /** @type {Record<string, any>} */ around = {}) => {
    const button = { dataset: data, closest: (/** @type {string} */ s) => around[s] ?? null };
    clickRun(run, /** @type {any} */ ({ closest: (/** @type {string} */ s) => (s === '[data-tm]' ? button : null) }), draw);
  };
  /** Shows or hides the member's terminal as the host's next snapshot would. */
  const terminal = (/** @type {boolean} */ shown) => {
    state.tabs.set(`tab-${id}`, /** @type {any} */ ({ id: `tab-${id}`, team: { run: id, member: 'b1' } }));
    run.members[0].shown = shown;
    draw();
  };
  const at = (/** @type {string} */ c) => parts[`.tm-${c}`];
  draw();
  return { run, draw, click, terminal, at, shell: () => shell };
}

test('top to bottom: asks, goal, view, Tasks, terminals, Activity; the headings are buttons', () => {
  const p = pageOf('order');
  const places = ['tm-asks', 'tm-goal', 'tm-view', 'tm-tasks', 'tm-terms', 'tm-activity'].map(c => p.shell().indexOf(`class="${c}"`));
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
  assert.ok(places.every(i => i >= 0));
  assert.match(p.shell(), /<button class="tm-act-head" data-tm="foldActivity">/);
  assert.match(p.at('tasks').html, /^<button class="tm-tasks-head" data-tm="foldTasks" aria-expanded="true">/);
});

test('Tasks start open and Activity folded; a click folds or opens each, remembered per run', () => {
  const p = pageOf('fold');
  assert.match(p.at('tasks').html, /tm-trow/);
  assert.ok(p.at('activity').classes.has('folded'));
  assert.match(p.at('act-newest').html, /<time>/);
  p.click({ tm: 'foldTasks' });
  assert.doesNotMatch(p.at('tasks').html, /tm-trow/);
  assert.match(p.at('tasks').html, /0 of 1 accepted[^]*Export a page/);
  assert.ok(!p.at('tasks').classes.has('open'));
  p.click({ tm: 'foldActivity' });
  assert.ok(!p.at('activity').classes.has('folded'));
  assert.equal(p.at('act-newest').html, '');
  assert.deepEqual([foldsOf('fold').tasks, foldsOf('fold').activity], [false, true]);
  assert.deepEqual([foldsOf('other').tasks, foldsOf('other').activity], [true, false]);
});

test('the first terminal folds Tasks and the last one hidden, or closed, opens it', () => {
  const p = pageOf('follow');
  p.terminal(true);
  assert.equal(foldsOf('follow').tasks, false);
  p.terminal(false);
  assert.equal(foldsOf('follow').tasks, true);
  p.terminal(true);
  state.tabs.delete('tab-follow');
  p.draw();
  assert.equal(foldsOf('follow').tasks, true);
});

test('Tasks you opened or folded while a terminal is shown stays as you left it', () => {
  const p = pageOf('chose');
  p.terminal(true);
  p.click({ tm: 'foldTasks' });
  p.draw();
  assert.equal(foldsOf('chose').tasks, true);
  p.click({ tm: 'foldTasks' });
  p.terminal(false);
  assert.equal(foldsOf('chose').tasks, false);
});

test('the Line has no Tasks under it, but the terminals and Activity', () => {
  const p = pageOf('line');
  p.click({ tm: 'line' });
  assert.equal(p.at('tasks').html, '');
  assert.match(p.at('act-newest').html, /<time>/);
  p.terminal(true);
  assert.equal(p.at('terms').hidden, false);
});

test('Planning, the plan and the Summary have no Tasks', () => {
  const planning = pageOf('planning', { state: 'planning' });
  assert.equal(planning.at('tasks').html, '');
  const plan = pageOf('plan', { state: 'plan-ready', inbox: [{ id: 'p1', kind: 'plan', forYou: true, answer: null, text: '', from: 'b1', task: null, at: '2026-12-07T10:00:00Z', choices: [] }] });
  assert.equal(plan.at('tasks').html, '');
  showSummary('summary');
  const summary = pageOf('summary', { state: 'done', summary: { met: true, text: '', noticed: [], tasks: [], at: '2026-12-07T12:00:00Z' } });
  assert.equal(summary.at('tasks').html, '');
});

test('a redraw keeps an opened Show, the keyboard on it, and where Activity is scrolled to', () => {
  const p = pageOf('keep');
  p.click({ tm: 'foldActivity' });
  const key = /data-key="([^"]+)"/.exec(p.at('acts').html)?.[1] ?? '';
  p.click({ tm: 'activityShow', key });
  const acts = p.at('acts');
  assert.match(acts.html, /tm-act-full/);
  let focused = 0;
  acts.found[':focus'] = { dataset: { tm: 'activityShow', key } };
  acts.found[`[data-tm="activityShow"][data-key="${key}"]`] = { focus: (/** @type {FocusOptions} */ how) => { assert.deepEqual(how, { preventScroll: true }); focused++; } };
  Object.assign(acts, { clientHeight: 100, scrollHeight: 400, scrollTop: 50 });
  p.draw();
  assert.match(acts.html, /tm-act-full/);
  assert.equal(focused, 1);
  assert.equal(acts.scrollTop, 50);
  acts.scrollTop = 300;
  acts.scrollHeight = 500;
  Object.defineProperty(acts, 'scrollHeight', { get: () => (acts.html.includes('Second') ? 600 : 400) });
  p.run.messages.push({ from: 'b1', to: 'you', kind: 'note', text: 'Second', at: '2026-12-07T10:01:00Z' });
  p.draw();
  assert.equal(acts.scrollTop, 600);
});

test('when the message whose Show had the keyboard is gone, the Activity heading takes it, without scrolling', () => {
  const p = pageOf('gone');
  p.click({ tm: 'foldActivity' });
  p.at('acts').found[':focus'] = { dataset: { tm: 'activityShow', key: 'dropped' } };
  const focused = /** @type {any[]} */ ([]);
  p.at('act-head').focus = (/** @type {FocusOptions} */ how) => focused.push(how);
  p.draw();
  assert.deepEqual(focused, [{ preventScroll: true }]);
});

test('View changes with the keyboard stays on its task as older messages drop off, else the heading takes it', () => {
  const accepted = (/** @type {number} */ number) => ({ number, title: `Task ${number}`, state: 'landed', after: [], member: 'b1', role: 'builder', details: '', acceptedByItself: true, commit: 'abc1234' });
  const said = (/** @type {number} */ task) => ({ from: 'termilly', to: 'you', kind: 'landed', text: `#${task} accepted by itself`, task, at: '2026-12-07T10:00:00Z' });
  const p = pageOf('rollover', { tasks: [accepted(1), accepted(2)], messages: [said(1), said(2)] });
  p.click({ tm: 'foldActivity' });
  const acts = p.at('acts');
  const [, tm] = /data-tm="([^"]+)" data-task="2"/.exec(acts.html) ?? [];
  assert.ok(tm, 'the accepted task has its buttons');
  // As the patch does: the very button with the keyboard becomes the next task's.
  const button = { dataset: { tm, task: '1' } };
  acts.found[':focus'] = button;
  const focused = /** @type {string[]} */ ([]);
  acts.found[`[data-tm="${tm}"][data-task="1"]`] = { focus: () => focused.push('same') };
  p.at('act-head').focus = () => focused.push('heading');
  p.draw();
  delete acts.found[`[data-tm="${tm}"][data-task="1"]`];
  p.run.messages.shift();
  p.draw();
  assert.deepEqual(focused, ['same', 'heading']);
});

test('Show on the newest message opens it in place, without jumping to the list\'s end', () => {
  const p = pageOf('inplace');
  p.click({ tm: 'foldActivity' });
  const key = /data-key="([^"]+)"/.exec(p.at('acts').html)?.[1] ?? '';
  const acts = p.at('acts');
  // At its end, and taller once the message is open.
  Object.assign(acts, { clientHeight: 100, scrollTop: 300 });
  Object.defineProperty(acts, 'scrollHeight', { get: () => (acts.html.includes('tm-act-full') ? 900 : 400) });
  p.click({ tm: 'activityShow', key }, { '.tm-acts': acts });
  assert.match(acts.html, /tm-act-full/);
  assert.equal(acts.scrollTop, 300);
});
