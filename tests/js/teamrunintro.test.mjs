// Tests for the goal in one line over a run's Map and Line (src/Termilly.Desktop/wwwroot/js/teamgoalrow.js), and the
// approved plan opened from it to read.
// Run with: node --test tests/js/teamrunintro.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { goalRowHtml: goalRow } = await import(`${js}/teamgoalrow.js`);
const { planViewHtml, planReadHtml } = await import(`${js}/teamplan.js`);
const { drawRun, clickRun, runTopHtml } = await import(`${js}/teamrun.js`);
const { runPlaceHtml } = await import(`${js}/teamviews.js`);
const { run, item } = await import('./fixtures/teamplan-run.mjs');

const goalRowHtml = (/** @type {any} */ r, covered = false) => goalRow(r, { covered });

/** The run once its plan is approved. */
const approved = (more = {}) => /** @type {any} */ (run({ state: 'running', inbox: [], folder: 'D:/x', ...more }));

test('the goal line is the Orchestrator\'s, whole in its tooltip, with Show the plan', () => {
  const html = goalRowHtml(approved({ goalLine: 'Pages <export>' }));
  assert.match(html, /tm-goal-text" title="Pages &lt;export&gt;">Pages &lt;export&gt;<\/span><button class="link-btn" data-tm="readPlan">Show the plan</);
});

test('without a goalLine it is the first line the plan page shows: past the name, without its colon', () => {
  const html = goalRowHtml(approved({ goal: 'Notepad export.\nPages as files:\n- one' }));
  assert.match(html, />Pages as files<\/span>/);
});

test('Map and Line are before the goal; over the plan and the Summary they stand alone', () => {
  assert.match(goalRowHtml(approved()), /tm-switch[^]*data-tm="map"[^]*data-tm="line"[^]*tm-goal-text/);
  const covered = goalRowHtml(approved(), true);
  assert.match(covered, /tm-switch[^]*data-tm="map"/);
  assert.doesNotMatch(covered, /tm-goal-text|Show the plan/);
});

test('no Show the plan without an Orchestrator, nor before there are tasks', () => {
  for (const more of [{ members: [{ id: 'b1', role: 'builder', name: 'Builder 1' }] }, { tasks: [] }]) {
    assert.doesNotMatch(goalRowHtml(approved(more)), /Show the plan|readPlan/);
  }
});

test('the plan read: all its parts and the answers given, nothing to act on but the way back', () => {
  const html = planReadHtml(approved({ planQuestions: [{ question: 'Remember <it>?', choices: ['Yes', 'No'], recommended: 'No', answer: 'Yes' }] }), { view: 'line', label: 'Line' }, true);
  for (const words of ['Pages export as &lt;Markdown&gt;', 'One function both menu items use.', 'team/notepad-export', 'Export a page', 'Copying pictures', 'Remember &lt;it&gt;?', '<b>Yes</b>']) {
    assert.ok(html.includes(words), words);
  }
  assert.deepEqual([...html.matchAll(/data-tm="([^"]*)"/g)].map(m => m[1]).filter(a => a !== 'fold-text'), ['line']);
  assert.match(html, /data-tm="line">Back to the Line</);
  assert.doesNotMatch(html, /<input|<textarea|tm-plan-foot|Approve|Abort|Suggested/);
  assert.match(html, /<div class="tm-pfrom">[^]*?From To do<\/div>/);
});

test('the plan that waits for you is as it was', async () => {
  const before = await readFile(new URL('fixtures/teamplan-waiting.html', import.meta.url), 'utf8');
  const lines = (/** @type {string} */ s) => s.replace(/\r\n/g, '\n');
  assert.equal(lines(planViewHtml(run(), item, () => '', { link: true })), lines(before));
});

/** An element that keeps the markup last drawn in it; each drawing makes a new scrolling box, at its top. */
const part = () => {
  let scroller = { scrollTop: 0 };
  let html = '';
  const el = /** @type {any} */ ({
    get innerHTML() { return html; },
    set innerHTML(drawn) { html = drawn; scroller = { scrollTop: 0 }; },
    childNodes: [], scrollTop: 0, scrollHeight: 0, clientHeight: 0, dataset: {},
    appendChild(/** @type {any} */ node) { if (typeof node === 'string') el.innerHTML = node; },
    append() {}, addEventListener() {}, style: {}, offsetHeight: 0, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, contains: () => false,
    querySelectorAll: () => [], setAttribute() {},
    querySelector: (/** @type {string} */ s) => (s === '.tm-canvas' ? part() : s === '.tm-plan-main' && el.innerHTML.includes('tm-plan-main') ? scroller : null),
    ownerDocument: { createElement: () => { const template = { content: { childNodes: /** @type {string[]} */ ([]) }, set innerHTML(/** @type {string} */ h) { template.content.childNodes = [h]; } }; return template; } },
  });
  return el;
};

test('Show the plan stays open while the run goes on, back to where it was opened; the Summary still comes in front', () => {
  const parts = /** @type {Record<string, any>} */ ({});
  const main = part();
  main.querySelector = (/** @type {string} */ s) => (parts[s] ??= part());
  const going = approved({ id: 'read', accepted: [], files: [] });
  const draw = (r = going) => { runTopHtml(r, { away: false }); drawRun(main, r, { all: false }); };
  const click = (/** @type {string} */ tm) => {
    const button = { dataset: { tm }, closest: () => null };
    clickRun(going, /** @type {any} */ ({ closest: (/** @type {string} */ s) => (s === '[data-tm]' ? button : null) }), draw);
  };
  draw();
  click('line');
  click('readPlan');
  assert.match(parts['.tm-view'].innerHTML, /Back to the Line/);
  parts['.tm-view'].querySelector('.tm-plan-main').scrollTop = 40;
  draw();
  assert.match(parts['.tm-view'].innerHTML, /Back to the Line/);
  assert.equal(parts['.tm-view'].querySelector('.tm-plan-main').scrollTop, 40);
  click('line');
  assert.match(parts['.tm-view'].innerHTML, /tm-line/);
  click('readPlan');
  draw(approved({ id: 'other', accepted: [], files: [] }));
  assert.match(parts['.tm-view'].innerHTML, /tm-line/, 'another run is not shown its plan');
  draw();
  click('readPlan');
  draw({ ...going, summary: { met: true, text: '', noticed: [], tasks: [], at: '2026-12-07T12:00:00Z' } });
  assert.match(parts['.tm-view'].innerHTML, /tm-sum/);
});

test('the bar names the team, with its members on it, the folder and the branch', () => {
  const r = /** @type {any} */ ({ team: { name: 'Simple team' }, members: [{ name: 'Builder <1>' }], folder: 'D:/Development/termilly/', teamBranch: 'team/x-1' });
  const html = runPlaceHtml(r);
  for (const words of ['Simple team', '>termilly<', 'title="Builder &lt;1&gt;"', 'team/x-1']) assert.ok(html.includes(words), words);
});
