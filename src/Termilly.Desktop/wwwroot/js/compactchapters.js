// @ts-check
// The Chat view's chapters style (js/compactlines.js): the steps that followed each of the agent's words fold into a row
// of marks beside them, and only the newest are open. Pure: drawn lines in, HTML out.

import { COMPACT_KIND } from './constants.js';
import { toggleAttrs, isOpen, TOGGLE } from './compactsteps.js';

/** @typedef {import('./compactsteps.js').CompactLine} CompactLine */
/** @typedef {import('./compactsteps.js').How} How */
/**
 * A line as drawn, with its step's state (its mark's class).
 * @typedef {{ line: CompactLine, html: string, state: string }} Drawn
 */
/** @typedef {{ words: Drawn | null, steps: Drawn[] }} Chapter */

/** A chapter with more steps than this shows the newest ones' marks; its count says them all. */
const MAX_MARKS = 12;

/** Whether a chapter has steps to fold; thinking alone stays as it is. @param {Chapter} chapter */
const hasTools = chapter => chapter.steps.some(s => s.line.kind === COMPACT_KIND.tool);

/** @param {Drawn} drawn */
const isStep = ({ line }) => line.kind === COMPACT_KIND.tool || line.kind === COMPACT_KIND.thinking;

/**
 * A turn's lines as chapters: the agent's words with the steps after them. Steps before any words are a chapter of their
 * own; a prompt and a footer have none.
 * @param {Drawn[]} turn
 * @returns {Chapter[]}
 */
function chaptersOf(turn) {
  /** @type {Chapter[]} */
  const chapters = [];
  for (const drawn of turn) {
    const last = chapters[chapters.length - 1];
    if (!isStep(drawn)) chapters.push({ words: drawn, steps: [] });
    else if (last && (!last.words || last.words.line.kind === COMPACT_KIND.reply)) last.steps.push(drawn);
    else chapters.push({ words: null, steps: [drawn] });
  }
  return chapters;
}

/**
 * @param {Chapter} chapter
 * @param {How} how
 * @param {boolean} newest whether it's the newest one: open until closed
 */
function chapterHtml({ words, steps }, how, newest) {
  const key = (words ?? steps[0]).line.key;
  const open = isOpen(how, TOGGLE.chapter, key, newest);
  const tools = steps.filter(s => s.line.kind === COMPACT_KIND.tool);
  const marks = tools.slice(-MAX_MARKS).map(s => `<i class="cv-mark ${s.state}"></i>`).join('');
  const count = `${tools.length} step${tools.length === 1 ? '' : 's'}`;
  return `<div class="cv-chapter"><div class="cv-chapter-head"${toggleAttrs(TOGGLE.chapter, key, open)}>${words?.html ?? ''}<button class="cv-marks">${marks}<span>${count}</span></button></div>`
    + `<div class="cv-chapter-steps"${open ? '' : ' hidden'}>${steps.map(s => s.html).join('')}</div></div>`;
}

/** A chapter's key as a part of the feed, by its first line's. @param {string} line */
export const chapterKey = line => `${TOGGLE.chapter}:${line}`;

/**
 * A turn as chapters, each apart with its key.
 * @param {Drawn[]} turn
 * @param {How} how
 * @param {boolean} newest whether it's the newest turn
 * @returns {import('./feedparts.js').Part[]}
 */
export function chapterParts(turn, how, newest) {
  const chapters = chaptersOf(turn);
  const last = newest ? chapters.findLast(hasTools) : null;
  return chapters.map(c => ({
    key: chapterKey((c.words ?? c.steps[0]).line.key),
    html: hasTools(c) ? chapterHtml(c, how, c === last) : [c.words, ...c.steps].map(d => d?.html ?? '').join(''),
  }));
}
