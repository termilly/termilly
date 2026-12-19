// @ts-check
// The task viewer's list (js/taskviewer.js): a terminal's subagents and background tasks, running ones first, then the
// finished ones, which stay until cleared. Each line shows its own on click; on hover it has Split right, Split down,
// Own window and, once finished, Clear. One in a window of its own carries the window's mark.

import { ICONS, escapeHtml } from './ui.js';
import { taskLists } from './tasklist.js';
import { itemLabelHtml } from './taskwindow.js';
import { SPLIT } from './taskparts.js';

/** A window's mark on a line whose item is in one (12px, on the pixel grid). */
const IN_WINDOW_MARK = '<svg class="task-in-window" viewBox="0 0 12 12"><rect x="1.5" y="3.5" width="7" height="7"/><path d="M4.5 1.5h6v6"/></svg>';

/** A line's Split right and Split down: it shows beside or under the part whose list this is. */
const SPLIT_BUTTONS = `<button class="pane-btn" data-split="${SPLIT.right}" title="Split right">${ICONS.splitRight}</button>`
  + `<button class="pane-btn" data-split="${SPLIT.down}" title="Split down">${ICONS.splitDown}</button>`;

/**
 * The list's lines and headings, the one shown marked.
 * @param {Tab} tab
 * @param {string} shown
 */
export function listHtml(tab, shown) {
  const { running, finished } = taskLists(tab);
  /** @param {import('./tasklist.js').TaskItem} item @param {boolean} done */
  const line = (item, done) => {
    const inWindow = tab.taskWindows?.has(item.key);
    return `<div class="task-line${item.key === shown ? ' on' : ''}" data-key="${escapeHtml(item.key)}">${itemLabelHtml(item)}
      ${inWindow ? IN_WINDOW_MARK : ''}${item.key === shown ? '' : SPLIT_BUTTONS}<button class="pane-btn" data-window title="${inWindow ? 'In its own window' : 'Own window'}">${ICONS.detach}</button>
      ${done ? `<button class="pane-btn" data-clear title="Clear">${ICONS.close}</button>` : ''}</div>`;
  };
  return `${running.length ? `<div class="task-list-head">Running ${running.length}</div>${running.map(item => line(item, false)).join('')}` : ''}
    ${finished.length ? `<div class="task-list-head">Finished ${finished.length}<button class="task-clear-all" data-clear-all>Clear</button></div>
      <div class="task-list-finished">${finished.map(item => line(item, true)).join('')}</div>` : ''}`;
}
