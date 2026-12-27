// Tests for the check on the branch a run starts from, as the page shows it (src/Termilly.Desktop/wwwroot/js/teamcheck.js):
// the plan's fact and question, the notification center's row, and the line on a task that broke it.
// Run with: node --test tests/js/teamcheck.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';
import { run, item } from './fixtures/teamplan-run.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { planViewHtml, planCardHtml } = await import(`${js}teamplan.js`);
const { checkAnswer, pickCheck, forgetCheck } = await import(`${js}teamcheck.js`);
const { teamAskEntries } = await import(`${js}teaminbox.js`);
const { runBarHtml } = await import(`${js}teamrunbar.js`);
const { teams } = await import(`${js}teamstate.js`);

const failed = { state: 'failed', said: '2 failed: <a> & b', choice: null };
const plan = (/** @type {any} */ startCheck, more = {}) => planViewHtml(/** @type {any} */ (run({ startCheck, ...more })), item, () => '');

test('the plan says how the check went on the starting branch; a run from before says what it always did', () => {
  assert.match(plan({ state: 'running', said: '', choice: null }), /running on main now/);
  assert.match(plan({ state: 'passed', said: '', choice: null }), /tm-check-ok"> passes on main now/);
  assert.match(plan(failed), /tm-check-bad"> already fails on main/);
  assert.match(plan(null), /after each task is accepted/);
  assert.match(plan(null, { check: '' }), /the Reviewer checks each task/);
});

test('a check that already fails is asked about, with its output and Check again; one that passes is not', () => {
  const html = plan(failed, { planQuestions: [] });
  assert.match(html, /Asks you first[^]*The check already fails on main\. What should the team do\?[^]*Suggested: Fix it first[^]*Run without the check[^]*<pre>2 failed: &lt;a&gt; &amp; b<\/pre>[^]*data-tm="checkAgain"/);
  assert.doesNotMatch(plan({ state: 'passed', said: '', choice: null }, { planQuestions: [] }), /Asks you first|Check again/);
  assert.doesNotMatch(plan({ ...failed, choice: 'Fix it first' }, { planQuestions: [] }), /Check again/, 'decided already');
});

test('approving sends the suggestion, or what you picked; nothing when the plan does not ask', () => {
  const r = /** @type {any} */ (run({ startCheck: failed }));
  assert.equal(checkAnswer(r, item), 'Fix it first');
  pickCheck(item, 'Run without the check');
  assert.equal(checkAnswer(r, item), 'Run without the check');
  forgetCheck(item);
  assert.equal(checkAnswer(r, item), 'Fix it first');
  assert.equal(checkAnswer(/** @type {any} */ (run()), item), '');
});

test('the notification center\'s plan card counts the question about the check', () => {
  assert.notEqual(planCardHtml(/** @type {any} */ (run({ startCheck: failed })), item), planCardHtml(/** @type {any} */ (run()), item));
});

test('a team that asks nothing about the plan has a row with both answers and Open run', () => {
  const ask = { id: 'c1', kind: 'check', task: null, from: 'termilly', text: 'The check already fails on main', choices: ['Fix it first', 'Run without the check'], recommended: 'Fix it first', at: '2026-12-08T10:00:00Z', forYou: true, answer: null };
  teams.runs = [/** @type {any} */ (run({ state: 'running', startCheck: failed, inbox: [ask] }))];
  const [{ html }] = teamAskEntries();
  assert.match(html, /The check already fails on main/);
  assert.match(html, /data-choice="Fix it first"[^]*data-choice="Run without the check"[^]*Open run/);
});

test('the bar says the check runs first while no task has started', () => {
  const bar = (/** @type {any} */ startCheck) => runBarHtml(/** @type {any} */ (run({ state: 'running', folder: 'D:/x', startCheck, team: { name: 'Quick fix', costLimit: 5, asks: {} } })), { away: false, plan: false });
  assert.match(bar({ state: 'running', said: '', choice: null }), /Checking main first/);
  assert.match(bar({ state: 'passed', said: '', choice: null }), /Building/);
});
