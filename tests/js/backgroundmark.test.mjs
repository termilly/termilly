// Tests for what works in a terminal's background on its row in the sidebar
// (src/Termilly.Desktop/wwwroot/js/backgroundmark.js): one mark for its subagents and background tasks, with how many,
// that folds their rows.
// Run with: node --test tests/js/backgroundmark.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (as tests/js/agentrows.test.mjs).
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { backgroundMarkHtml, backgroundRowsHtml, onBackgroundMarkClick } = await import(`${js}backgroundmark.js`);
const { ROW_STATE } = await import(`${js}subagents.js`);
const { TASK_STATE } = await import(`${js}constants.js`);

state.settings.agents ??= {};

/** A terminal with subagents and tasks. @param {object[]} agents @param {string[]} tasks the tasks' states */
const tabWith = (agents, tasks = []) => ({
  id: 't1',
  subagents: { rows: new Map(agents.map((a, i) => [`a${i}`, { id: `a${i}`, state: ROW_STATE.running, startedAt: 1, type: 'Explore', ...a }])) },
  shellTasks: tasks.map((s, i) => ({ id: `k${i}`, state: s, startedAt: 1, command: 'npm test' })),
});
const attr = (html, name) => html.match(new RegExp(`${name}="([^"]*)"`))?.[1];
const count = html => html.match(/tasks-count">(\d+)</)?.[1];
/** A click on a terminal's mark, as the list gets it. @param {string | null} id */
const clickOn = id => ({ target: { closest: () => (id ? { getAttribute: () => id } : null) } });

test('subagents and tasks are folded behind one mark: a click on it lists both, another folds them again', () => {
  const tab = tabWith([{}], [TASK_STATE.running, TASK_STATE.done]);
  state.tabs.set(tab.id, tab);
  let drawn = 0;
  const draw = () => { drawn++; };
  assert.equal(backgroundRowsHtml(tab), '');
  assert.equal(attr(backgroundMarkHtml(tab), 'aria-expanded'), 'false');
  assert.equal(onBackgroundMarkClick(clickOn(null), draw), false);
  assert.equal(onBackgroundMarkClick(clickOn('t1'), draw), true);
  const html = backgroundRowsHtml(tab);
  assert.equal(html.match(/class="sub-rows"/g)?.length, 1, 'one list, with no gap between the two kinds');
  assert.equal(html.match(/class="sub-row /g)?.length, 3);
  assert.equal(attr(backgroundMarkHtml(tab), 'aria-expanded'), 'true');
  onBackgroundMarkClick(clickOn('t1'), draw);
  assert.equal(backgroundRowsHtml(tab), '');
  assert.equal(drawn, 2);
  state.tabs.delete(tab.id);
});

test('the mark counts the rows it lists and its hover says what they are', () => {
  const both = backgroundMarkHtml(tabWith([{}, {}], [TASK_STATE.running]));
  assert.equal(count(both), '3');
  assert.equal(attr(both, 'title'), '2 agents running\n1 background task running');
  const title = (...tasks) => attr(backgroundMarkHtml(tabWith([], tasks)), 'title');
  assert.equal(title(TASK_STATE.running, TASK_STATE.running, TASK_STATE.done), '2 background tasks running');
  assert.equal(title(TASK_STATE.done), '1 background task ended');
  assert.equal(title(TASK_STATE.done, TASK_STATE.failed), '2 background tasks ended, 1 failed');
  assert.equal(attr(backgroundMarkHtml(tabWith([{ state: ROW_STATE.done }])), 'title'), '1 agent ended');
});

test('folded, its colour says that one needs you, failed or runs', () => {
  const look = (agents, ...tasks) => attr(backgroundMarkHtml(tabWith(agents, tasks)), 'class');
  assert.equal(look([{}]), 'tasks-mark running');
  assert.equal(look([{}], TASK_STATE.failed), 'tasks-mark failed');
  assert.equal(look([{ needsYou: true }], TASK_STATE.failed), 'tasks-mark needs');
  assert.equal(look([], TASK_STATE.done), 'tasks-mark');
  assert.equal(attr(backgroundMarkHtml(tabWith([{ needsYou: true }, {}])), 'title'), '2 agents running, 1 needs you');
});

test('no mark with nothing to list; tasks turned off in Settings leave the subagents', () => {
  assert.equal(backgroundMarkHtml({ id: 't1' }), '');
  state.settings.agents.tasksInSidebar = false;
  assert.equal(backgroundMarkHtml(tabWith([], [TASK_STATE.running])), '');
  const tab = { ...tabWith([{}], [TASK_STATE.running]), tasksOpen: true };
  assert.equal(count(backgroundMarkHtml(tab)), '1');
  assert.doesNotMatch(backgroundRowsHtml(tab), /task-row/);
  delete state.settings.agents.tasksInSidebar;
});
