// Tests for reordering workspaces (src/Termilly.Desktop/wwwroot/js/workspacedrag.js): a workspace dropped before
// another, or last, moves in the saved list, which Ctrl+Alt+1 to 9 and the menus follow.
// Run with: node --test tests/js/workspacedrag.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { moveWorkspace } = await import(`${js}/workspacedrag.js`);

const names = () => state.workspaces.map(w => w.name).join(' ');
const reset = () => { state.workspaces = ['one', 'two', 'three'].map(name => /** @type {any} */ ({ id: `ws-${name}`, name })); };
let told = 0;
on(EVENTS.workspaces, () => told++);

test('a workspace dropped on another goes before it, and one dropped under the last goes last', () => {
  reset();
  moveWorkspace('ws-three', 'ws-one');
  assert.equal(names(), 'three one two');
  moveWorkspace('ws-three', null);
  assert.equal(names(), 'one two three');
});

test('the workspaces themselves are kept, only their places change, and the app is told', () => {
  reset();
  const two = state.workspaces[1];
  told = 0;
  moveWorkspace('ws-two', 'ws-one');
  assert.equal(state.workspaces[0], two);
  assert.equal(told, 1);
});

test('dropped where it is, or something that is no workspace here: nothing changes and nothing is told', () => {
  reset();
  const before = state.workspaces;
  told = 0;
  moveWorkspace('ws-one', 'ws-two');
  moveWorkspace('ws-two', 'ws-two');
  moveWorkspace('remote-ws', 'ws-one');
  assert.equal(state.workspaces, before);
  assert.equal(told, 0);
});
