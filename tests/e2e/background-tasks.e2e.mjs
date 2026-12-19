// @ts-check
// An agent's background tasks (Features/BackgroundTasks.cs, js/backgroundtasks.js), end to end: Claude Code's hooks
// say a command started in the background (here fed to Termilly's own hook helper from the terminal), its output
// file says how it goes. While it runs the terminal spins, its row is in the sidebar and its chip in the bar, and the
// agent's "done" waits; once the file says it exited, the row shows ✓, the chip goes and "done" comes through.
// Codex's: a command its hooks saw start but not end before the turn ended is a task, till its rollout says it ended.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// The task viewer: a task's row opens it beside the terminal (below, as Settings says), its output live; it can go to
// a window of its own; in the Minimal layout with the bar on hover, the tasks chip stays.
// Covers: js/backgroundtasks.js css/agents.css src/Termilly.App/Features/BackgroundTasks.cs src/Termilly.App/BackgroundTaskFiles.cs
// js/taskviewer.js js/taskviewerlist.js js/taskwindow.js js/taskbody.js js/taskfeed.js js/tasklist.js css/taskviewer.css
// css/minimal.css src/Termilly.App/Features/TaskOutputFeed.cs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { startApp } from './harness.mjs';
import { until } from './process.mjs';

// Each run's own: the app reads the first task file of this session and id in any project, and on macOS every
// run's (and one an interrupted run left) is in the same folder.
const SESSION = randomUUID();
const TASK = `bk${randomUUID().slice(0, 8)}`;
const USE_ID = 'toolu_bg1';
const NAME = 'Codex review';
const CODEX_ID = 'exec-dfeb0971-b21b-45f2-af47-9f7509867557';
const DEV = 'npm run dev';

/** Waits for what a step leads to. @param {() => Promise<unknown>} check @param {string} description */
const soon = (check, description) => until(check, { description, timeoutMs: 20_000 });

/** A hook payload as Claude Code sends it, for a background Bash call. @param {string | null} taskId */
const bashCall = taskId => ({
  session_id: SESSION, tool_name: 'Bash', tool_use_id: USE_ID,
  tool_input: { command: 'codex exec -s read-only "Review the branch"', description: NAME, run_in_background: true },
  tool_response: taskId ? { stdout: '', backgroundTaskId: taskId } : null,
});

/**
 * A script that feeds each hook to Termilly's helper as the agent would: the payload on its standard input.
 * @param {string} work @param {[string, object][]} hooks @param {string} [agent] Codex's hooks name it
 */
async function hookScript(work, hooks, agent = '') {
  await mkdir(work, { recursive: true });
  const file = (/** @type {number} */ i) => path.join(work, `hook${i}.json`);
  const script = path.join(work, 'hooks.sh');
  await writeFile(script, hooks.map(([event], i) => `termilly-hook hook 1 ${event} ${agent} < '${file(i)}'`).join('\n') + '\n');
  await Promise.all(hooks.map(([, payload], i) => writeFile(file(i), JSON.stringify(payload))));
  return script;
}

/** Runs a script in the app's first terminal, once its shell is ready. @param {any} app @param {string} script */
async function runInTerminal(app, script) {
  await app.waitFor('.xterm');
  await soon(() => app.eval(async t => !![...(await t.import('store.js')).state.tabs.values()][0]?.shellMarks), 'the first prompt');
  await app.eval(async (t, script) => {
    const { state } = await t.import('store.js');
    const { send } = await t.import('host.js');
    const { PAGE } = await t.import('protocol.js');
    send(PAGE.input, { id: [...state.tabs.values()][0].id, data: `sh '${script}'\r` });
  }, script);
}

/** Lists the terminal's tasks: the mark on its row in the sidebar. @param {any} app */
async function listTasks(app) {
  await app.waitFor('.tab-row .tasks-mark.running');
  await app.click('.tasks-mark');
}

/** The first terminal's spinner, agent state and held "done". @param {any} app */
const agentNow = app => app.eval(async t => {
  const { state, activityOf } = await t.import('store.js');
  const tab = [...state.tabs.values()][0];
  return { spin: activityOf(tab)?.kind ?? null, state: tab.agent?.state, held: !!tab.agent?.heldDone };
});

/**
 * A Claude Code task running in the background, its output file written: the app's temp folder, the file, the hooks'
 * script, and the project folder to remove after.
 * @param {string} work
 */
async function claudeTask(work) {
  // The app's temp folder, where it looks for Claude Code's task files.
  const temp = path.join(work, 'tmp');
  // Claude Code's task files: under the temp folder, but on macOS in /tmp/claude-<uid> (BackgroundTaskFiles.cs), the
  // machine's real one, so in a project folder of the test's own there, removed after.
  const project = process.platform === 'darwin'
    ? path.join('/tmp', `claude-${process.getuid?.()}`, `termilly-e2e-${process.pid}-${path.basename(work)}`)
    : path.join(temp, 'claude', 'project');
  const tasks = path.join(project, SESSION, 'tasks');
  const output = path.join(tasks, `${TASK}.output`);
  await mkdir(temp, { recursive: true });
  await mkdir(tasks, { recursive: true });
  await writeFile(output, 'Reading src/EarlyShell.cs\n');
  const script = await hookScript(work, [
    ['SessionStart', { session_id: SESSION, source: 'startup', cwd: work }],
    ['PreToolUse', bashCall(null)],
    ['PostToolUse', bashCall(TASK)],
    ['Stop', { session_id: SESSION, last_assistant_message: 'Codex is reviewing in the background.' }],
  ]);
  return { temp, project, output, script, env: { TMPDIR: temp, TMP: temp, TEMP: temp } };
}

test('a background task keeps the spinner, shows its row and chip, and holds "done" until it ends', async () => {
  const work = path.join(tmpdir(), `termilly-bg-${process.pid}`);
  const { project, output, script, env } = await claudeTask(work);

  let app, failed = true;
  try {
    app = await startApp({ name: 'background-tasks', env });
    await runInTerminal(app, script);

    // Running: folded behind the mark on the terminal's row, which lists them, folds them and lists them again.
    await app.waitFor('.tab-row .tasks-mark.running');
    assert.equal(await app.eval(t => !!t.$('.task-row')), false);
    await app.screenshot('tasks-folded');
    await listTasks(app);
    await app.waitFor('.task-row.running', { text: NAME });
    await app.screenshot('tasks-listed');
    await app.click('.tasks-mark');
    await app.waitFor('.task-row', { gone: true });
    await listTasks(app);

    // Then the row, the chip, the spinner, and a "done" held back.
    await app.waitFor('.task-row.running', { text: NAME });
    await app.waitFor('.tasks-chip', { text: '1 task' });
    // The turn has ended (Stop) while the task runs.
    await soon(async () => (await agentNow(app)).state === 'done', 'the turn ended');
    assert.deepEqual(await agentNow(app), { spin: 'spin', state: 'done', held: true });

    // Settings › Agents: Workspace off takes the mark and the rows away, the chip stays; on again brings them back.
    await app.eval(async t => (await t.import('settings.js')).openSettings('agents'));
    await app.click('[data-flag="agents.tasksInSidebar"]');
    await app.waitFor('.task-row', { gone: true });
    await app.waitFor('.tasks-mark', { gone: true });
    await app.waitFor('.tasks-chip', { text: '1 task' });
    await app.click('[data-flag="agents.tasksInSidebar"]');
    await app.waitFor('.task-row.running', { text: NAME });
    await app.key('body', 'Escape');

    // Ended: ✓ in its row, the chip gone, "done" through.
    await writeFile(output, 'Reading src/EarlyShell.cs\nNo findings\n\n[exited with code 0]\n');
    await app.waitFor('.task-row.done', { text: NAME });
    await app.waitFor('.tasks-chip', { gone: true });
    const ended = await app.eval(async t => {
      const { state, activityOf } = await t.import('store.js');
      const tab = [...state.tabs.values()][0];
      return { activity: activityOf(tab)?.kind ?? null, held: !!tab.agent?.heldDone, last: tab.shellTasks?.[0]?.lastLine };
    });
    assert.notEqual(ended.activity, 'spin');
    assert.equal(ended.held, false);
    assert.equal(ended.last, 'No findings');
    failed = false;
  } finally {
    await app?.stop({ failed });
    if (!failed) await rm(work, { recursive: true, force: true });
    if (!project.startsWith(work)) await rm(project, { recursive: true, force: true });
  }
});

test('a Codex command still running when the turn ends is a task till its rollout says it ended', async () => {
  const work = path.join(tmpdir(), `termilly-bg-codex-${process.pid}`);
  // Codex's home, where the app reads its rollouts (CODEX_HOME).
  const codex = path.join(work, 'codex');
  const day = path.join(codex, 'sessions', '2026', '11', '25');
  const rollout = path.join(day, `rollout-2026-11-25T19-06-57-${SESSION}.jsonl`);
  await mkdir(day, { recursive: true });
  await writeFile(rollout, JSON.stringify({ type: 'event_msg', payload: { type: 'task_started' } }) + '\n');
  const call = { session_id: SESSION, tool_name: 'Bash', tool_use_id: CODEX_ID, tool_input: { command: DEV } };
  const script = await hookScript(work, [
    ['SessionStart', { session_id: SESSION, source: 'startup', cwd: work }],
    ['UserPromptSubmit', { session_id: SESSION, prompt: 'Start the dev server' }],
    ['PreToolUse', call],
    ['Stop', { session_id: SESSION, last_assistant_message: 'The dev server is running.' }],
  ], 'codex');

  let app, failed = true;
  try {
    app = await startApp({ name: 'background-tasks-codex', env: { CODEX_HOME: codex } });
    await runInTerminal(app, script);

    // Running: its row, and the turn's "done" held back.
    await listTasks(app);
    await app.waitFor('.task-row.running', { text: DEV });
    await soon(async () => (await agentNow(app)).state === 'done', 'the turn ended');
    assert.deepEqual(await agentNow(app), { spin: 'spin', state: 'done', held: true });

    // Ended, as the rollout says: ✓ in its row and "done" through.
    const ended = { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', id: CODEX_ID, exit_code: 0, aggregated_output: 'ready on :3000\n' } } };
    await writeFile(rollout, JSON.stringify(ended) + '\n', { flag: 'a' });
    await app.waitFor('.task-row.done', { text: DEV });
    const after = await agentNow(app);
    assert.notEqual(after.spin, 'spin');
    assert.equal(after.held, false);
    failed = false;
  } finally {
    await app?.stop({ failed });
    if (!failed) await rm(work, { recursive: true, force: true });
  }
});

test("a task's row shows it live beside the terminal, below as Settings says, and in a window of its own", async () => {
  const work = path.join(tmpdir(), `termilly-bg-viewer-${process.pid}`);
  const { project, output, script, env } = await claudeTask(work);

  let app, failed = true;
  try {
    app = await startApp({ name: 'background-tasks-viewer', env });
    await runInTerminal(app, script);
    await listTasks(app);
    await app.waitFor('.task-row.running', { text: NAME });

    // Its row opens the viewer beside the terminal, its output there and growing as the file does.
    await app.click('.task-row');
    await app.waitFor('.pane.task-open[data-task-place="beside"] .task-viewer');
    await app.waitFor('.task-viewer .task-label', { text: NAME });
    await app.waitFor('.task-viewer .task-output', { text: 'Reading src/EarlyShell.cs' });
    await app.waitFor('.task-row.shown');
    await writeFile(output, 'Checking the callers\n', { flag: 'a' });
    await app.waitFor('.task-viewer .task-output', { text: 'Checking the callers' });

    // Settings › Agents › Background tasks › Show a task: Below moves it under the terminal.
    await app.eval(async t => (await t.import('preferences.js')).updateSettings('agents', { taskView: 'below' }));
    await app.waitFor('.pane.task-open[data-task-place="below"] .task-viewer');

    // Own window: it leaves the viewer (nothing else runs, so the viewer closes) for a window of its own.
    await app.click('.task-viewer .task-window-btn');
    await app.waitFor('.task-viewer', { gone: true });
    await soon(() => app.eval(async t => (await t.import('taskwindow.js')).openTaskWindows().length === 1), 'its window');
    await app.waitFor('.task-row.in-window');
    // Closing the window puts it back: no longer marked, and its row shows it in the viewer again.
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { openTaskWindows, closeTaskWindow } = await t.import('taskwindow.js');
      const [open] = openTaskWindows();
      closeTaskWindow(state.tabs.get(open.tab), open.key);
    });
    await app.waitFor('.task-row.in-window', { gone: true });
    await app.click('.task-row');
    await app.waitFor('.task-viewer .task-output', { text: 'Checking the callers' });

    // Minimal layout, bar on hover: with the bar hidden, the tasks chip still shows.
    await app.eval(async t => (await t.import('preferences.js')).updateSettings('interface', { layout: 'minimal', minimalButtons: 'dock', paneNames: 'hover' }));
    await soon(() => app.eval(() => {
      const chip = /** @type {HTMLElement | null} */ (globalThis.document.querySelector('.pane .tasks-chip'));
      const header = chip?.closest('.pane-header');
      return !!chip && !!header && globalThis.getComputedStyle(chip).display !== 'none' && globalThis.getComputedStyle(header).opacity === '1';
    }), 'the tasks chip on the hidden bar');
    failed = false;
  } finally {
    await app?.stop({ failed });
    if (!failed) await rm(work, { recursive: true, force: true });
    if (!project.startsWith(work)) await rm(project, { recursive: true, force: true });
  }
});
