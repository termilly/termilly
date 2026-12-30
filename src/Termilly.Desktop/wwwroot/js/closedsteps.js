// @ts-check
// The steps under an agent in Recently closed Agents (research/mockups/closed-agents-threads, B): a click on its row shows
// what it was split from, the user's prompts in short (js/promptlines.js), its commits, the agents it started, each opened
// the same way, how it ended, and Reopen. The host reads them from the agent's own files, only once a row is opened.
// js/sidebargrouprows.js draws them with the row.

import { state, emit, EVENTS, DEFAULT_TAB_TITLE } from './store.js';
import { request } from './host.js';
import { PAGE } from './protocol.js';
import { CONVERSATION_STEP } from './constants.js';
import { escapeHtml, formatTime, formatWhen, badgeHtml, BADGE_SIZE } from './ui.js';
import { savedAgentSession } from './agentsession.js';
import { missingHere, onServer } from './closedchats.js';
import { closedTerminal, closedTerminals } from './closedterminals.js';
import { isAgentEntry } from './closedagents.js';
import { shortLine } from './promptlines.js';
import { ENDED, keptTerminals } from './closedorigin.js';

/** @typedef {import('./searchresults.js').HistoryEntry} HistoryEntry */
/** @typedef {{ kind: string, text: string, at: number | null }} Step */

/** What a click on a row folds, and whose it is: the entry's id, after those of the agents it's listed under. */
export const STEPS_FOLD = 'data-closed-steps';
const UNDER = '>';
/** A closed terminal's row: in the group's list and under the agent that started it. */
export const CLOSED_ROW = 'data-group-closed';
/** Opens a closed terminal again: the last line under its row. */
export const REOPEN = 'data-group-reopen';
export const REOPEN_LABEL = 'Reopen';
/** An agent lists this many of its steps, the newest. */
export const MOST_STEPS = 20;

/** The two lines around what the host read: where it came from, and how it ended. Their classes, as a step's kind is its own. */
const FROM = 'from';
const END = 'end';
const CLOSED = 'closed';
/** @type {Record<string, string>} */
export const END_TEXT = Object.freeze({ [ENDED.merged]: 'Merged', [ENDED.reported]: 'Reported to its parent', [ENDED.unchanged]: 'Closed with no changes', [CLOSED]: 'Closed' });
const STOPPED_TEXT = 'You stopped it';

/** The rows whose steps show. @type {Set<string>} */
const open = new Set();
/** What the host answered, by entry: null when the conversation isn't on this computer. @type {Map<string, { steps: Step[], total: number } | null>} */
const read = new Map();

/** @param {HistoryEntry} entry @param {string} [row] its own, under another agent */
export const stepsShown = (entry, row = entry.id) => open.has(row);

/** What a row's button carries, for its click and for screen readers. @param {HistoryEntry} entry @param {string} [row] */
export const stepsFoldAttributes = (entry, row = entry.id) => `${STEPS_FOLD}="${escapeHtml(row)}" aria-expanded="${open.has(row)}"`;

/** Shows a row's steps, or hides them; false when its entry is gone. @param {string} row */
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

/**
 * How the host finds a closed agent's conversation, and which part of it is its own (C#: StepsRequest).
 * @param {HistoryEntry} entry
 * @param {import('./agentsession.js').AgentSessionToResume} saved
 */
export const conversationOf = (entry, saved) => ({
  agent: saved.kind, session: saved.session, folder: saved.folder ?? entry.worktree?.path ?? entry.cwd ?? null,
  // An entry from before who started it was kept: a chat that began in another folder is taken for a copy.
  worktree: entry.startedBy === undefined ? entry.worktree?.path ?? null : null,
  since: entry.startedBy?.since ?? null, opened: entry.startedAt ?? null,
});

/** How a closed agent ended, and that in words. @param {HistoryEntry} entry */
export function endOf(entry) {
  const kind = entry.ended && Object.hasOwn(END_TEXT, entry.ended) ? entry.ended : CLOSED;
  return { kind, text: END_TEXT[kind] };
}

/** Asks for an entry's steps, unless they're here: a closed agent has no new ones. @param {HistoryEntry} entry */
async function ask(entry) {
  const saved = savedAgentSession(entry);
  if (!saved || onServer(entry) || read.get(entry.id)) return;
  read.delete(entry.id);
  const answer = await request(PAGE.conversationsStepsread, { of: conversationOf(entry, saved) });
  read.set(entry.id, answer.found ?? null);
  emit(EVENTS.sidebar);
}

/** @param {number | null} at */
const timeHtml = at => (at === null ? '' : `<time title="${escapeHtml(formatWhen(at))}">${escapeHtml(formatTime(at))}</time>`);

/** @param {{ kind: string, text: string, at?: number | null, dot?: string, full?: string }} step full: all of its text, when that's a short line */
export const stepHtml = ({ kind, text, at = null, dot = kind, full = text }) =>
  `<div class="closed-step ${kind}"><span class="closed-step-dot ${dot}"></span><span class="closed-step-text" title="${escapeHtml(full || text)}">${escapeHtml(text)}</span>${timeHtml(at)}</div>`;

/** What the host read, a line each. @param {Step} step @param {string | null | undefined} agent who may be asked for a prompt in short (js/promptlines.js) */
export function stepLineHtml(step, agent) {
  if (step.kind === CONVERSATION_STEP.stopped) return stepHtml({ ...step, text: STOPPED_TEXT });
  if (step.kind !== CONVERSATION_STEP.prompt) return stepHtml(step);
  return stepHtml({ ...step, text: shortLine(step.text, agent), full: step.text });
}
export const noteHtml = (/** @type {string} */ text) => `<div class="closed-step note"><span class="closed-step-text">${escapeHtml(text)}</span></div>`;

/** The closed agents some terminals started, latest first. @param {string[]} terminals */
export const closedAgentsOf = terminals => (terminals.length ? closedTerminals().filter(e => e.startedBy && terminals.includes(e.startedBy.id) && isAgentEntry(e)) : []);

/** The closed agents an entry's terminal started. @param {HistoryEntry} entry */
const startedFrom = entry => closedAgentsOf(keptTerminals(entry)).filter(e => e.id !== entry.id);

/** An agent it started: a click shows its own steps. @param {HistoryEntry} entry @param {string} row @returns {string} */
function memberHtml(entry, row) {
  const name = entry.customName ?? entry.name ?? DEFAULT_TAB_TITLE;
  return `<button class="closed-step member${open.has(row) ? ' open' : ''}" ${CLOSED_ROW}="${escapeHtml(entry.id)}" ${stepsFoldAttributes(entry, row)}>${badgeHtml(state.profiles.find(p => p.id === entry.profile) ?? null, BADGE_SIZE.tiny)}`
    + `<span class="closed-step-text" title="${escapeHtml(name)}">${escapeHtml(name)}</span>${timeHtml(entry.startedAt ?? null)}</button>${stepsHtml(entry, row)}`;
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
  const agent = entry.noHistory || onServer(entry) ? null : savedAgentSession(entry)?.kind;
  const all = [...steps.map(step => ({ at: step.at ?? Infinity, html: stepLineHtml(step, agent) })), ...members];
  // Not a - b: of two without a time that's no number.
  return (note ? noteHtml(note) : '') + all.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1)).map(({ html }) => html).join('');
}

/** An entry's steps, for under its row; empty while they're hidden. @param {HistoryEntry} entry @param {string} [row] its own, under the agent that started it @returns {string} */
export function stepsHtml(entry, row = entry.id) {
  if (!open.has(row)) return '';
  const ended = endOf(entry);
  // Under the agent that started it, that needs no saying.
  const from = entry.startedBy && row === entry.id ? stepHtml({ kind: FROM, text: `Split from ${entry.startedBy.name}` }) : '';
  return `<div class="closed-steps">${from}${middleHtml(entry, row)}`
    + `${stepHtml({ kind: END, text: ended.text, at: entry.closedAt, dot: ended.kind })}`
    + `<button class="closed-step reopen" ${REOPEN}="${escapeHtml(entry.id)}"><span class="closed-step-text">${REOPEN_LABEL}</span></button></div>`;
}
