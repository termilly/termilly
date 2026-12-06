// Tests for Builders at once in Settings › Teams (src/Termilly.Desktop/wwwroot/js/teamviews.js splitsIntoTasks): only
// an Orchestrator splits the goal into tasks; without one the goal is a single task, so more builders never work.
// Run with: node --test tests/js/teambuilders.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { splitsIntoTasks } = await import('../../src/Termilly.Desktop/wwwroot/js/teamviews.js');
const { TEAM_ROLE } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

const member = role => ({ role, agent: 'claude', model: '', starts: '' });

test('a team with an Orchestrator splits the goal, so more builders can work at once', () => {
  assert.equal(splitsIntoTasks([member(TEAM_ROLE.orchestrator), member(TEAM_ROLE.builder), member(TEAM_ROLE.reviewer)]), true);
});

test('a team without one has a single task: one builder is all that works', () => {
  assert.equal(splitsIntoTasks([member(TEAM_ROLE.builder), member(TEAM_ROLE.reviewer)]), false);
});
