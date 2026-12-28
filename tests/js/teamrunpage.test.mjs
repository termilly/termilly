// Tests for what a team run's page keeps doing (src/Termilly.Desktop/wwwroot/js/teamrun.js, teamviews.js): the Line's
// columns and cards, Activity under the Summary, which asks show over the Map, a member's eye, and a team without an
// Orchestrator.
// Run with: node --test tests/js/teamrunpage.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { drawRun, clickRun, keepDraft, showSummary } = await import(`${js}/teamrun.js`);
const { drawLine, drawMap } = await import(`${js}/teamviews.js`);
const { state } = await import(`${js}/store.js`);
const { places, hubOf, PLACE } = await import(`${js}/teammap.js`);

/** An element of the page that keeps the markup it was last given, whether set or patched in. */
const part = () => {
  const el = /** @type {any} */ ({
    html: '', childNodes: [], scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientWidth: 800, dataset: {},
    set innerHTML(drawn) { el.html = drawn; }, get innerHTML() { return el.html; },
    appendChild(/** @type {any} */ node) { if (typeof node === 'string') el.html = node; },
    append() {}, querySelectorAll: () => [], setAttribute() {}, addEventListener() {}, style: {}, offsetHeight: 0, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, contains: () => false,
    querySelector: (/** @type {string} */ s) => (s === '.tm-canvas' ? part() : null),
    ownerDocument: { createElement: () => { const template = { content: { childNodes: /** @type {string[]} */ ([]) }, set innerHTML(/** @type {string} */ h) { template.content.childNodes = [h]; } }; return template; } },
  });
  return el;
};

/** The page's main part: each part it looks up is kept, so a test can read what was drawn there. */
const page = () => {
  const parts = /** @type {Record<string, any>} */ ({});
  const main = part();
  let shell = '';
  main.querySelector = (/** @type {string} */ s) => (parts[s] ??= part());
  // As a page does: new markup in the main part makes new elements, and it holds only those.
  Object.defineProperty(main, 'innerHTML', { set: (/** @type {string} */ html) => { shell = html; for (const s of Object.keys(parts)) delete parts[s]; } });
  main.contains = (/** @type {any} */ node) => Object.values(parts).includes(node);
  return { main, shell: () => shell, newest: () => parts['.tm-act-newest'].html, terms: () => parts['.tm-terms'], asks: () => parts['.tm-asks'].html, view: () => parts['.tm-view'].html };
};

const member = (/** @type {string} */ id, /** @type {string} */ role, /** @type {string} */ name, more = {}) =>
  ({ id, role, name, agent: 'claude', state: 'waiting', task: null, shown: false, ...more });
const task = (/** @type {number} */ number, /** @type {string} */ state, more = {}) =>
  ({ number, title: `Task <${number}>`, state, after: [], member: null, role: 'builder', details: '', ...more });
const item = (/** @type {string} */ id, /** @type {string} */ kind, more = {}) =>
  ({ id, kind, forYou: true, answer: null, text: `Words of ${id}`, from: 'b1', task: null, at: '2026-12-07T10:00:00Z', choices: [], recommended: null, ...more });
/** A running run as the host sends it. */
const runOf = (/** @type {string} */ id, more = {}) => /** @type {any} */ ({
  id, name: 'Export', title: '', goal: 'Export', planNote: '', state: 'running', check: '', teamBranch: 'team/export', folder: 'D:/x',
  team: { name: 'Full team', asks: { land: true }, costLimit: 0 }, cost: 0, started: '2026-12-07T09:00:00Z', files: [], accepted: [], messages: [], inbox: [], alsoTodo: [], tasks: [],
  members: [member('orchestrator', 'orchestrator', 'Orchestrator'), member('b1', 'builder', 'Builder 1')], ...more,
});
/** A click on something with these data attributes. @param {Record<string, string>} data */
const clickOn = data => {
  const button = { dataset: data, closest: () => null };
  return /** @type {any} */ ({ closest: (/** @type {string} */ s) => (s === '[data-tm]' ? button : null) });
};

test('the Line has a column for each stage with its count, and a card for each task with who has it', () => {
  const el = part();
  drawLine(el, runOf('line', {
    tasks: [task(1, 'landed', { member: 'b1' }), task(2, 'working', { member: 'b1' }), task(3, 'planned', { after: [2] }), task(6, 'planned', { role: 'reviewer', after: [2] }), task(4, 'review'), task(5, 'approved')],
  }));
  const columns = [...el.html.matchAll(/tm-col-head">(.*?) <span class="tm-count">(\d+)</g)].map(m => `${m[1]} ${m[2]}`);
  assert.deepEqual(columns, ['Planned 2', 'Building 1', 'In review 1', 'Ready to accept 1', 'Accepted 1']);
  assert.match(el.html, /<div class="tm-task s-working"><div class="tm-task-title"><span class="tm-tnum">#2<\/span> Task &lt;2&gt;<\/div>\s*<div class="tm-task-who">.*?Builder 1<\/div>/s);
  assert.doesNotMatch(el.html, /after #/, 'no card says what it waits for');
  assert.match(el.html, /Planned<span class="tm-task-after">reviews #2</, 'a review says what it reviews');
});

const LONG = `Do all of it\n${'and every part of it '.repeat(30)}the very end`;

test('Activity under the Summary opens with its filters and prints each message whole', () => {
  const run = runOf('sum', {
    state: 'done', summary: { met: true, text: '', noticed: [], tasks: [], at: '2026-12-07T12:00:00Z' },
    messages: [
      { from: 'orchestrator', to: 'b1', kind: 'task', text: LONG, at: '2026-12-07T10:00:00Z' },
      { from: 'termilly', to: 'you', kind: 'landed', text: '#1 accepted', at: '2026-12-07T11:00:00Z' },
    ],
  });
  const p = page();
  const draw = () => drawRun(p.main, run, { all: false });
  showSummary(run.id);
  draw();
  assert.doesNotMatch(p.view(), /tm-sum-act folded/);
  assert.ok(p.view().includes(LONG));
  for (const filter of ['all', 'you', 'reviews', 'termilly']) assert.ok(p.view().includes(`data-filter="${filter}"`), filter);
  clickRun(run, clickOn({ tm: 'summaryActivityFilter', filter: 'termilly' }), draw);
  assert.ok(p.view().includes('#1 accepted'));
  assert.ok(!p.view().includes(LONG));
  clickRun(run, clickOn({ tm: 'summaryActivityFold' }), draw);
  assert.match(p.view(), /tm-sum-act folded/);
});

test('a redraw of the Summary keeps the keyboard on a switch or a place for the changes, and both columns where they were', () => {
  const run = runOf('sumkeep', { state: 'done', summary: { met: true, text: '', noticed: [], tasks: [], at: '2026-12-07T12:00:00Z' } });
  const p = page();
  showSummary(run.id);
  drawRun(p.main, run, { all: false });
  const view = p.main.querySelector('.tm-view');
  for (const [focused, again] of [
    [{ dataset: { tmFin: 'saveSummary' }, type: 'checkbox', value: 'on' }, '[data-tm-fin="saveSummary"]'],
    [{ dataset: { tmFin: 'changes' }, type: 'radio', value: 'keep' }, '[data-tm-fin="changes"][value="keep"]'],
    [{ dataset: { tm: 'openFile', path: 'second' } }, '[data-tm="openFile"][data-path="second"]'],
    [{ dataset: { tm: 'addTodo', text: 'another' } }, '[data-tm="addTodo"][data-text="another"]'],
  ]) {
    const columns = /** @type {Record<string, any>} */ ({ '.tm-sum-main': { scrollTop: 40 }, '.tm-sum-side': { scrollTop: 70 } });
    let got = 0;
    view.querySelector = (/** @type {string} */ s) => (s.endsWith(':focus') ? focused : s === again ? { focus: () => { got++; } } : columns[s] ? { get scrollTop() { return columns[s].scrollTop; }, set scrollTop(v) { columns[s].set = v; } } : null);
    drawRun(p.main, run, { all: false });
    assert.equal(got, 1, again);
    assert.deepEqual([columns['.tm-sum-main'].set, columns['.tm-sum-side'].set], [40, 70]);
  }
});

const WAITING = [item('q1', 'question', { choices: ['Yes', 'No'], recommended: 'Yes' }), item('l1', 'land', { task: 1 }), item('g1', 'goal'), item('f1', 'failed', { task: 2 })];
const asking = (/** @type {string} */ id) => runOf(id, { inbox: WAITING, tasks: [task(1, 'approved'), task(2, 'failed')] });

test('over the Map the main window shows only tasks to accept, a window of its own everything', () => {
  const main = page();
  drawRun(main.main, asking('main'), { all: false });
  assert.match(main.asks(), /Ready to accept[^]*Accept #1/);
  assert.doesNotMatch(main.asks(), /Words of/);

  const own = page();
  drawRun(own.main, asking('own'), { all: true });
  for (const words of ['Words of q1', 'Words of f1', 'Words of g1', 'Accept #1']) assert.ok(own.asks().includes(words), words);
  assert.match(own.asks(), /<button class="btn primary" data-tm="answer" data-item="q1" data-choice="Yes">Yes<\/button>/);
  assert.match(own.asks(), /<button class="btn primary" data-tm="retry" data-task="2">Retry<\/button>/);
  assert.match(own.asks(), /<span class="tm-needs done">Done<\/span>/);
});

test('a plan that waits is in front, answered there and not on a card over it', () => {
  const run = runOf('plan', { state: 'plan-ready', inbox: [item('p1', 'plan', { from: 'orchestrator' })], tasks: [task(1, 'planned')] });
  const p = page();
  drawRun(p.main, run, { all: false });
  assert.equal(p.asks(), '');
  assert.match(p.view(), /tm-plan/);
  clickRun(run, clickOn({ tm: 'map' }), () => drawRun(p.main, run, { all: false }));
  assert.equal(p.view().includes('tm-plan-main'), true, 'before the run starts there is one view: the plan');
  assert.equal(p.asks(), '');
});

test('what is typed in an ask is still there when the page is drawn again', () => {
  const run = asking('typed');
  const p = page();
  drawRun(p.main, run, { all: true });
  keepDraft(/** @type {any} */ ({ dataset: { tmText: 'q1' }, value: 'Half "typed"' }));
  drawRun(p.main, run, { all: true });
  assert.match(p.asks(), /data-tm-text="q1" placeholder="Your answer" value="Half &quot;typed&quot;"/);
});

test('a member\'s eye shows its terminal, and hides it when shown', () => {
  const shows = () => sentToHost.filter(m => m.type === 'team:action' && m.action === 'show').map(m => [m.member, m.shown]);
  const before = shows().length;
  for (const shown of [false, true]) {
    const run = runOf('eye', { members: [member('b1', 'builder', 'Builder 1', { shown })] });
    clickRun(run, clickOn({ tm: 'show', member: 'b1' }), () => {});
  }
  assert.deepEqual(shows().slice(before), [['b1', true], ['b1', false]]);
});

test('the place for terminals is there only while one is shown, and stays the same element', () => {
  const p = page();
  const run = runOf('place', { members: [member('b1', 'builder', 'Builder 1')] });
  state.tabs.set('t1', /** @type {any} */ ({ id: 't1', team: { run: 'place', member: 'b1' } }));
  const draw = (/** @type {boolean} */ shown) => { run.members[0].shown = shown; drawRun(p.main, run, { all: false }); return p.terms(); };
  const place = draw(false);
  assert.equal(place.hidden, true);
  assert.equal(draw(true).hidden, false);
  assert.equal(draw(false), place);
  assert.equal(place.hidden, true);
  state.tabs.delete('t1');
});

test('on the Line, Activity is under the terminals, with a terminal shown and without: open, then folded by the terminal', () => {
  const run = runOf('line-page', {
    members: [member('b1', 'builder', 'Builder 1')], tasks: [task(1, 'working', { member: 'b1' })],
    messages: [{ from: 'termilly', to: 'you', kind: 'landed', text: '#1 accepted', at: '2026-12-07T11:00:00Z' }],
  });
  state.tabs.set('t2', /** @type {any} */ ({ id: 't2', team: { run: run.id, member: 'b1' } }));
  const p = page();
  const draw = () => drawRun(p.main, run, { all: false });
  draw();
  clickRun(run, clickOn({ tm: 'line' }), draw);
  for (const shown of [false, true]) {
    run.members[0].shown = shown;
    draw();
    assert.match(p.view(), /tm-line/);
    assert.equal(p.terms().hidden, !shown);
    if (shown) assert.match(p.newest(), /<time>.*accepted/s);
    else assert.equal(p.newest(), '');
  }
  assert.ok(p.shell().indexOf('tm-terms') < p.shell().indexOf('tm-activity'), 'Activity comes after the terminals');
  state.tabs.delete('t2');
});

test('a new snapshot of the same run keeps the parts of its page; another run gets its own', () => {
  const p = page();
  const run = runOf('snapshot');
  drawRun(p.main, run, { all: false });
  const place = p.terms();
  drawRun(p.main, structuredClone(run), { all: false });
  assert.equal(p.terms(), place);
  drawRun(p.main, runOf('another'), { all: false });
  assert.notEqual(p.terms(), place);
});

test('without an Orchestrator you are on top of the Map, and the plan has no change field', () => {
  const members = [member('b1', 'builder', 'Builder 1'), member('rv', 'reviewer', 'Reviewer')];
  assert.equal(hubOf(members), 'you');
  assert.deepEqual(places(members).get('you'), [PLACE.middle, PLACE.top]);
  const el = part();
  drawMap(el, runOf('solo', { members }), { seen: 0, youAsked: '' });
  assert.doesNotMatch(el.html, /Orchestrator/);

  const run = runOf('solo-plan', { members, state: 'plan-ready', inbox: [item('p1', 'plan')], tasks: [task(1, 'planned')] });
  const p = page();
  drawRun(p.main, run, { all: false });
  assert.match(p.view(), /tm-plan/);
  assert.doesNotMatch(p.view(), /data-tm-text/);
});
