// @ts-check
// A sub terminal opened in a balloon of Agentic, on one line by time (research/mockups/agentic-balloon-history, One
// thread): where it came from, its prompts and the replies, its questions, commits and their files, and how it ended.
// The dots and the line are those of Recently closed Agents (js/closedsteps.js).

import { escapeHtml, formatTime, formatWhen } from './ui.js';
import { CONVERSATION_STEP } from './constants.js';
import { describeTook } from './schedulerules.js';
import { MINUTE_MS } from './util.js';
import { plainWordsHtml } from './markdown.js';
import { stepHtml, stepLineHtml, noteHtml, REOPEN, REOPEN_LABEL, MOST_STEPS } from './closedsteps.js';
import { NEWS } from './agenticrules.js';
import { ATTR, isOpen, foldAttributes } from './agenticparts.js';
import { PART, shows } from './agenticshows.js';
import { saidIn, filesOf } from './agenticread.js';

/** @typedef {import('./agenticparts.js').Shown} Shown */
/** @typedef {import('./closedsteps.js').Step} Step */
/**
 * A sub terminal, open or closed. ids: the terminals its news goes by; agent: who may be asked for its prompts in short; talk: null without a conversation
 * to read; missing: what stands for one that isn't found; end: its last step; took: how long, 0 when nothing says.
 * @typedef {{ id: string, ids: string[], tab: Tab | null, agent: string | null, from: string | null, begun: number | null, talk: import('./agenticread.js').Talk | null,
 *   missing: string, end: { dot: string, text: string, at: number | null }, took: number }} Sub
 */
/** One line of the thread, and when. @typedef {{ at: number, html: string }} Line */

/** The dot of what goes on now. */
export const NOW = 'now';
/** What it asked and was answered; never the words, which aren't kept. @type {Readonly<Record<string, string>>} */
const ASKED = Object.freeze({ [NEWS.ask]: 'Asked you', [NEWS.answer]: 'You answered' });

/** How long, in whole minutes once it's more than one: it isn't drawn anew each second. @param {number} ms */
const tookText = ms => describeTook(ms < MINUTE_MS ? ms : Math.round(ms / MINUTE_MS) * MINUTE_MS);

/** @param {number | null} at */
const whenOf = at => at ?? Infinity;

/** A long text: two lines of it, all on a click. @param {Shown} shown @param {string} key @param {string} html @param {string} cls */
function wordsHtml(shown, key, html, cls) {
  const open = isOpen(shown, key);
  return `<button class="ag-words ${cls}${open ? ' all' : ''}" ${foldAttributes(key, open)}>${html}</button>`;
}

/** A prompt with the reply to it. @param {Shown} shown @param {Sub} sub @param {Step} prompt @param {Step | undefined} reply */
function turnHtml(shown, sub, prompt, reply) {
  const key = `${sub.id}:${prompt.at}`;
  const time = prompt.at === null ? '' : `<time title="${escapeHtml(formatWhen(prompt.at))}">${escapeHtml(formatTime(prompt.at))}</time>`;
  return `<div class="closed-step prompt tall"><span class="closed-step-dot prompt"></span><div class="ag-turn">${wordsHtml(shown, `you:${key}`, escapeHtml(prompt.text || 'A picture'), 'you')}`
    + `${reply ? wordsHtml(shown, `reply:${key}`, plainWordsHtml(reply.text), 'reply') : ''}${time}</div></div>`;
}

/** @param {Sub} sub */
function filesHtml(sub) {
  const files = sub.talk ? filesOf(sub.talk) : [];
  if (!files.length) return '';
  return `<div class="closed-step tall"><div class="ag-files">${files.map(({ path, added, removed }) =>
    `<div class="ag-file" title="${escapeHtml(path)}"><span>${escapeHtml(path.slice(path.lastIndexOf('/') + 1))}</span><i class="added">+${added}</i><i class="removed">-${removed}</i></div>`).join('')}</div></div>`;
}

/** What it said and made, as the ticks have it. @param {Shown} shown @param {Sub} sub @param {Step[]} steps @returns {Line[]} */
function saidLines(shown, sub, steps) {
  const talk = shows(shown.ws, PART.talk), history = shows(shown.ws, PART.history);
  const lastCommit = shows(shown.ws, PART.changed) ? steps.findLast(s => s.kind === CONVERSATION_STEP.commit) : null;
  return steps.flatMap((step, i) => {
    if (step.kind === CONVERSATION_STEP.reply) return [];
    if (step.kind === CONVERSATION_STEP.prompt && talk) {
      const next = steps.slice(i + 1), end = next.findIndex(s => s.kind === CONVERSATION_STEP.prompt);
      return [{ at: whenOf(step.at), html: turnHtml(shown, sub, step, (end < 0 ? next : next.slice(0, end)).find(s => s.kind === CONVERSATION_STEP.reply)) }];
    }
    if (!history && step !== lastCommit) return [];
    return [{ at: whenOf(step.at), html: (history ? stepLineHtml(step, sub.agent) : '') + (step === lastCommit ? filesHtml(sub) : '') }];
  });
}

/** The newest steps, and what stands for those before them or for none. @param {Sub} sub @returns {{ note: string, steps: Step[] }} */
function stepsOfSub({ talk, missing }) {
  const found = talk ? saidIn(talk) : null;
  if (found === undefined) return { note: 'Loading…', steps: [] };
  if (!found) return { note: missing, steps: [] };
  const own = found.steps.filter(s => s.kind !== CONVERSATION_STEP.reply), first = own.at(-MOST_STEPS);
  const earlier = found.total - Math.min(own.length, MOST_STEPS);
  return { note: earlier > 0 ? `${earlier} earlier` : '', steps: first ? found.steps.slice(found.steps.indexOf(first)) : found.steps };
}

/** @param {Shown} shown @param {Sub} sub */
function linesHtml(shown, sub) {
  const history = shows(shown.ws, PART.history), { note, steps } = stepsOfSub(sub);
  const asked = shows(shown.ws, PART.asks) ? shown.news.filter(one => sub.ids.includes(one.tab) && ASKED[one.kind]) : [];
  const lines = [...saidLines(shown, sub, steps), ...asked.map(({ kind, at }) => ({ at, html: stepHtml({ kind, text: ASKED[kind], at }) }))];
  // Not a - b: of two without a time that's no number.
  const middle = (note ? noteHtml(note) : '') + lines.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1)).map(({ html }) => html).join('');
  const from = history && sub.from ? stepHtml({ kind: 'from', text: `Split from ${sub.from}`, at: sub.begun }) : '';
  const all = from + middle + (history ? stepHtml({ kind: 'end', ...sub.end }) : '');
  return all && `<div class="closed-steps">${all}</div>`;
}

/** @param {Shown} shown @param {Sub} sub */
function footHtml(shown, sub) {
  const id = escapeHtml(sub.id);
  const buttons = sub.tab ? `<button class="btn small" ${ATTR.go}="${id}">Look inside</button>${sub.tab.worktree ? `<button class="btn small" ${ATTR.changes}="${id}">Changes</button>` : ''}`
    : `<button class="btn small" ${REOPEN}="${id}">${REOPEN_LABEL}</button>`;
  return `<div class="ag-thread-foot">${buttons}${sub.took > 0 && shows(shown.ws, PART.took) ? `<small>${tookText(sub.took)}</small>` : ''}</div>`;
}

/** @param {Shown} shown @param {Sub} sub */
export const threadHtml = (shown, sub) => `<div class="ag-thread">${linesHtml(shown, sub)}${footHtml(shown, sub)}</div>`;
