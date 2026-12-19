// @ts-check
// A run's goal and approach in short (research/mockups/team-pages, part 2): the Orchestrator's own line and two
// sentences, or the start of the whole text in a run from before it wrote them; and the closed box the whole text waits
// in, opened with a click, Enter or Space. What's open is kept per run.

import { escapeHtml, ICONS } from './ui.js';
import { iconHtml } from './teamviews.js';
import { markdownHtml } from './markdown.js';

/** Opens or closes a box (PLAN_ACT and the like: what a click in the page does itself). */
export const FOLD_ACT = 'fold-text';
/** The boxes: the plan's two, and the goal's on the Summary, closed there whatever was left open on the plan. */
export const FOLD = Object.freeze({ goal: 'goal', approach: 'approach', summaryGoal: 'summaryGoal' });
/** How many sentences the approach has in short. */
const SHORT_SENTENCES = 2;
/** Where a sentence ends: its stop and a space. Not after a digit: "1. First" is a list. */
const SENTENCE_END = /(?<=[^\d\s][.!?])\s+/;
const PARAGRAPH_END = /\n\s*\n/;

/** The open boxes, as the run and the box. @type {Set<string>} */
const open = new Set();
const keyOf = (/** @type {string} */ run, /** @type {string} */ fold) => `${run}:${fold}`;

/** @param {string} run @param {string} fold */
export function toggleFold(run, fold) {
  const key = keyOf(run, fold);
  if (!open.delete(key)) open.add(key);
}

/** "1 word", "620 words". @param {number} n @param {string} thing */
export const countOf = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** The approach in two sentences. @param {{ planShort?: string, planNote: string }} run */
export const shortApproach = run => run.planShort || run.planNote.trim().split(SENTENCE_END).slice(0, SHORT_SENTENCES).join(' ');

/** @param {string} path */
const nameOfFile = path => path.split(/[\\/]/).pop() ?? path;

/**
 * How long the goal is and where it came from: "620 words · from To do and notepad-export.md".
 * @param {{ goal: string, todo: unknown, files?: string[] }} run
 */
export function goalSize(run) {
  const from = [...(run.todo ? ['To do'] : []), ...(run.files ?? []).map(nameOfFile)];
  const last = from.pop();
  const source = last === undefined ? '' : ` · from ${from.length ? `${from.join(', ')} and ` : ''}${last}`;
  return `${countOf(run.goal.trim().split(/\s+/).length, 'word')}${source}`;
}

/**
 * The goal under the run's title, which the bar shows: the host names the run from the goal's first line, so that line
 * is left out (a To do task's description follows it) when the name says all of it. A goal of one line, or a first
 * line the name had to cut short, is shown whole.
 * @param {{ name: string, goal: string }} run
 */
export function goalBesidesTitle(run) {
  const [first, ...rest] = run.goal.trim().split('\n');
  const said = first.trim().replace(/[.:]+$/, '') === run.name;
  return (said && rest.join('\n').trim()) || run.goal.trim();
}

/**
 * The goal in the Orchestrator's one line; in a run without one, its first line.
 * @param {{ name: string, goal: string, goalLine?: string }} run
 * @param {number} [longest] where a first line is cut short
 */
export function goalLineOf(run, longest = Infinity) {
  if (run.goalLine) return run.goalLine;
  const first = goalBesidesTitle(run).split('\n')[0].trim().replace(/:$/, '');
  return first.length > longest ? `${first.slice(0, longest).trimEnd()}…` : first;
}

/**
 * The goal in one line (goalLineOf), then all of it in a closed box.
 * @param {{ id: string, name: string, goal: string, goalLine?: string, todo: unknown, files?: string[] }} run
 * @param {{ fold?: string, longest?: number }} [how] the box, and where a first line is cut short
 */
export function goalInShortHtml(run, { fold = FOLD.goal, longest = Infinity } = {}) {
  const line = goalLineOf(run, longest);
  // A goal of one line is all there: no box with the same line in it.
  const whole = line === run.goal.trim() ? '' : foldHtml(run.id, { fold, label: 'The whole goal', size: goalSize(run), text: run.goal });
  return `<div class="tm-short">${escapeHtml(line)}</div>${whole}`;
}

/** "3 paragraphs". @param {string} text */
export const paragraphsOf = text => countOf(text.trim().split(PARAGRAPH_END).length, 'paragraph');

/**
 * A box with a whole text in it: one row while closed, with the text's length; open, the text as Markdown, scrolling in
 * the box.
 * @param {string} run
 * @param {{ fold: string, label: string, size: string, text: string }} box
 */
export function foldHtml(run, { fold, label, size, text }) {
  const isOpen = open.has(keyOf(run, fold));
  const head = `<button class="tm-fold-head" data-tm="${FOLD_ACT}" data-fold="${fold}" aria-expanded="${isOpen}">${iconHtml(isOpen ? ICONS.chevronDown : ICONS.rowChevron)}${label}${isOpen ? '' : `<span class="tm-fold-n">${escapeHtml(size)}</span>`}</button>`;
  return `<div class="tm-fold">${head}${isOpen ? `<div class="tm-fold-body gh-md" tabindex="0">${markdownHtml(text)}</div>` : ''}</div>`;
}
