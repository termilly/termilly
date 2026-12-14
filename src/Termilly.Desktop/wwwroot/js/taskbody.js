// @ts-check
// What the task viewer (js/taskviewer.js) and a task window (js/taskwindow.js) show of one subagent or background task.
// A task: why it runs and its whole command, as its row's hover says them, then its output, live from its file
// (js/taskfeed.js). A subagent: what it was asked,
// each of its tool calls as it makes them, then its reply.

import { escapeHtml } from './ui.js';
import { patchHtml } from './patchdom.js';
import { followOutput, showEarlier, showLatest, textOf, hasEarlier, OUTPUT_CHANGE } from './taskfeed.js';
import { clock } from './subagents.js';
import { TASK_STATE } from './constants.js';
import { TASK_KIND } from './tasklist.js';
import { taskMetaHtml } from './taskrows.js';

/** What shows while there's no output to show. */
const NO_OUTPUT_YET = 'No output yet';
const OUTPUT_AT_END = 'Its output shows when it ends.';
const REPLY_AT_END = 'Its reply shows here when it finishes.';
const SHOW_EARLIER = 'Show earlier output';
const SHOW_LATEST = 'Back to latest';
/** What a task says of itself above its output, and the output. */
const ABOUT = '.task-about';
const OUTPUT = '.task-output';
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
  el.innerHTML = `<div class="task-about">${taskMetaHtml(task)}</div>
    <div class="task-paging" hidden><button class="btn small task-earlier" hidden>${SHOW_EARLIER}</button>
    <button class="btn small task-latest" hidden>${SHOW_LATEST}</button></div><pre class="task-output"></pre>`;
  const out = /** @type {HTMLElement} */ (el.querySelector(OUTPUT));
  const file = task.outputFile;
  if (!file) {
    // Codex's tasks: their output is read only as they end.
    const ended = task.state !== TASK_STATE.running;
    out.textContent = ended ? task.lastLine ?? '' : OUTPUT_AT_END;
    out.classList.toggle('empty', !ended || !task.lastLine);
    return { update: next => { showAbout(el, next); showEnd(out, next.task); }, dispose: () => {} };
  }
  out.textContent = NO_OUTPUT_YET;
  out.classList.add('empty');
  const paging = pagingOf(el, file);
  const stop = followOutput(file, (win, change) => {
    paging(win);
    if (change.kind === OUTPUT_CHANGE.stopped) return;
    const empty = out.classList.contains('empty');
    // Back to latest goes to the end wherever the user was; from there the end keeps following as it arrives.
    const follow = change.kind === OUTPUT_CHANGE.latest
      || (win.live && change.kind !== OUTPUT_CHANGE.earlier && (empty || out.scrollHeight - out.scrollTop - out.clientHeight <= AT_BOTTOM_PX));
    out.classList.remove('empty');
    if (change.kind === OUTPUT_CHANGE.earlier) showBefore(out, win, change);
    else if (change.kind === OUTPUT_CHANGE.added && !empty) out.append(change.added);
    else out.textContent = textOf(win);
    if (follow) out.scrollTop = out.scrollHeight;
  });
  return { update: next => showAbout(el, next), dispose: stop };
}

/**
 * What's said above the output, again as the task changes: how it ended comes after it's shown.
 * @param {HTMLElement} el
 * @param {import('./tasklist.js').TaskItem} item
 */
function showAbout(el, item) {
  const about = el.querySelector(ABOUT);
  if (!about || !item.task) return;
  // A line more above (how it ended) takes height from the output: at its end, it stays there and goes on following.
  const out = el.querySelector(OUTPUT);
  const atEnd = !!out && out.scrollHeight - out.scrollTop - out.clientHeight <= AT_BOTTOM_PX;
  patchHtml(/** @type {HTMLElement} */ (about), taskMetaHtml(item.task));
  if (out && atEnd) out.scrollTop = out.scrollHeight;
}

/**
 * A task whose output is read only as it ends (Codex's): its last line once it has ended, or nothing when it said
 * nothing. Written only when it changed, so a selection in it stays.
 * @param {HTMLElement} out
 * @param {TaskView | undefined} task
 */
function showEnd(out, task) {
  if (!task || task.state === TASK_STATE.running) return;
  const text = task.lastLine ?? '';
  if (out.textContent !== text) out.textContent = text;
  out.classList.toggle('empty', !text);
}

/**
 * Earlier output goes before what's shown, which stays where it was on screen; past the feed's limit its end goes.
 * @param {HTMLElement} out
 * @param {import('./taskfeed.js').OutputWindow} win
 * @param {{ added: string, cutEnd: boolean }} change
 */
function showBefore(out, win, change) {
  const height = out.scrollHeight;
  out.prepend(change.added);
  out.scrollTop += out.scrollHeight - height;
  // What's above stays as it was, so the place on screen does too.
  if (change.cutEnd) out.textContent = textOf(win);
}

/**
 * A task's Show earlier output and Back to latest: what shows them as its window says, and what they do.
 * @param {HTMLElement} el
 * @param {string} file
 */
function pagingOf(el, file) {
  const bar = /** @type {HTMLElement} */ (el.querySelector('.task-paging'));
  const earlier = /** @type {HTMLButtonElement} */ (bar.querySelector('.task-earlier'));
  const latest = /** @type {HTMLButtonElement} */ (bar.querySelector('.task-latest'));
  earlier.addEventListener('click', () => showEarlier(file));
  latest.addEventListener('click', () => showLatest(file));
  /** @param {import('./taskfeed.js').OutputWindow} win */
  return win => {
    earlier.hidden = !hasEarlier(win);
    latest.hidden = win.live;
    bar.hidden = earlier.hidden && latest.hidden;
  };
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
