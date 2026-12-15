// @ts-check
// Tasks of a plan that would change the same files at the same time (C#: Teams/SharedFiles.cs finds them and puts them in
// order), as the plan shows them: a box above the tasks, then a line once you chose (research/mockups/team-shared-files A).

import { escapeHtml, ICONS } from './ui.js';
import { SHARED_CHOICE, TEAM_ACTION } from './constants.js';
import { teamAction } from './teamstate.js';
import { andList } from './teamwho.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */
/** @typedef {import('./teamstate.js').SharedFiles} SharedFiles */

/** Ask to split it: the page puts the words in the plan's field for a change, and you send them. */
export const SPLIT_ACT = 'splitShared';
/** @param {SharedFiles} s */
const whyText = s => `They would be built at the same time and may conflict when the ${s.tasks.length === 2 ? 'second' : 'next one'} is accepted.`;

/** @param {SharedFiles} s */
const tasksOf = s => andList(s.tasks.map(n => `#${n}`));
/** @param {SharedFiles} s */
const bothOrAll = s => (s.tasks.length === 2 ? 'both' : 'all');

/** The first file, and how many more; all of them on hover. @param {SharedFiles} s */
function filesHtml(s) {
  const more = s.files.length - 1;
  return `<code title="${escapeHtml(s.files.join('\n'))}">${escapeHtml(s.files[0])}</code>${more ? ` and ${more} more file${more === 1 ? '' : 's'}` : ''}`;
}

/** Nothing chosen, and the tasks can still run at the same time. @param {SharedFiles} s */
const isOpen = s => !s.choice && !s.settled;

/** @param {string} svg @param {string} [look] */
const iconHtml = (svg, look = '') => `<span class="ic${look ? ` ${look}` : ''}">${svg}</span>`;

/** The button that makes your choice about one; no choice undoes it. @param {number} index @param {string} choice @param {string} label */
const choiceHtml = (index, choice, label) => `<button class="${choice ? '' : 'link-'}btn" data-tm="${TEAM_ACTION.sharedFiles}" data-shared="${index}" data-choice="${choice}">${label}</button>`;

/** @param {SharedFiles} s @param {number} index @param {boolean} canAsk */
function boxHtml(s, index, canAsk) {
  const [first, second] = s.tasks;
  const order = s.tasks.length === 2 ? `Make #${second} wait for #${first}` : 'Run them in order';
  return `<div class="tm-shared">${iconHtml(ICONS.warning)}<div class="tm-shared-says"><b>${tasksOf(s)} ${bothOrAll(s)} change ${filesHtml(s)}</b><span>${whyText(s)}</span></div>
    <div class="tm-shared-btns">${choiceHtml(index, SHARED_CHOICE.inOrder, order)}${choiceHtml(index, SHARED_CHOICE.asIs, 'Leave as is')}${canAsk ? `<button class="btn" data-tm="${SPLIT_ACT}" data-shared="${index}">Ask to split it</button>` : ''}</div></div>`;
}

/** What you chose, with the way back. @param {SharedFiles} s @param {number} index */
function chosenHtml(s, index) {
  const [first, second] = s.tasks;
  if (s.choice === SHARED_CHOICE.inOrder) {
    const says = s.tasks.length === 2 ? `#${second} waits for #${first}, so it starts with #${first}'s ${filesHtml(s)}` : `${tasksOf(s)} run in order, as they all change ${filesHtml(s)}`;
    return `<div class="tm-shared-chosen">${iconHtml(ICONS.tick, 'ok')}<span>${says}</span>${choiceHtml(index, '', 'Undo')}</div>`;
  }
  return `<div class="tm-shared-chosen">${iconHtml(ICONS.info)}<span>${tasksOf(s)} ${bothOrAll(s)} change ${filesHtml(s)} and run side by side</span>${choiceHtml(index, '', 'Change')}</div>`;
}

/**
 * The plan's shared files above its tasks: each in a box until you chose, then in a line. One that another choice
 * settled isn't there.
 * @param {TeamRun} run
 * @param {boolean} canAsk there's an Orchestrator to ask for another split
 */
export const sharedFilesHtml = (run, canAsk) => (run.planShared ?? []).map((s, i) => {
  if (isOpen(s)) return boxHtml(s, i, canAsk);
  return s.choice === SHARED_CHOICE.inOrder || !s.settled ? chosenHtml(s, i) : '';
}).join('');

/**
 * A task's files, the ones it shares with a task beside it marked.
 * @param {TeamRun} run @param {import('./teamstate.js').RunTask} t
 */
export function taskFilesHtml(run, t) {
  const shared = new Set((run.planShared ?? []).filter(s => !s.settled && s.tasks.includes(t.number)).flatMap(s => s.files.map(f => f.toLowerCase())));
  const files = t.files ?? [];
  if (!files.some(f => shared.has(f.toLowerCase()))) return escapeHtml(files.join(', '));
  return `<span>${files.map(f => (shared.has(f.toLowerCase()) ? `<mark>${escapeHtml(f)}</mark>` : escapeHtml(f))).join(', ')}</span>`;
}

/** What the notification center's card says of them: Approve there leaves them as they are. @param {TeamRun} run */
export function sharedShort(run) {
  const open = (run.planShared ?? []).filter(isOpen);
  if (!open.length) return '';
  if (open.length > 1) return 'Some tasks change the same files. Approve leaves them as they are.';
  return `${open[0].tasks.length} tasks change the same file${open[0].files.length > 1 ? 's' : ''}. Approve leaves it as is.`;
}

/** What Ask to split it writes for the Orchestrator, after what's typed already. @param {SharedFiles} s @param {string} typed */
export function splitText(s, typed) {
  const ask = `Split the work so ${tasksOf(s)} don't ${bothOrAll(s)} change ${s.files.join(', ')}.`;
  return typed.includes(ask) ? typed : [typed.trim(), ask].filter(Boolean).join(' ');
}

/**
 * Your choice about one of them: the host puts the tasks in order and sends the run again.
 * @param {TeamRun} run @param {{ id: string }} plan the plan's item @param {HTMLElement} button
 */
export const chooseShared = (run, plan, button) => teamAction(run.id, TEAM_ACTION.sharedFiles, { item: plan.id, shared: Number(button.dataset.shared), text: button.dataset.choice ?? '' });
