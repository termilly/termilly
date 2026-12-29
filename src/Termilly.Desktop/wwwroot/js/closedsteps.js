// @ts-check
// The steps under an agent in Recently closed Agents (research/mockups/closed-agents-threads, B): its arrow shows what it
// was split from, the user's prompts, its commits and how it ended. The host reads them from the agent's own files, only
// once an arrow is opened. js/sidebargrouprows.js draws them with the row.

import { emit, EVENTS } from './store.js';
import { request } from './host.js';
import { PAGE } from './protocol.js';
import { CONVERSATION_STEP } from './constants.js';
import { escapeHtml, formatTime, formatWhen, ICONS } from './ui.js';
import { savedAgentSession } from './agentsession.js';
import { missingHere, onServer } from './closedchats.js';
import { ENDED } from './closedorigin.js';

/** @typedef {import('./searchresults.js').HistoryEntry} HistoryEntry */
/** @typedef {{ kind: string, text: string, at: number | null }} Step */

/** A row's arrow, and whose it is. */
export const STEPS_FOLD = 'data-closed-steps';
/** An agent lists this many of its steps, the newest. */
export const MOST_STEPS = 20;

/** The two lines around what the host read: where it came from, and how it ended. Their classes, as a step's kind is its own. */
const FROM = 'from';
const END = 'end';
const CLOSED = 'closed';
/** @type {Record<string, string>} */
const END_TEXT = Object.freeze({ [ENDED.merged]: 'Merged', [ENDED.reported]: 'Reported to its parent', [ENDED.unchanged]: 'Closed with no changes', [CLOSED]: 'Closed' });
const STOPPED_TEXT = 'You stopped it';
/** A prompt with no words of its own. */
const PICTURE_TEXT = 'A picture';

/** The entries whose steps show. @type {Set<string>} */
const open = new Set();
/** What the host answered, by entry: null when the conversation isn't on this computer. @type {Map<string, { steps: Step[], total: number } | null>} */
const read = new Map();

/** @param {HistoryEntry} entry */
export const stepsShown = entry => open.has(entry.id);

/** @param {HistoryEntry} entry */
export const stepsFoldHtml = entry =>
  `<span class="ws-chev win-fold" ${STEPS_FOLD}="${escapeHtml(entry.id)}" role="button" aria-expanded="${stepsShown(entry)}" title="${stepsShown(entry) ? 'Hide' : 'Show'} its steps">${ICONS.rowChevron}</span>`;

/** Shows an entry's steps, or hides them. @param {HistoryEntry} entry */
export function foldSteps(entry) {
  if (!open.delete(entry.id)) {
    open.add(entry.id);
    void ask(entry);
  }
  emit(EVENTS.sidebar);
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

/** @param {{ kind: string, text: string, at?: number | null, dot?: string }} step */
function stepHtml({ kind, text, at = null, dot = kind }) {
  const time = at === null ? '' : `<time title="${escapeHtml(formatWhen(at))}">${escapeHtml(formatTime(at))}</time>`;
  return `<div class="closed-step ${kind}"><span class="closed-step-dot ${dot}"></span><span class="closed-step-text" title="${escapeHtml(text)}">${escapeHtml(text)}</span>${time}</div>`;
}

/** @param {Step} step */
const readHtml = step => stepHtml({ ...step, text: step.kind === CONVERSATION_STEP.stopped ? STOPPED_TEXT : step.text || PICTURE_TEXT });
const noteHtml = (/** @type {string} */ text) => `<div class="closed-step note"><span class="closed-step-text">${escapeHtml(text)}</span></div>`;

/** What stands between where it came from and how it ended. @param {HistoryEntry} entry */
function middleHtml(entry) {
  if (onServer(entry)) return noteHtml(missingHere(entry));
  const found = read.get(entry.id);
  if (found === undefined) return noteHtml('Loading…');
  if (found === null) return noteHtml(missingHere(entry));
  const newest = found.steps.slice(-MOST_STEPS);
  const earlier = found.total - newest.length;
  return (earlier > 0 ? noteHtml(`${earlier} earlier`) : '') + newest.map(readHtml).join('');
}

/** An entry's steps, for under its row; empty while they're hidden. @param {HistoryEntry} entry */
export function stepsHtml(entry) {
  if (!stepsShown(entry)) return '';
  const ended = entry.ended && Object.hasOwn(END_TEXT, entry.ended) ? entry.ended : CLOSED;
  return `<div class="closed-steps">${entry.startedBy ? stepHtml({ kind: FROM, text: `Split from ${entry.startedBy.name}` }) : ''}${middleHtml(entry)}`
    + `${stepHtml({ kind: END, text: END_TEXT[ended], at: entry.closedAt, dot: ended })}</div>`;
}
