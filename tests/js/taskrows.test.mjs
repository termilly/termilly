// Tests for background tasks' rows in the sidebar (src/Termilly.Desktop/wwwroot/js/taskrows.js): a row's hover
// shows the task's whole name in bold (the row may cut it) above the command it runs.
// Run with: node --test tests/js/taskrows.test.mjs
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
const { taskRowsHtml } = await import(`${js}taskrows.js`);
const { TIP_HEAD_ATTR } = await import(`${js}dom.js`);
const { TASK_STATE } = await import(`${js}constants.js`);

state.settings.agents ??= {};

const NAME = 'Run the whole test suite with coverage and the slow integration tests';
const COMMAND = 'dotnet test --collect:"XPlat Code Coverage" --filter Category!=Quick';

/** @param {object} fields */
const rowOf = fields => taskRowsHtml({
  id: 't1', shellTasks: [{ id: 'k1', state: TASK_STATE.running, startedAt: Date.now(), ...fields }],
});
const attr = (html, name) => html.match(new RegExp(`${name}="([^"]*)"`))?.[1];

test("a task's hover has its whole name as the bold head and its command below", () => {
  const html = rowOf({ description: NAME, command: COMMAND });
  assert.equal(attr(html, TIP_HEAD_ATTR), NAME);
  assert.equal(attr(html, 'title'), COMMAND.replaceAll('"', '&quot;'));
});

test('a task with no description: its command is the head, not said twice', () => {
  const html = rowOf({ command: COMMAND });
  assert.equal(attr(html, TIP_HEAD_ATTR), COMMAND.replaceAll('"', '&quot;'));
  assert.equal(attr(html, 'title'), '');
});

test("the output's last line and a failed exit stay under the command", () => {
  const html = rowOf({ description: NAME, command: 'npm test', lastLine: '3 failing', state: TASK_STATE.failed, exitCode: 1 });
  assert.equal(attr(html, 'title'), 'npm test\n3 failing\nExited with code 1');
});

test("a terminal's background tasks have no dashed line beside them in the sidebar, as subagents do", async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/agents.css', import.meta.url), 'utf8');
  const rule = css.match(/\.sub-rows\.task-rows\s*\{([^}]*)\}/);
  assert.ok(rule, 'agents.css has a .sub-rows.task-rows rule');
  assert.match(rule[1], /border-left:\s*0/);
  assert.match(taskRowsHtml({ id: 't1', shellTasks: [{ id: 'k1', state: TASK_STATE.running, startedAt: Date.now() }] }), /class="sub-rows task-rows"/);
});
