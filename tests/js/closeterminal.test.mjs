// Tests for closing a terminal by hand (src/Termilly.Desktop/wwwroot/js/closeterminal.js): a team member's stays open.
// Run with: node --test tests/js/closeterminal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { closeByHand, IN_A_RUN } = await import('../../src/Termilly.Desktop/wwwroot/js/closeterminal.js');

/** A terminal in no workspace: closing it only takes it off the list. @param {object} more */
function terminal(more) {
  const tab = /** @type {any} */ ({ id: 't1', wsId: null, tags: [], ...more });
  state.tabs.set(tab.id, tab);
  return tab;
}

test('a team member\'s terminal isn\'t closed, and it says why', () => {
  const said = /** @type {string[]} */ ([]);
  closeByHand(terminal({ team: { run: 'r1', member: 'b1' } }), text => said.push(text));
  assert.ok(state.tabs.has('t1'));
  assert.deepEqual(said, [IN_A_RUN]);
});

test('any other terminal closes, with nothing said', () => {
  const said = /** @type {string[]} */ ([]);
  closeByHand(terminal({}), text => said.push(text));
  assert.equal(state.tabs.has('t1'), false);
  assert.deepEqual(said, []);
});
