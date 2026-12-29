// @ts-check
// The steps under an agent in Recently closed Agents (research/mockups/closed-agents-threads, B): its arrow shows what it
// was split from, the user's prompts in short (js/promptlines.js), its commits, the agents it started, each with an arrow
// of its own, and how it ended. The host reads them from the agent's own files, only once an arrow is opened.
// js/sidebargrouprows.js draws them with the row.

import { state, emit, EVENTS, DEFAULT_TAB_TITLE } from './store.js';
import { request } from './host.js';
import { PAGE } from './protocol.js';
import { CONVERSATION_STEP } from './constants.js';
import { escapeHtml, formatTime, formatWhen, badgeHtml, ICONS, BADGE_SIZE } from './ui.js';
import { savedAgentSession } from './agentsession.js';
import { missingHere, onServer } from './closedchats.js';
import { closedTerminal, closedTerminals } from './closedterminals.js';
import { isAgentEntry } from './closedagents.js';
import { shortLine } from './promptlines.js';
import { ENDED } from './closedorigin.js';

/** @typedef {import('./searchresults.js').HistoryEntry} HistoryEntry */
/** @typedef {{ kind: string, text: string, at: number | null }} Step */

/** A row's arrow, and whose it is: the entry's id, after those of the agents it's listed under. */
export const STEPS_FOLD = 'data-closed-steps';
const UNDER = '>';
/** A closed terminal's row, which a click opens again: in the group's list and under the agent that started it. */
export const CLOSED_ROW = 'data-group-closed';
/** An agent lists this many of its steps, the newest. */
export const MOST_STEPS = 20;

/** The two lines around what the host read: where it came from, and how it ended. Their classes, as a step's kind is its own. */
const FROM = 'from';
const END = 'end';
const CLOSED = 'closed';
/** @type {Record<string, string>} */
const END_TEXT = Object.freeze({ [ENDED.merged]: 'Merged', [ENDED.reported]: 'Reported to its parent', [ENDED.unchanged]: 'Closed with no changes', [CLOSED]: 'Closed' });
const STOPPED_TEXT = 'You stopped it';

/** The rows whose steps show, by their arrows. @type {Set<string>} */
const open = new Set();
/** What the host answered, by entry: null when the conversation isn't on this computer. @type {Map<string, { steps: Step[], total: number } | null>} */
const read = new Map();

/** @param {HistoryEntry} entry @param {string} [row] its arrow, under another agent */
export const stepsShown = (entry, row = entry.id) => open.has(row);

/** @param {HistoryEntry} entry @param {string} [row] */
export const stepsFoldHtml = (entry, row = entry.id) =>
  `<span class="ws-chev win-fold" ${STEPS_FOLD}="${escapeHtml(row)}" role="button" aria-expanded="${open.has(row)}" title="${open.has(row) ? 'Hide' : 'Show'} its steps">${ICONS.rowChevron}</span>`;

/** Shows a row's steps, or hides them; false when its entry is gone. @param {string} row its arrow */
export function foldSteps(row) {
  const entry = closedTerminal(row.slice(row.lastIndexOf(UNDER) + 1));
  if (!entry) return false;
  if (!open.delete(row)) {
    open.add(row);
    void ask(entry);
  }
  emit(EVENTS.sidebar);
  return true;
}

/** Asks for an entry's steps, unless they're here: a closed agent has no new ones. @param {HistoryEntry} entry */
async function ask(entry) {
  const saved = savedAgentSession(entry);
  if (!saved || onServer(entry) || read.get(entry.id)) return;
  read.delete(entry.id);
  const of = { agent: saved.kind, session: saved.session, folder: saved.folder ?? entry.worktree?.path ?? entry.cwd ?? null,
    // An entry from before who started it was kept: a chat that began in another folder is taken for a copy.
    worktree: entry.startedBy === undefined ? entry.worktree?.path ?? null : null,
    since: entry.startedBy?.since ?? null, opened: entry.startedAt ?? null };
  const answer = await request(PAGE.conversationsStepsread, { of });
  read.set(entry.id, answer.found ?? null);
  emit(EVENTS.sidebar);
}

/** @param {number | null} at */
const timeHtml = at => (at === null ? '' : `<time title="${escapeHtml(formatWhen(at))}">${escapeHtml(formatTime(at))}</time>`);

/** @param {{ kind: string, text: string, at?: number | null, dot?: string, full?: string }} step full: all of its text, when that's a short line */
const stepHtml = ({ kind, text, at = null, dot = kind, full = text }) =>
  `<div class="closed-step ${kind}"><span class="closed-step-dot ${dot}"></span><span class="closed-step-text" title="${escapeHtml(full || text)}">${escapeHtml(text)}</span>${timeHtml(at)}</div>`;

/** @param {HistoryEntry} entry @param {Step} step */
function readHtml(entry, step) {
  if (step.kind === CONVERSATION_STEP.stopped) return stepHtml({ ...step, text: STOPPED_TEXT });
  if (step.kind !== CONVERSATION_STEP.prompt) return stepHtml(step);
  return stepHtml({ ...step, text: shortLine(step.text, entry.noHistory || onServer(entry) ? null : savedAgentSession(entry)?.kind), full: step.text });
}
const noteHtml = (/** @type {string} */ text) => `<div class="closed-step note"><span class="closed-step-text">${escapeHtml(text)}</span></div>`;

/**
 * The closed agents an entry's terminal started. An entry from before its terminals were kept has one by its earlier output.
 * @param {HistoryEntry} entry
 */
function startedFrom(entry) {
  const terminals = entry.terminals ?? (entry.earlier ? [entry.earlier] : []);
  return terminals.length ? closedTerminals().filter(e => e.id !== entry.id && e.startedBy && terminals.includes(e.startedBy.id) && isAgentEntry(e)) : [];
}

/** An agent it started: a click opens it again, its arrow shows its own steps. @param {HistoryEntry} entry @param {string} row @returns {string} */
function memberHtml(entry, row) {
  const name = entry.customName ?? entry.name ?? DEFAULT_TAB_TITLE;
  return `<button class="closed-step member${open.has(row) ? ' open' : ''}" ${CLOSED_ROW}="${escapeHtml(entry.id)}">${badgeHtml(state.profiles.find(p => p.id === entry.profile) ?? null, BADGE_SIZE.tiny)}`
    + `<span class="closed-step-text" title="${escapeHtml(name)}">${escapeHtml(name)}</span>${stepsFoldHtml(entry, row)}${timeHtml(entry.startedAt ?? null)}</button>${stepsHtml(entry, row)}`;
}

/** What the host read of an entry, and what came before that. @param {HistoryEntry} entry @returns {{ note: string, steps: Step[] }} */
function readOf(entry) {
  const found = onServer(entry) ? null : read.get(entry.id);
  if (found === undefined) return { note: 'Loading…', steps: [] };
  if (found === null) return { note: missingHere(entry), steps: [] };
  const steps = found.steps.slice(-MOST_STEPS), earlier = found.total - steps.length;
  return { note: earlier > 0 ? `${earlier} earlier` : '', steps };
}

/** What stands between where it came from and how it ended, by time. @param {HistoryEntry} entry @param {string} row @returns {string} */
function middleHtml(entry, row) {
  const { note, steps } = readOf(entry), above = row.split(UNDER);
  const members = startedFrom(entry).filter(e => !above.includes(e.id)).map(e => ({ at: e.startedAt ?? e.closedAt, html: memberHtml(e, row + UNDER + e.id) }));
  const all = [...steps.map(step => ({ at: step.at ?? Infinity, html: readHtml(entry, step) })), ...members];
  // Not a - b: of two without a time that's no number.
  return (note ? noteHtml(note) : '') + all.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1)).map(({ html }) => html).join('');
}

/** An entry's steps, for under its row; empty while they're hidden. @param {HistoryEntry} entry @param {string} [row] its arrow, under the agent that started it @returns {string} */
export function stepsHtml(entry, row = entry.id) {
  if (!open.has(row)) return '';
  const ended = entry.ended && Object.hasOwn(END_TEXT, entry.ended) ? entry.ended : CLOSED;
  // Under the agent that started it, that needs no saying.
  const from = entry.startedBy && row === entry.id ? stepHtml({ kind: FROM, text: `Split from ${entry.startedBy.name}` }) : '';
  return `<div class="closed-steps">${from}${middleHtml(entry, row)}`
    + `${stepHtml({ kind: END, text: END_TEXT[ended], at: entry.closedAt, dot: ended })}</div>`;
}
