// Tests for the Line view while the Orchestrator plans (src/Termilly.Desktop/wwwroot/js/teamviews.js): it says the
// run is being planned, so an empty Line doesn't look like nothing happens; once the run has started it doesn't.
// Run with: node --test tests/js/teamrunplanning.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { drawLine } = await import('../../src/Termilly.Desktop/wwwroot/js/teamviews.js');
const { RUN_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

/** A run as the host sends it, in a state. @param {string} state */
const runIn = state => /** @type {any} */ ({ id: 'r1', name: 'Do it', goal: 'Do it', state, members: [], tasks: [], messages: [] });
const host = () => /** @type {any} */ ({ innerHTML: '', querySelector: () => null });

test('Line says the Orchestrator is planning the run while it plans', () => {
  const el = host();
  drawLine(el, runIn(RUN_STATE.planning));
  assert.match(el.innerHTML, /class="tm-planning"[^>]*role="status"/);
  assert.match(el.innerHTML, /The Orchestrator is planning the run/);
});

test('Line says nothing of planning once the run is building', () => {
  const el = host();
  drawLine(el, runIn(RUN_STATE.running));
  assert.doesNotMatch(el.innerHTML, /tm-planning|is planning/);
});
