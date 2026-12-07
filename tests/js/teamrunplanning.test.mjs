// Tests for a run's page while the Orchestrator plans (src/Termilly.Desktop/wwwroot/js/teamplanning.js): the spinner,
// the goal in one line once it's said, the two links with one open at a time, and the terminal hidden again after.
// Run with: node --test tests/js/teamrunplanning.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { made, sentToHost } from './domstub.mjs';

const { planningHtml, openPlanning, clickPlanning, leavePlanning, PLANNING_ACT } = await import('../../src/Termilly.Desktop/wwwroot/js/teamplanning.js');

/** A planning run as the host sends it. @param {any} [more] */
const planning = (more = {}) => /** @type {any} */ ({ id: 'r1', goal: '# Export\nAll **pages**', goalLine: 'Pages export as <Markdown>', state: 'planning', members: [{ id: 'orchestrator', role: 'orchestrator', shown: false }], ...more });
/** What the page asked the host about showing the terminal, newest last. */
const shows = () => sentToHost.filter(m => m.type === 'team:action' && m.action === 'show').map(m => m.shown);

test('it says the run is being planned, with the goal in one line and both links', () => {
  const html = planningHtml(planning(), null);
  assert.match(html, /role="status"[^]*tm-wait-spin[^]*The Orchestrator is planning the run[^]*Reading the goal and the code\. The plan shows here for you to approve\./);
  assert.match(html, /tm-wait-line">Pages export as &lt;Markdown&gt;<[^]*Show the whole goal[^]*Show the Orchestrator's terminal/);
});

test('until the Orchestrator says the line, and in an old run, there is none', () => {
  assert.doesNotMatch(planningHtml(planning({ goalLine: '' }), null), /tm-wait-line/);
  assert.doesNotMatch(planningHtml(planning({ goalLine: undefined }), null), /tm-wait-line|undefined/);
});

test('the whole goal opens under the links as Markdown', () => {
  const html = planningHtml(planning(), PLANNING_ACT.goal);
  assert.match(html, /Hide the goal[^]*Show the Orchestrator's terminal[^]*tm-wait-goal gh-md[^]*<h1>Export<\/h1>[^]*<strong>pages<\/strong>/);
});

test('with the terminal open the page is one line at the top', () => {
  const html = planningHtml(planning(), PLANNING_ACT.terminal);
  assert.match(html, /tm-wait-row[^]*busy-spin[^]*The Orchestrator is planning the run[^]*Show the whole goal[^]*Hide the terminal/);
  assert.doesNotMatch(html, /tm-wait-line|tm-wait-goal|tm-wait-spin/);
});

test('one is open at a time: the goal closes the terminal, which is hidden again', () => {
  const before = shows().length;
  const run = planning({ id: 'r2' });
  assert.ok(clickPlanning(run, PLANNING_ACT.terminal, () => {}));
  assert.ok(clickPlanning(run, PLANNING_ACT.goal, () => {}));
  assert.deepEqual(shows().slice(before), [true, false]);
  assert.ok(clickPlanning(run, PLANNING_ACT.goal, () => {}), 'closed again');
  assert.equal(clickPlanning(run, 'pause', () => {}), false);
});

test('when the plan comes a terminal shown only for this is hidden, one you had shown stays', () => {
  const main = made[0];
  const before = shows().length;
  openPlanning(planning({ id: 'r3' }), PLANNING_ACT.terminal);
  leavePlanning(main, planning({ id: 'r3', state: 'plan-ready' }));
  leavePlanning(main, planning({ id: 'r3', state: 'running' }));
  assert.deepEqual(shows().slice(before), [true, false]);

  const shown = { members: [{ id: 'orchestrator', role: 'orchestrator', shown: true }] };
  openPlanning(planning({ id: 'r4', ...shown }), PLANNING_ACT.terminal);
  leavePlanning(main, planning({ id: 'r4', state: 'plan-ready', ...shown }));
  assert.deepEqual(shows().slice(before), [true, false]);
});
