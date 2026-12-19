// Tests for the Teams icon on a run's row in the sidebar (src/Termilly.Desktop/wwwroot/js/teamviews.js runIconHtml):
// while the run is building it fades in and out, so a running team is seen at a glance; otherwise it stays still.
// Run with: node --test tests/js/teamruniconpulse.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { runIconHtml, TEAM_ICON, RUN_ICON_PULSE } = await import('../../src/Termilly.Desktop/wwwroot/js/teamviews.js');
const { RUN_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

/** @param {string} state */
const run = state => ({ state });
const pulses = (/** @type {string} */ html) => new RegExp(`class="run-ic ${RUN_ICON_PULSE}"`).test(html);

test('a running run\'s Teams icon fades in and out', () => {
  const html = runIconHtml(run(RUN_STATE.running));
  assert.ok(pulses(html));
  assert.ok(html.includes(TEAM_ICON));
});

for (const state of [RUN_STATE.planning, RUN_STATE.planReady, RUN_STATE.paused, RUN_STATE.closed, RUN_STATE.finished, RUN_STATE.done]) {
  test(`a ${state} run's Teams icon stays still, as before`, () => {
    assert.equal(runIconHtml(run(state)), `<span class="run-ic">${TEAM_ICON}</span>`);
  });
}

test('a running run that waits on you keeps its icon still, in the colour that asks for you', () => {
  assert.ok(!pulses(runIconHtml(run(RUN_STATE.running), true)));
});

test('a row with no run yet (a new run being started) stays still', () => {
  assert.equal(runIconHtml(null), `<span class="run-ic">${TEAM_ICON}</span>`);
});
