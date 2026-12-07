// Tests for a team run's asks in the notification center (src/Termilly.Desktop/wwwroot/js/teaminbox.js): what each kind
// says and offers.
// Run with: node --test tests/js/teaminbox.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { teams } = await import('../../src/Termilly.Desktop/wwwroot/js/teamstate.js');
const { teamAskEntries, togglePlanTasks } = await import('../../src/Termilly.Desktop/wwwroot/js/teaminbox.js');

const ask = (/** @type {string} */ kind, more = {}) => ({ id: `i-${kind}`, kind, task: 1, from: 'rv', text: `${kind} text`, choices: [], recommended: null, at: '2026-12-07T10:00:00Z', forYou: true, answer: null, ...more });
const runWith = (/** @type {any} */ item, more = {}) => /** @type {any} */ ({
  id: 'r1', name: 'Notepad export', goal: 'Export', state: 'running', cost: 0, team: { name: 'Full team', costLimit: 15, buildersAtOnce: 2, asks: { land: true } },
  tasks: [{ number: 1, title: 'Export a page', details: '', after: [], state: 'approved', role: 'builder' }], members: [{ id: 'rv', role: 'reviewer', name: 'Reviewer' }],
  inbox: [item], messages: [], planNote: 'One writer. Nothing else.', alsoTodo: [], ...more });
/** The one row a run's ask makes. @param {any} run */
const rowOf = run => {
  teams.runs = [run];
  const [entry] = teamAskEntries();
  return entry.html;
};
/** The labels of a row's answer buttons. @param {string} html */
const buttons = html => [...html.slice(html.indexOf('inbox-team-tools')).matchAll(/<button class="btn small[^>]*>([^<]*)</g)].map(m => m[1]);

test('each ask besides a task to accept says its text and offers what it always did', () => {
  const offers = { plan: ['Approve', 'Open the plan', 'Abort'], cost: ['Go on', 'Open run'], design: ['Reply', 'Open run'], 'no-report': ['Remind it', 'Reply', 'Open run'], question: ['Reply'] };
  for (const [kind, labels] of Object.entries(offers)) {
    const html = rowOf(runWith(ask(kind)));
    // A plan's card says it all: its text would only repeat the run's name.
    assert.equal(html.includes(`${kind} text`), kind !== 'plan', `${kind} says its text`);
    assert.ok(html.includes('Reviewer · #1'), `${kind} says who asks`);
    assert.deepEqual(buttons(html), labels, kind);
  }
  assert.match(rowOf(runWith(ask('plan'))), /tm-pcard[^]*One writer\./, 'the plan in short is under a plan');
});

test('a plan\'s tasks unfold with a click and stay so when the center draws again; another plan\'s stay folded', () => {
  const run = runWith(ask('plan'));
  assert.match(rowOf(run), /data-plan-tasks="i-plan"[^>]*aria-expanded="false"/);
  togglePlanTasks('i-plan');
  assert.match(rowOf(run), /aria-expanded="true"[^]*Export a page/);
  assert.match(rowOf(run), /aria-expanded="true"/);
  assert.match(rowOf(runWith(ask('plan', { id: 'i-again' }))), /aria-expanded="false"/);
  togglePlanTasks('i-plan');
  assert.doesNotMatch(rowOf(run), /Export a page/);
});

test('a task to accept is named, with what Accept does, and offers Accept, View changes, Open run and Auto accept', () => {
  const html = rowOf(runWith(ask('land')));
  assert.match(html, /inbox-detail"><span class="tm-tnum">#1<\/span> Export a page<[^]*inbox-team-sub">Reviewer approved · merges into the team branch</);
  assert.deepEqual(buttons(html), ['Accept', 'View changes', 'Open run']);
  assert.match(html, /role="switch" aria-checked="false" data-team-act="autoAccept" data-team-run="r1"[^]*Auto accept for this run/);
  assert.match(rowOf(runWith(ask('land'), { autoAccept: true })), /aria-checked="true" data-team-act="noAutoAccept"/);
  assert.match(html, /data-team-act="land"[^>]*data-task="1"[^>]*>Accept</);
  assert.match(html, /data-team-act="open"[^>]*>Open run</);
});
