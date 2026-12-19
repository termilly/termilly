// Tests for To do's Done group (src/Termilly.Desktop/wwwroot/js/tododone.js, todopanel.js): its Delete button, whatever is
// selected, and its tasks' right-click menu. The panel is driven as a user does.
// Run with: node --test tests/js/tododone.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wired, rightClick, row, menuLabels, clickMenuRow, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { clearsSelected, clearLabel, doneMenuEntries } = await import(`${js}tododone.js`);
const { state } = await import(`${js}store.js`);
const { initTodo } = await import(`${js}todopanel.js`);

const open = id => ({ id, text: `Task ${id}`, created: 1 });
const done = id => ({ ...open(id), done: true });
const setup = tasks => {
  closeMenus();
  Object.assign(state, { workspaces: [{ id: 'A', name: 'A', color: 0, cwd: 'D:/a', tasks }], activeId: 'A', teamPage: null });
  state.todo = { list: { kind: 'workspace', id: 'A' }, lists: {}, showDone: true };
  initTodo();
};
/** The list's tasks now: each one's id, and whether it's done. */
const tasksNow = () => state.workspaces[0].tasks.map(t => [t.id, !!t.done]);
const click = (closest, extra = {}) => wired('todopanel.js', 'aside', 'click').dispatch('click', { ...rightClick(closest), ...extra });
const select = id => click({ '.td-task': row({ task: id }) }, { ctrlKey: true });
const press = td => click({ '[data-td]': row({ td }) });
const menuOf = id => {
  closeMenus();
  wired('todopanel.js', '.td-list').dispatch('contextmenu', rightClick({ '.td-task': row({ task: id }) }));
};

test('the trash on Done deletes every done task while an active one is selected, and no active one', () => {
  setup([open('a'), done('b'), done('c')]);
  select('a');
  press('clearDone');
  assert.deepEqual(tasksNow(), [['a', false]]);
});

test('the trash on Done deletes every done task while one of them is selected', () => {
  setup([open('a'), done('b'), done('c')]);
  select('b');
  press('clearDone');
  assert.deepEqual(tasksNow(), [['a', false]]);
});

test('a done task has Move to Active and Delete in its menu, nothing more, and they act on it', () => {
  setup([open('a'), done('b'), done('c')]);
  menuOf('b');
  assert.deepEqual(menuLabels(), ['Move to Active', 'Delete']);
  clickMenuRow('Move to Active');
  assert.deepEqual(tasksNow(), [['a', false], ['b', false], ['c', true]]);
  menuOf('c');
  clickMenuRow('Delete');
  assert.deepEqual(tasksNow(), [['a', false], ['b', false]]);
});

test('a task just ticked, still shown in Active, has no Edit in its menu', () => {
  setup([open('a')]);
  menuOf('a');
  assert.ok(menuLabels().includes('Edit'));
  closeMenus();
  click({ '[data-td]': { ...row({ td: 'status' }), closest: () => row({ task: 'a' }) } });
  clickMenuRow('Done');
  menuOf('a');
  assert.ok(!menuLabels().includes('Edit'), menuLabels().join());
});

test('with active and done tasks selected, Delete on a done one takes the done ones only', () => {
  setup([open('a'), done('b'), done('c'), done('d')]);
  for (const id of ['a', 'b', 'c']) select(id);
  menuOf('b');
  clickMenuRow('Delete');
  assert.deepEqual(tasksNow(), [['a', false], ['d', true]]);
});

test('the menu of an active task is as it was', () => {
  setup([open('a'), done('b')]);
  menuOf('a');
  assert.equal(menuLabels()[0], 'Edit');
  for (const label of ['Move to', 'Delete', 'Clear active tasks', 'Clear done tasks']) assert.ok(menuLabels().includes(label), label);
});

test('the trash says what it takes: all of Done, and in Active the tasks selected or else all', () => {
  assert.equal(clearsSelected(true, 1), false);
  assert.equal(clearsSelected(false, 0), false);
  assert.equal(clearsSelected(false, 2), true);
  assert.equal(clearLabel(true, false, 4), 'Clear done tasks');
  assert.equal(clearLabel(false, false, 5), 'Clear active tasks');
  assert.equal(clearLabel(false, true, 1), 'Delete the selected active task');
  assert.equal(clearLabel(false, true, 2), 'Delete the 2 selected active tasks');
  assert.equal(clearLabel(false, true, 0), 'No active task is selected');
});

test('with many done tasks the menu says how many it acts on', () => {
  const entries = doneMenuEntries([{ id: 'a' }, { id: 'b' }], { reopen() {}, remove() {} });
  assert.deepEqual(entries.map(e => e.hint), ['2', '2']);
});
