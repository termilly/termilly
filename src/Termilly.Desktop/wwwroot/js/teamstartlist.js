// @ts-check
// The To do tasks and GitHub issues a new team run's start page lists to pick from (js/teamstart.js).

import { tabsOf, tabTitle } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { listOf, terminalList, workspaceList } from './todo.js';
import { liveRuns } from './teamstate.js';
import { pickIssues } from './teampick.js';
import { form, START_SOURCE } from './teamstartform.js';

/** To do tasks a run that isn't done already has: they can't be picked again. */
export const taken = () => new Set(liveRuns().flatMap(r => [...(r.todo ? [r.todo.task] : []), ...r.alsoTodo]));

/**
 * The workspace's open To do tasks that no run has: its own list's, then each of its terminals'.
 * @param {Workspace} ws
 * @returns {{ task: TodoTask, from: string }[]}
 */
export function todoRows(ws) {
  const busy = taken();
  const open = (/** @type {import('./todo.js').ListRef} */ ref, /** @type {string} */ from) =>
    (listOf(ref)?.tasks ?? []).filter(t => !t.done && !busy.has(t.id)).map(task => ({ task, from }));
  return [...open(workspaceList(ws), ''), ...tabsOf(ws).flatMap(tab => open(terminalList(tab), tabTitle(tab)))];
}

/** Whether a row's words have what's searched for. @param {string} text */
const matches = text => !form.search.trim() || text.toLowerCase().includes(form.search.trim().toLowerCase());

/** A row to tick. @param {{ id: string, on: boolean, title: string, sub: string, kind: string }} row */
const pickRow = ({ id, on, title, sub, kind }) => `<button class="tm-pick${on ? ' on' : ''}" role="checkbox" aria-checked="${on}" data-tm-pick="${kind}" data-id="${escapeHtml(id)}">
    <span class="tm-pick-box">${on ? ICONS.tick : ''}</span><span class="tm-pick-text"><span class="tm-pick-title">${escapeHtml(title)}</span>${sub ? `<span class="tm-pick-sub">${escapeHtml(sub)}</span>` : ''}</span></button>`;

/** @param {Workspace} ws */
export function todoListHtml(ws) {
  const rows = todoRows(ws).filter(r => matches(`${r.task.text} ${r.task.details ?? ''}`));
  if (!rows.length) return `<div class="tm-pick-none">${form.search.trim() ? 'No task matches the search.' : 'No open tasks in this workspace.'}</div>`;
  return rows.map(({ task, from }) => pickRow({
    id: task.id, on: form.picked.has(task.id), title: task.text, kind: START_SOURCE.todo,
    sub: [from, (task.details ?? '').split('\n').find(l => l.trim()) ?? ''].filter(Boolean).join(' · '),
  })).join('');
}

export function issueListHtml() {
  if (pickIssues.error) return `<div class="tm-pick-none">${escapeHtml(pickIssues.error)}</div>`;
  if (!pickIssues.loaded) return '<div class="tm-pick-none">Loading</div>';
  if (!pickIssues.list.length) return `<div class="tm-pick-none">${form.search.trim() ? 'No issue matches the search.' : 'No open issues.'}</div>`;
  return pickIssues.list.map(issue => pickRow({
    id: String(issue.number), on: form.issues.has(issue.number), title: `#${issue.number} ${issue.title}`, kind: START_SOURCE.issues,
    sub: issue.labels.map(l => l.name).join(', '),
  })).join('');
}
