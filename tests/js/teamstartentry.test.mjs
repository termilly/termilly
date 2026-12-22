// Tests for the "Implement with a team" and "Start team run with this file" entries in the To do, Files, Notepad and Git issue menus (js/teamstartentry.js).
// Run with: node --test tests/js/teamstartentry.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
const nothing = () => {};
globalThis.window = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, addEventListener: nothing, external: { receiveMessage: nothing, sendMessage: nothing }, matchMedia: () => ({ matches: false, addEventListener: nothing }) };
globalThis.document = { documentElement: { dataset: {}, classList: { add: nothing, toggle: nothing } }, body: { dataset: {}, classList: { add: nothing, toggle: nothing } }, addEventListener: nothing, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
globalThis.localStorage = { getItem: () => null, setItem: nothing };

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { taskStartItems, fileStartItems, issueMenuItems, START_LABEL, START_FILE_LABEL } = await import(`${js}teamstartentry.js`);
const { on, EVENTS } = await import(`${js}store.js`);

const asked = [];
on(EVENTS.startRun, detail => asked.push(detail));
const ISSUE = { number: 7, title: 'Bug', url: 'https://github.com/o/r/issues/7', labels: [], comments: 0, state: 'OPEN' };

test('a To do task offers Implement with a team, which opens the start page with the tasks in its workspace', () => {
  asked.length = 0;
  const [item] = taskStartItems([{ id: 't1' }, { id: 't2' }], 'ws1');
  assert.equal(item.label, START_LABEL);
  item.action();
  assert.deepEqual(asked, [{ workspace: 'ws1', prefill: { tasks: ['t1', 't2'] } }]);
});

test('no tasks, no entry', () => assert.deepEqual(taskStartItems([], 'ws1'), []));

test('a .md file offers Start team run with this file; other files do not', () => {
  asked.length = 0;
  const [item] = fileStartItems('D:/repo/docs/plan.md', 'ws1');
  assert.equal(item.label, START_FILE_LABEL);
  item.action();
  assert.deepEqual(asked, [{ workspace: 'ws1', prefill: { files: ['D:/repo/docs/plan.md'] } }]);
  assert.equal(fileStartItems('D:/repo/a.txt', 'ws1').length, 0);
  assert.equal(fileStartItems('D:/repo/a.cs', 'ws1').length, 0);
  assert.equal(fileStartItems(null, 'ws1').length, 0);
  assert.equal(fileStartItems('D:/repo/README.MD', 'ws1').length, 1);
});

test('an issue row menu: Open on GitHub, Implement, Implement with a team, Add to To do, each calling what it is given', () => {
  asked.length = 0;
  const calls = [];
  const items = issueMenuItems(ISSUE, 'ws1', 'D:/repo', { openOnGitHub: i => calls.push(['open', i.number]), implement: i => calls.push(['implement', i.number]), addToTodo: i => calls.push(['todo', i.number]) });
  assert.deepEqual(items.map(i => i.label), ['Open on GitHub', 'Implement', START_LABEL, 'Add to To do']);
  for (const i of items) i.action();
  assert.deepEqual(calls, [['open', 7], ['implement', 7], ['todo', 7]]);
  assert.deepEqual(asked, [{ workspace: 'ws1', prefill: { issues: [ISSUE], folder: 'D:/repo' } }]);
});

test('with several issues selected, a team takes those still open as one run', () => {
  asked.length = 0;
  const other = { ...ISSUE, number: 8 };
  const closed = { ...ISSUE, number: 9, state: 'CLOSED' };
  const none = { openOnGitHub() {}, implement() {}, addToTodo() {} };
  const team = issueMenuItems(ISSUE, 'ws1', 'D:/repo', none, [ISSUE, other, closed]).find(i => i.label === START_LABEL);
  assert.equal(team.hint, '2');
  team.action();
  assert.deepEqual(asked[0].prefill.issues, [ISSUE, other]);
  assert.ok(!issueMenuItems(closed, 'ws1', 'D:/repo', none, [closed, { ...closed, number: 10 }]).some(i => i.label === START_LABEL));
});

test('no entry ends in an ellipsis or has an em dash', () => {
  const all = [...taskStartItems([{ id: 't' }], 'w'), ...fileStartItems('a.md', 'w'), ...issueMenuItems(ISSUE, 'w', 'D:/repo', { openOnGitHub() {}, implement() {}, addToTodo() {} })];
  for (const i of all) assert.doesNotMatch(i.label, /…|\.\.\.|—/);
});
