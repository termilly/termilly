// @ts-check
// What an agent's workers told it, as its chat shows it (js/compactlines.js): the agent gets it typed as a prompt
// (js/workerrules.js words it), and the user sees a balloon that says which worker responded, one line of what it said,
// and all of it on a click. Pure: text in, HTML out.

import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { agentKind, kindNamed } from './agentkinds.js';
import { SAID_START, SAID, answerHow } from './workerrules.js';
import { toggleAttrs, TOGGLE } from './compactsteps.js';

/**
 * What one worker told: how (one of SAID), what its branch's review found ('' for no review), its words, and where
 * those two start in the prompt.
 * @typedef {{ agent: string, job: string, how: string, reviewed: string, words: string, at: number, reviewedAt: number }} Said
 */

/** The prompts in a feed, oldest first: the user's, and what workers told. */
export const PROMPT = '.cv-prompt, .cv-said';

/** A balloon's button while only its one line shows (js/compact.js opens it on a jump to it). */
export const CLOSED = '.cv-said-head[aria-expanded="false"]';

/** Its worker's name, job, terminal and what it did, after SAID_START. */
const WHO = new RegExp(`^(\\S.*?) \\((.*?), terminal (\\S+)\\) (${Object.values(SAID).join('|')})`);
const REVIEW_START = ' (';
const REVIEW_END = ')';
const WORDS_START = ': ';
/** The most of a message its one line holds; the line is cut to its width by the page. */
const LINE_LENGTH = 300;

/**
 * Where the bracket that opens at the text's start closes; -1 when it doesn't.
 * @param {string} text
 */
function closing(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === REVIEW_END && --depth === 0) return i;
  }
  return -1;
}

/**
 * What a review found, in brackets before the words, and how much of the text that takes. Notes with a bracket that never closes
 * can't be told from the words: they stay with them.
 * @param {string} rest what comes after "reports"
 */
function reviewIn(rest) {
  if (!rest.startsWith(REVIEW_START)) return { reviewed: '', length: 0 };
  const end = closing(rest.slice(1)) + 1;
  return end && rest.startsWith(WORDS_START, end + 1) ? { reviewed: rest.slice(REVIEW_START.length, end), length: end + 1 } : { reviewed: '', length: 0 };
}

/**
 * One line of a prompt as what a worker told; null when it isn't that.
 * @param {string} text
 * @param {number} from where it starts in the prompt
 * @returns {Said | null}
 */
function saidIn(text, from) {
  const who = text.startsWith(SAID_START) ? WHO.exec(text.slice(SAID_START.length)) : null;
  if (!who) return null;
  const [whole, agent, job, pane, how] = who;
  if (how === SAID.stopped) return { agent, job, how, reviewed: '', words: '', at: from + text.length, reviewedAt: from + text.length };
  const start = SAID_START.length + whole.length;
  const { reviewed, length } = how === SAID.reports ? reviewIn(text.slice(start)) : { reviewed: '', length: 0 };
  const at = start + length + (text.startsWith(WORDS_START, start + length) ? WORDS_START.length : 0);
  const words = text.slice(at), answer = answerHow(pane);
  return { agent, job, how, reviewed, words: how === SAID.asks && words.endsWith(answer) ? words.slice(0, -answer.length) : words, at: from + at, reviewedAt: from + start + REVIEW_START.length };
}

/**
 * What workers told in a prompt, each on a line of its own (an agent that was busy may get several as one prompt); null
 * for a prompt with anything else in it.
 * @param {string} text
 * @returns {Said[] | null}
 */
export function workersSaid(text) {
  if (!text.startsWith(SAID_START)) return null;
  /** @type {Said[]} */
  const all = [];
  let from = 0;
  for (const line of text.split('\n')) {
    const said = saidIn(line, from);
    if (said) all.push(said);
    else if (line.trim()) return null;
    from += line.length + 1;
  }
  return all;
}

/** What a balloon's title says its worker did. @type {Readonly<Record<string, string>>} */
const DID = Object.freeze({ [SAID.reports]: 'responded', [SAID.asks]: 'asks', [SAID.stopped]: SAID.stopped });

/** Web addresses at a message's start: its one line begins with the words after them. */
const ADDRESSES = /^(?:https?:\/\/\S+\s+)+/;

/** A message's start without its marks, for its one line. @param {string} words */
const lineOf = words => words.replace(ADDRESSES, '').slice(0, LINE_LENGTH).replace(/\*\*|`/g, '');

/**
 * One worker's part of a balloon.
 * @param {Said} said
 * @param {{ key: string, open: boolean, wordsOf: (words: string, at: number) => string }} how
 */
function partHtml(said, { key, open, wordsOf }) {
  const kind = kindNamed(said.agent);
  const about = [said.job, said.reviewed].filter(Boolean).join(' · ');
  const top = `<span class="cv-said-top">${kind ? badgeHtml({ icon: agentKind(kind).icon }) : ''}<span class="cv-said-who">${escapeHtml(said.agent)} ${DID[said.how]}</span>`
    + `<span class="cv-said-job" title="${escapeHtml(about)}">${escapeHtml(about)}</span>${said.words ? ICONS.rowChevron : ''}</span>`;
  if (!said.words) return `<div class="cv-said-head">${top}</div>`;
  const line = open ? '' : `<span class="cv-said-line">${escapeHtml(lineOf(said.words))}</span>`;
  const review = said.reviewed ? `<div class="cv-said-review">${wordsOf(said.reviewed, said.reviewedAt)}</div>` : '';
  return `<button class="cv-said-head"${toggleAttrs(TOGGLE.said, key, open)}>${top}${line}</button>`
    + (open ? `${review}<div class="cv-said-text">${wordsOf(said.words, said.at)}</div>` : '');
}

/**
 * What workers told, as a balloon. It keeps the prompt's whole text for a jump to it (js/compact.js).
 * @param {object} balloon
 * @param {{ key: string, text: string }} balloon.line the prompt
 * @param {Said[]} balloon.said
 * @param {string} balloon.meta its time and arrows
 * @param {boolean} balloon.open whether all of it shows
 * @param {(words: string, at: number) => string} balloon.wordsOf words of the prompt as HTML, by where they start in it
 */
export const saidHtml = ({ line, said, meta, open, wordsOf }) => `<div class="cv-said" data-said="${escapeHtml(line.text)}">`
  + `${said.map(one => partHtml(one, { key: line.key, open, wordsOf })).join('')}${meta}</div>`;
