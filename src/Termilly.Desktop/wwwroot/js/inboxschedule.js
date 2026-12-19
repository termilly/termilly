// @ts-check
// A schedule's run in the notification center. What it shows of the run's kept output is a setting (Settings ›
// Notifications): its last line with a chevron that opens the whole output, or its last lines with Show all. A click
// on the row opens the run's report, as before; the output (js/scheduleoutputs.js) is read only when it's shown.

import { escapeHtml, ICONS } from './ui.js';
import { SETTING_VALUES } from './constants.js';
import { DOT } from './inboxgroups.js';
import { STATUS } from './inboxhistory.js';
import { titleLineHtml, clearHtml, dotHtml } from './inboxrows.js';
import { plainWordsHtml } from './markdown.js';

/** How many of the output's last lines a row shows, with Last lines picked. */
export const TAIL_LINES = 3;
/** A row's button that opens or folds its output, and the one that copies it. */
export const OUTPUT_DATA = 'data-run-output';
export const COPY_OUTPUT_DATA = 'data-copy-output';
const OPEN_TIP = 'Show the whole output';
const FOLD_TIP = 'Fold';
const LOADING = 'Loading…';
const NONE_KEPT = 'No output was kept.';

/**
 * How a schedule's row is drawn: the setting, whether its output is open, and the output (undefined while it's read,
 * null when none was kept).
 * @typedef {{ style: string, open: boolean, output: string | null | undefined }} ScheduleRowView
 */

/**
 * The output's last lines with something on them, in order.
 * @param {string} text
 * @param {number} [count]
 */
export const lastLines = (text, count = TAIL_LINES) => text.split(/\r?\n/).map(l => l.trimEnd()).filter(l => l.trim()).slice(-count);

/** @param {string} text */
const outputPre = (text, cls = '') => `<pre class="inbox-output${cls}">${escapeHtml(text)}</pre>`;

/**
 * The whole output under the row, with Open run and Copy; or why there's none yet.
 * @param {string} id
 * @param {string | null | undefined} output
 */
function wholeOutputHtml(id, output) {
  if (output === undefined) return `<div class="inbox-output-note">${LOADING}</div>`;
  if (!output?.trim()) return `<div class="inbox-output-note">${NONE_KEPT}</div>`;
  return `${outputPre(output.trimEnd())}<div class="inbox-output-tools"><button class="inbox-link" data-run="${id}" data-f="${id}:r">Open run</button>
    <button class="pane-btn" ${COPY_OUTPUT_DATA}="${id}" data-f="${id}:c" title="Copy output" aria-label="Copy output">${ICONS.copy}</button></div>`;
}

/**
 * Last line: the row says it, and a chevron by its title opens the whole output in its place.
 * @param {string} id
 * @param {import('./inbox.js').ScheduleNote} n
 * @param {ScheduleRowView} view
 */
function lastLineParts(id, n, view) {
  if (!n.ran) return { inside: detailHtml(n), side: '', below: '' };
  const tip = view.open ? FOLD_TIP : OPEN_TIP;
  const side = `<button class="pane-btn inbox-expand${view.open ? ' open' : ''}" ${OUTPUT_DATA}="${id}" data-f="${id}:o" title="${tip}" aria-label="${tip}" aria-expanded="${view.open}">${ICONS.chevronDown}</button>`;
  return view.open ? { inside: '', side, below: wholeOutputHtml(id, view.output) } : { inside: detailHtml(n), side, below: '' };
}

/**
 * Last lines: the row shows them, and Show all opens the rest; until the output is read, its last line.
 * @param {string} id
 * @param {import('./inbox.js').ScheduleNote} n
 * @param {ScheduleRowView} view
 */
function lastLinesParts(id, n, view) {
  const tail = n.ran && view.output ? lastLines(view.output) : [];
  if (!tail.length) return { inside: detailHtml(n), side: '', below: '' };
  const output = /** @type {string} */ (view.output).trimEnd();
  const count = output.split(/\r?\n/).length;
  // Show all whenever the row leaves something out, blank lines included.
  const more = count > tail.length;
  const label = view.open ? 'Show less' : `Show all ${count} lines`;
  const button = more ? `<button class="inbox-more${view.open ? ' open' : ''}" ${OUTPUT_DATA}="${id}" data-f="${id}:o" aria-expanded="${view.open}">${ICONS.chevronRight}${label}</button>` : '';
  const shown = view.open && more ? wholeOutputHtml(id, output) : outputPre(tail.join('\n'), ' tail');
  return { inside: '', side: '', below: `${shown}${button}` };
}

/** @param {import('./inbox.js').ScheduleNote} n */
const detailHtml = n => `<span class="inbox-detail">${plainWordsHtml(n.detail)}</span>`;

/**
 * A schedule's run: a click opens its report and marks it read. A failed one has a red dot: its group has both kinds.
 * @param {import('./inbox.js').ScheduleNote} n
 * @param {ScheduleRowView} view
 * @returns {import('./inboxgroups.js').Entry}
 */
export function scheduleEntry(n, view) {
  const id = escapeHtml(n.id);
  const dot = n.failed ? DOT.error : DOT.schedule;
  const lines = view.style === SETTING_VALUES.scheduleOutput.lastLines;
  const { inside, side, below } = lines ? lastLinesParts(id, n, view) : lastLineParts(id, n, view);
  const unread = !n.opened;
  const html = `<div class="inbox-row inbox-run${side ? ' has-expand' : ''}"><button class="inbox-item${unread ? ' unread' : ''}" data-run="${id}" data-opened="${id}" data-f="${id}:i">
    ${n.failed ? dotHtml(dot) : ''}
    <span class="inbox-text">${titleLineHtml(null, n.title, n.at)}${inside}</span>
  </button>${side}${clearHtml(n.id)}${below ? `<div class="inbox-run-output${n.failed ? ' dotted' : ''}">${below}</div>` : ''}</div>`;
  return { at: n.at, html, key: n.id, status: STATUS.schedule, tabId: null, dot, unread, waiting: false };
}
