// Tests for a click on Accept (src/Termilly.Desktop/wwwroot/js/teamaccept.js, teaminbox.js): until the host answers, the
// button on the run's page and the one in the notification center both have a spinner and can't be clicked.
// Run with: node --test tests/js/teamaccepting.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { teams, teamAction } = await import('../../src/Termilly.Desktop/wwwroot/js/teamstate.js');
const { teamAskEntries } = await import('../../src/Termilly.Desktop/wwwroot/js/teaminbox.js');
const { acceptCardHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/teamaccept.js');

const ask = (/** @type {number} */ task) => ({ id: `i${task}`, kind: 'land', task, from: 'rv', text: '', choices: [], recommended: null, at: '2026-12-07T10:00:00Z', forYou: true, answer: null });
const run = /** @type {any} */ ({
  id: 'r1', name: 'Start', state: 'running', check: '', teamBranch: 'team/start', team: { asks: { land: true } }, accepted: [], messages: [], alsoTodo: [],
  members: [{ id: 'rv', role: 'reviewer', name: 'Reviewer' }], inbox: [ask(1), ask(2)],
  tasks: [1, 2].map(number => ({ number, title: `Task ${number}`, state: 'approved', after: [], role: 'builder' })),
});
/** A task's button with this action, in markup. @param {string} html @param {string} action */
const button = (html, action) => html.match(new RegExp(`<button[^>]*="${action}"[^>]*>.*?</button>`))?.[0] ?? '';
const BUSY = /class="btn[^"]* busy"[^>]* disabled aria-busy="true"[^>]*>.*class="activity spin"/;

test('both Accept buttons of the task spin and are off; another task\'s stay as they were', () => {
  teams.runs = [run];
  const page = (/** @type {number} */ n, back = /** @type {string | null} */ (null)) => acceptCardHtml(run, run.inbox[n - 1], back);
  const center = (/** @type {string} */ id) => teamAskEntries().find(e => e.key.includes(id))?.html ?? '';
  const other = [page(2), center('i2')];
  for (const html of [page(1), center('i1')]) assert.doesNotMatch(button(html, 'land'), /busy|disabled/);

  void teamAction('r1', 'land', { item: 'i1', task: 1 });
  for (const html of [page(1), center('i1')]) assert.match(button(html, 'land'), BUSY);
  assert.match(button(page(1), 'writeBack'), / disabled/);
  assert.match(button(page(1, 'Change it'), 'sendBack'), / disabled/);
  assert.doesNotMatch(button(page(1), 'viewChanges'), /disabled/);
  assert.deepEqual([page(2), center('i2')], other);
});
