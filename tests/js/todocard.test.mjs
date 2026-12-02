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
const { teamRowHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/todocard.js');

const MANAGE = 'Manage teams';
const team = () => {};
const manageTeams = () => {};
const builders = [{ id: 't1', name: 'Builders' }];

test('the team row lists the teams and Manage teams', () => {
  const html = teamRowHtml({ teams: builders, team, manageTeams });
  assert.match(html, /Or a team/);
  assert.match(html, /data-team="t1">Builders</);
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
