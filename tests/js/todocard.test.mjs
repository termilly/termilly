// Tests for Implement's card (src/Termilly.Desktop/wwwroot/js/todocard.js): its "Or a team" row, with the teams that can
// take a task and Manage teams, which opens Settings > Teams.
// Run with: node --test tests/js/todocard.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { teamRowHtml, pickTeam, startPicked } = await import('../../src/Termilly.Desktop/wwwroot/js/todocard.js');

const MANAGE = 'Manage teams';
const team = () => {};
const manageTeams = () => {};
const builders = [{ id: 't1', name: 'Builders' }];

test('the team row lists the teams and Manage teams', () => {
  const html = teamRowHtml({ teams: builders, team, manageTeams });
  assert.match(html, /Or a team/);
  assert.match(html, /data-team="t1"[^>]*>Builders</);
  assert.match(html, new RegExp(`>${MANAGE}<`));
});

test('with no team made yet, the row still offers Manage teams', () => {
  const html = teamRowHtml({ teams: [], team, manageTeams });
  assert.match(html, new RegExp(`>${MANAGE}<`));
  assert.doesNotMatch(html, /data-team=/);
});

test('without a way to manage teams, the row is as before', () => {
  const html = teamRowHtml({ teams: builders, team });
  assert.match(html, /Builders/);
  assert.doesNotMatch(html, new RegExp(MANAGE));
});

test('a step, which no team takes, gets no team row', () => {
  assert.equal(teamRowHtml({ teams: [], team }), '');
  assert.equal(teamRowHtml({ teams: [], manageTeams }), '');
});

test('a team clicked is picked and shown pressed, not started', () => {
  const two = [...builders, { id: 't2', name: 'Reviewers' }];
  const html = teamRowHtml({ teams: two, team, manageTeams, picked: 't1' });
  assert.match(html, /class="btn small on" data-card="team" data-team="t1" aria-pressed="true">Builders</);
  assert.match(html, /class="btn small" data-card="team" data-team="t2" aria-pressed="false">Reviewers</);
});

test('clicking a team picks it, clicking it again lets it go, another takes its place', () => {
  assert.equal(pickTeam(null, 't1'), 't1');
  assert.equal(pickTeam('t1', 't1'), null);
  assert.equal(pickTeam('t1', 't2'), 't2');
});

test('Start starts the picked team, or the plan when no team is picked', () => {
  /** @type {string[]} */
  const calls = [];
  const options = { start: (/** @type {any} */ plan, /** @type {boolean} */ keep) => calls.push(`plan ${plan.run} ${keep}`), team: (/** @type {string} */ id) => calls.push(`team ${id}`) };
  const plan = /** @type {any} */ ({ run: 'terminal' });
  startPicked(options, plan, true, 't1');
  startPicked(options, plan, true, null);
  assert.deepEqual(calls, ['team t1', 'plan terminal true']);
});

test('the team row has a line above it and its label on the first row of teams', () => {
  const html = teamRowHtml({ teams: builders, team, manageTeams });
  assert.match(html, /class="tc-row top tc-team-row"/);
});

test('the card says nothing under Rounds about what the reviewers find; a schedule still says its own', async () => {
  const { planRowsHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/planrows.js');
  const plan = /** @type {any} */ ({ by: 'claude', reviewers: ['codex'], rounds: 2, run: 'terminal' });
  const agents = { agents: ['claude', 'codex'], reviewers: ['claude', 'codex'] };
  const card = planRowsHtml(plan, agents);
  assert.match(card, /Rounds/);
  assert.doesNotMatch(card, /tc-hint|finds?/);
  assert.match(planRowsHtml(plan, { ...agents, hint: () => 'Schedule words' }), /<p class="tc-hint">Schedule words<\/p>/);
});
