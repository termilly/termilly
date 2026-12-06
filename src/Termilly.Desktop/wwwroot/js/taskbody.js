// @ts-check
// What the task viewer (js/taskviewer.js) and a task window (js/taskwindow.js) show of one subagent or background task.
// A task: the command it runs, then its output, live from its file (js/taskfeed.js). A subagent: what it was asked,
// each of its tool calls as it makes them, then its reply.

import { escapeHtml } from './ui.js';
import { patchHtml } from './patchdom.js';
import { followOutput, MAX_TEXT } from './taskfeed.js';
import { clock } from './subagents.js';
import { TASK_STATE } from './constants.js';
import { TASK_KIND } from './tasklist.js';

/** What shows while there's no output to show. */
const NO_OUTPUT_YET = 'No output yet';
const OUTPUT_AT_END = 'Its output shows when it ends.';
const REPLY_AT_END = 'Its reply shows here when it finishes.';
/** A subagent's list of steps, which keeps its place as it's drawn again. */
const STEPS = '.task-steps';
/** How near the bottom counts as at it: the output then keeps following. */
const AT_BOTTOM_PX = 8;

/**
 * A body shown: draw it again (its item changed), and stop following its output.
 * @typedef {{ update: (item: import('./tasklist.js').TaskItem) => void, dispose: () => void }} TaskBody
 */

/**
 * Shows an item in a container, kept live until disposed.
 * @param {HTMLElement} el
 * @param {import('./tasklist.js').TaskItem} item
 * @returns {TaskBody}
 */
export function mountTaskBody(el, item) {
  el.classList.add('task-body');
  if (item.kind === TASK_KIND.subagent) return subagentBody(el, item);
  // A Claude Code task's file may be found after it's shown: it then follows the file from there.
  let file = item.task?.outputFile;
  let body = taskBody(el, item);
  return {
    update: next => {
      if (next.task?.outputFile === file) return body.update(next);
      body.dispose();
      file = next.task?.outputFile;
      body = taskBody(el, next);
    },
    dispose: () => body.dispose(),
  };
}

/**
 * A background task: its command, then its output.
 * @param {HTMLElement} el
 * @param {import('./tasklist.js').TaskItem} item
 * @returns {TaskBody}
 */
function taskBody(el, item) {
  const task = /** @type {TaskView} */ (item.task);
  el.innerHTML = `${task.command ? `<div class="task-meta">${escapeHtml(task.command)}</div>` : ''}<pre class="task-output"></pre>`;
  const out = /** @type {HTMLElement} */ (el.querySelector('.task-output'));
  const file = task.outputFile;
  if (!file) {
    // Codex's tasks: their output is read only as they end.
    const ended = task.state !== TASK_STATE.running;
    out.textContent = ended ? task.lastLine ?? '' : OUTPUT_AT_END;
    out.classList.toggle('empty', !ended || !task.lastLine);
    return { update: next => { out.textContent = next.task?.lastLine ?? out.textContent; }, dispose: () => {} };
  }
  out.textContent = NO_OUTPUT_YET;
  out.classList.add('empty');
  let shown = 0;
  const stop = followOutput(file, (text, added, reset) => {
    const follow = out.scrollHeight - out.scrollTop - out.clientHeight <= AT_BOTTOM_PX || out.classList.contains('empty');
    const whole = reset || out.classList.contains('empty') || shown + added.length > MAX_TEXT;
    out.classList.remove('empty');
    // Past the feed's limit it's drawn again from the feed's text, its end: the page never holds more.
    if (whole) out.textContent = text;
    else if (added) out.append(added);
    shown = whole ? text.length : shown + added.length;
    if (follow) out.scrollTop = out.scrollHeight;
  });
  return { update: () => {}, dispose: stop };
}

/**
 * A subagent: what it was asked, its steps, its reply.
 * @param {HTMLElement} el
 * @param {import('./tasklist.js').TaskItem} item
 * @returns {TaskBody}
 */
function subagentBody(el, item) {
  /** @param {import('./tasklist.js').TaskItem} next */
  const draw = next => {
    const row = /** @type {import('./subagents.js').SubagentRow} */ (next.row);
    const list = el.querySelector(STEPS);
    const follow = !list || list.scrollHeight - list.scrollTop - list.clientHeight <= AT_BOTTOM_PX;
    const steps = (row.steps ?? []).map(step => `<div class="task-step${step.done ? ' done' : ''}">
        <span class="task-step-mark">${step.done || next.state !== TASK_STATE.running ? '✓' : '<span class="sub-spin"></span>'}</span>
        <span class="task-step-tool">${escapeHtml(step.tool)}</span><span class="task-step-what">${escapeHtml(step.line)}</span>
        <span class="task-step-at">${clock(step.at - row.startedAt)}</span></div>`).join('');
    const reply = row.reply ? `<div class="task-reply">${escapeHtml(row.reply)}</div>` : `<div class="task-reply empty">${REPLY_AT_END}</div>`;
    patchHtml(el, `${row.description ? `<div class="task-asked"><b>Asked:</b> ${escapeHtml(row.description)}</div>` : ''}
      <div class="task-steps">${steps}</div>${next.state === TASK_STATE.running || row.reply ? reply : ''}`);
    // Patched, not replaced: what's there stays put, so nothing blinks and the list keeps its place.
    const fresh = /** @type {HTMLElement} */ (el.querySelector(STEPS));
    if (follow) fresh.scrollTop = fresh.scrollHeight;
  };
  draw(item);
  return { update: draw, dispose: () => {} };
}
