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

test("a terminal's subagents and background tasks have no line beside them in the sidebar", async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/agents.css', import.meta.url), 'utf8');
  const rules = css.match(/^[.]sub-rows.*$/gm) ?? [];
  assert.equal(rules.length, 1, 'both lists share one rule');
  assert.doesNotMatch(rules[0], /border/);
  assert.match(taskRowsHtml({ id: 't1', shellTasks: [{ id: 'k1', state: TASK_STATE.running, startedAt: Date.now() }] }), /class="sub-rows"/);
});

const { titleOf, taskMetaHtml, TITLE_MAX } = await import(`${js}taskrows.js`);
const { taskLists } = await import(`${js}tasklist.js`);
const { escapeHtml } = await import(`${js}ui.js`);

/** A command as an agent writes a long one: a here-document over several lines. */
const LONG_COMMAND = `S="C:/work/scratch"; cat > "$S/review.txt" <<'EOF'\nReview the uncommitted changes in this repository.\nBe concrete: file, line, what breaks.\nEOF\ncodex exec -s read-only - < "$S/review.txt"; echo done $?`;

test("a task's title is short: its description, else its command's first line, cut at a word", () => {
  assert.equal(titleOf({ description: 'Run the tests', command: LONG_COMMAND }), 'Run the tests');
  const title = titleOf({ command: LONG_COMMAND });
  assert.ok(title.length <= TITLE_MAX, title);
  assert.doesNotMatch(title, /\n/);
  assert.ok(LONG_COMMAND.startsWith(title.replace(/…$/, '').trimEnd()), title);
  assert.equal(titleOf({ command: 'npm test' }), 'npm test');
  assert.equal(titleOf({}), 'Background task');
  // A long first line is cut at a word, with the sign that there is more.
  const cut = titleOf({ command: `dotnet test ${'--filter Category!=Quick '.repeat(8)}` });
  assert.ok(cut.length <= TITLE_MAX && cut.endsWith('…') && !cut.endsWith(' …'), cut);
});

test('the viewer and a task window name a task by its short title; the sidebar row too, whose hover keeps the whole', () => {
  const tab = { id: 't1', shellTasks: [{ id: 'k1', state: TASK_STATE.running, startedAt: 1, command: LONG_COMMAND }] };
  assert.equal(taskLists(tab).running[0].name, titleOf({ command: LONG_COMMAND }));
  const html = rowOf({ command: LONG_COMMAND });
  assert.ok(html.includes(`<b>${escapeHtml(titleOf({ command: LONG_COMMAND }))}</b>`), html);
  assert.equal(attr(html, TIP_HEAD_ATTR), escapeHtml(LONG_COMMAND));
});

test('the task window says what the hover says: why it runs, the whole command on all its lines, and a failed exit', () => {
  const html = taskMetaHtml({ description: 'Review with Codex', command: LONG_COMMAND, state: TASK_STATE.failed, exitCode: 2 });
  assert.match(html, /class="task-why">Review with Codex</);
  assert.ok(html.includes(`<pre class="task-command">${escapeHtml(LONG_COMMAND)}</pre>`), html);
  assert.match(html, /class="task-exit">Exited with code 2</);
  // A running task has no exit to say, and one with no description no line for it.
  const running = taskMetaHtml({ command: 'npm test', state: TASK_STATE.running });
  assert.doesNotMatch(running, /task-exit|task-why/);
  assert.equal(taskMetaHtml({ state: TASK_STATE.running }), '');
});

test('the whole command shows in the window: wrapped, not cut to one line', async () => {
  const css = (await import('node:fs')).readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/taskviewer.css', import.meta.url), 'utf8');
  const rule = css.match(/\.task-command \{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /white-space: pre-wrap;/);
  assert.doesNotMatch(css.match(/\.task-meta \{([^}]*)\}/)?.[1] ?? 'white-space: nowrap', /nowrap|ellipsis/);
});
