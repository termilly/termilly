// Tests for a run that waits for a usage limit, in words (src/Termilly.Desktop/wwwroot/js/teamlimits.js).
// Run with: node --test tests/js/teamlimits.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { untilText, waitsText, waitingText, limitClockHtml } = await import(`${js}teamlimits.js`);
const { runBarHtml } = await import(`${js}teamrunbar.js`);

const today = (/** @type {number} */ hour, /** @type {number} */ minute) => { const at = new Date(); at.setHours(hour, minute, 0, 0); return at.toISOString(); };
const builder = { id: 'b1', role: 'builder', name: 'Builder 1', agent: 'claude', state: 'limited' };
const reviewer = { id: 'rv', role: 'reviewer', name: 'Reviewer', agent: 'codex', state: 'working' };
const run = (more = {}) => /** @type {any} */ ({
  id: 'r1', name: 'Export', state: 'running', cost: 1, folder: 'D:/x', teamBranch: 'team/x', team: { name: 'Full team', costLimit: 5, asks: {} },
  members: [builder, reviewer], tasks: [], messages: [], inbox: [], alsoTodo: [], limits: [{ agent: 'claude', window: 'five-hour', until: today(14, 20) }], ...more });

test('the time alone today, with the day on another one', () => {
  const now = new Date(2026, 11, 8, 10, 0);
  assert.equal(untilText(new Date(2026, 11, 8, 14, 20).toISOString(), now), '14:20');
  assert.equal(untilText(new Date(2026, 11, 10, 9, 0).toISOString(), now), 'Thu 09:00');
});

test('only the members of the agent that reached its limit wait', () => {
  assert.equal(waitsText(run(), /** @type {any} */ (builder)), 'Waits until 14:20');
  assert.equal(waitsText(run(), /** @type {any} */ (reviewer)), '');
});

test('the bar and the sidebar say what is waited for and until when', () => {
  assert.equal(waitingText(run()), 'Waiting for Claude until 14:20');
  assert.match(runBarHtml(run(), { away: false, plan: false }), /data-state="waiting"[^]*Waiting for Claude until 14:20/);
  assert.match(limitClockHtml(run()), /title="Claude&#39;s 5-hour limit is used up\. Goes on by itself: 14:20"[^]*14:20<|title="Claude's 5-hour limit is used up\. Goes on by itself: 14:20"[^]*14:20</);
});

test('with two limits, the first one back is named; a closed run, or one no member waits in, names none', () => {
  const both = run({ members: [builder, { ...reviewer, state: 'limited' }], limits: [{ agent: 'claude', window: 'weekly', until: today(23, 50) }, { agent: 'codex', window: 'five-hour', until: today(23, 10) }] });
  assert.equal(waitingText(both), 'Waiting for Codex until 23:10');
  assert.equal(waitingText(run({ state: 'closed' })), '');
  assert.equal(waitingText(run({ members: [{ ...builder, state: 'working' }, reviewer] })), '');
  assert.equal(limitClockHtml(run({ limits: undefined })), '');
});
