// Tests for the folds of a team run's page (src/Termilly.Desktop/wwwroot/js/teamfolds.js): how they start, Tasks and the
// terminals, and what's saved.
// Run with: node --test tests/js/teamfolds.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state, restore, emit, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { teams } = await import('../../src/Termilly.Desktop/wwwroot/js/teamstate.js');
const { foldsOf, setOpen, noteTerminals } = await import('../../src/Termilly.Desktop/wwwroot/js/teamfolds.js');

const open = run => [foldsOf(run).tasks, foldsOf(run).activity];

beforeEach(() => {
  teams.loaded = false;
  restore({ version: 1, workspaces: [] });
});

test('Tasks start open, Activity folded, each run on its own', () => {
  assert.deepEqual(open('a'), [true, false]);
  setOpen('a', 'activity', true);
  assert.deepEqual(open('a'), [true, true]);
  assert.deepEqual(open('b'), [true, false]);
});

test('the first terminal folds Tasks, hiding the last opens it', () => {
  noteTerminals('a', true); // also a run whose terminals were shown from its start
  assert.equal(foldsOf('a').tasks, false);
  noteTerminals('a', true);
  noteTerminals('a', false);
  assert.equal(foldsOf('a').tasks, true);
});

test('Tasks opened or folded while a terminal is shown stays as you left it', () => {
  noteTerminals('a', true);
  setOpen('a', 'tasks', true);
  noteTerminals('a', true);
  assert.equal(foldsOf('a').tasks, true);
  setOpen('a', 'tasks', false);
  noteTerminals('a', false);
  assert.equal(foldsOf('a').tasks, false);
});

test('Tasks you folded before a terminal stays folded after it', () => {
  setOpen('a', 'tasks', false);
  noteTerminals('a', true);
  noteTerminals('a', false);
  assert.equal(foldsOf('a').tasks, false);
});

test('folding Activity leaves Tasks to the terminals', () => {
  noteTerminals('a', true);
  setOpen('a', 'activity', true);
  noteTerminals('a', false);
  assert.deepEqual(open('a'), [true, true]);
});

test('saved folds come back; damaged ones are as usual', () => {
  restore({ version: 1, workspaces: [], teamFolds: { a: { tasks: false, activity: true }, b: { tasks: 'no' }, c: null } });
  assert.deepEqual(open('a'), [false, true]);
  assert.deepEqual(open('b'), [true, false]);
  assert.deepEqual(Object.keys(state.teamFolds), ['a', 'b']);
  restore({ version: 1, workspaces: [], teamFolds: 'x' });
  assert.deepEqual(state.teamFolds, {});
});

test('folds of runs that are gone are dropped once the runs are known', () => {
  setOpen('a', 'tasks', false);
  setOpen('b', 'tasks', false);
  emit(EVENTS.teams);
  assert.deepEqual(Object.keys(state.teamFolds), ['a', 'b']);
  teams.loaded = true;
  teams.runs = [{ id: 'b', inbox: [] }];
  emit(EVENTS.teams);
  assert.deepEqual(Object.keys(state.teamFolds), ['b']);
});
