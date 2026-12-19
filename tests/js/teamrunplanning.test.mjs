// Tests for a run's page while the Orchestrator plans (src/Termilly.Desktop/wwwroot/js/teamplanning.js): the spinner,
// what the Orchestrator does now in one line, the two links with one open at a time, and the terminal hidden again after.
// Run with: node --test tests/js/teamrunplanning.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { made, sentToHost } from './domstub.mjs';

const { state, emit, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { AGENT_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { planningHtml, drawPlanning, openPlanning, clickPlanning, leavePlanning, PLANNING_ACT } = await import('../../src/Termilly.Desktop/wwwroot/js/teamplanning.js');

/** A planning run as the host sends it. @param {any} [more] */
const planning = (more = {}) => /** @type {any} */ ({ id: 'r1', goal: '# Export\nAll **pages**', goalLine: 'Pages export as <Markdown>', state: 'planning', members: [{ id: 'orchestrator', role: 'orchestrator', shown: false }], ...more });
/** What the page asked the host about showing the terminal, newest last. */
const shows = () => sentToHost.filter(m => m.type === 'team:action' && m.action === 'show').map(m => m.shown);

test('it says the run is being planned, what the Orchestrator does now and both links, not the goal', () => {
  const html = planningHtml(planning(), null, 'Reading <a>.js');
  assert.match(html, /role="status"[^]*tm-wait-spin[^]*The Orchestrator is planning the run[^]*Reading the goal and the code\. The plan shows here for you to approve\./);
  assert.match(html, /tm-wait-line" title="Reading &lt;a&gt;\.js">Reading &lt;a&gt;\.js<[^]*Show the whole goal[^]*Show the Orchestrator's terminal/);
  assert.doesNotMatch(html, /Pages export/);
});

test('until the Orchestrator does something the line is empty, and keeps its place', () => {
  assert.match(planningHtml(planning(), null), /tm-wait-line" title=""><\/p>/);
});

test('the line follows the Orchestrator\'s agent while it works or asks, and nobody else\'s', () => {
  const line = { textContent: '', title: '' };
  const template = { content: { childNodes: [] }, innerHTML: '' };
  const el = /** @type {any} */ ({ isConnected: true, childNodes: [], appendChild() {}, ownerDocument: { createElement: () => template }, querySelector: () => line });
  const tab = /** @type {any} */ ({ id: 't', team: { run: 'r5', member: 'orchestrator' }, agent: null });
  const other = /** @type {any} */ ({ id: 'u', team: { run: 'r6', member: 'orchestrator' }, agent: { state: AGENT_STATE.working, line: 'Reading b.js' } });
  state.tabs.set(tab.id, tab).set(other.id, other);
  const main = made[0];
  const says = (/** @type {any} */ agent) => { tab.agent = agent; emit(EVENTS.agent, tab); return line.textContent; };
  try {
    drawPlanning(main, el, planning({ id: 'r5' }));
    assert.equal(says({ state: AGENT_STATE.working, line: 'Reading a.js' }), 'Reading a.js');
    emit(EVENTS.agent, other);
    assert.equal(line.textContent, 'Reading a.js');
    assert.equal(says({ state: AGENT_STATE.needsInput, line: 'Allow Bash?' }), 'Allow Bash?');
    assert.equal(says({ state: AGENT_STATE.done, line: 'Done: the plan' }), '');
    leavePlanning(main, planning({ id: 'r5', state: 'plan-ready' }));
    assert.equal(says({ state: AGENT_STATE.working, line: 'Reading c.js' }), '', 'the page has moved on');
  } finally {
    state.tabs.clear();
  }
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
