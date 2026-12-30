// @ts-check
// What a child terminal did, in a line, for its done card in its parent's chat (js/worktreedone.js): the first sentence of
// its agent's last answer, or of a worker's report. The short text is kept with the worktree, so the card still says it
// after a restart; not for a terminal kept out of history.

import { persist } from './store.js';
import { AGENT_STATE } from './constants.js';
import { firstSentences, sentencesOf } from './shorttext.js';

const SENTENCES = 2;
const LONGEST = 280;
/** The most of it a card shows. */
const LONGEST_LINE = 160;
const PARAGRAPH_END = /\n\s*\n/;
/** A line that only names what follows, or the fence of a code block. */
const HEADING = /^\s*(?:#{1,6}\s|```)/;

/** An answer's paragraphs with words of their own. @param {string} answer */
const paragraphsOf = answer => answer.split(PARAGRAPH_END).map(p => p.split('\n').filter(line => !HEADING.test(line)).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean);

/** An answer's first sentences, from its first paragraph with words of its own. @param {string} answer @param {number} [sentences] */
export function inShort(answer, sentences = SENTENCES) {
  const short = firstSentences(paragraphsOf(answer)[0] ?? '', sentences);
  return short.length > LONGEST ? `${short.slice(0, LONGEST).replace(/\s+\S*$/, '')}…` : short;
}

/** A paragraph that starts in bold up to a stop, which hides where its sentence ends: "**Fixed.** It was". */
const BOLD_START = /^(\*\*|__)(\S.*?[.!?])\1(?=\s|$)/gm;

/** @param {string} answer */
const plainStart = answer => answer.replace(BOLD_START, '$2');

/** An answer's first sentence, also when it is all bold. @param {string} answer */
export const inOneSentence = answer => inShort(plainStart(answer), 1);

/** Where a list's item starts, and its mark. */
const ITEM_START = /\n(?=\s*(?:[-*•]|\d+[.)])\s)/g;
const ITEM_MARK = /^(?:[-*•]|\d+[.)])\s+/;
/** A sentence that says nothing without the next: "Done.", "What changed:". */
const LEADS_ON = /:$|^(?:all )?(?:done|fixed|finished|ready|yes|ok)\W*$/i;
/** Where a part of a sentence ends. */
const PART_END = /[,;:]\s|\s[-(]/g;
/** A part shorter than this says too little to stop at. */
const SHORTEST_LINE = 60;

/** A sentence too long for the card, up to where a part of it ends, else a word. @param {string} sentence */
function cutLine(sentence) {
  if (sentence.length <= LONGEST_LINE) return sentence;
  const start = sentence.slice(0, LONGEST_LINE);
  const end = [...start.matchAll(PART_END)].map(m => m.index).filter(at => at >= SHORTEST_LINE).at(-1);
  return `${end ? start.slice(0, end) : start.replace(/\s+\S*$/, '')}…`;
}

/** An answer in one line: its first sentence, with the next one when that only leads on to it. @param {string} answer */
export function inOneLine(answer) {
  const paragraphs = paragraphsOf(plainStart(answer).replace(ITEM_START, '\n\n')).map(p => p.replace(ITEM_MARK, ''));
  const [first = '', next = ''] = paragraphs.flatMap(sentencesOf);
  return cutLine(LEADS_ON.test(first) && next ? `${first} ${next}` : first);
}

/** What its agent said as its last turn ended, while it stands there. @param {Tab} tab */
const lastAnswer = tab => (tab.agent?.state === AGENT_STATE.done ? tab.agent.reply ?? tab.agent.message : null) ?? '';

/** Keeps in short what a terminal's agent said as its turn ended. @param {Tab} tab */
export function keepSaid(tab) {
  const said = inOneLine(lastAnswer(tab));
  if (!tab.worktree || tab.noHistory || !said || said === tab.worktree.said) return;
  tab.worktree.said = said;
  persist();
}

/** What a child terminal did, in short; empty when it said nothing. @param {Tab} tab */
export const childSummary = tab => inOneLine(tab.worker?.report ?? '') || inOneLine(lastAnswer(tab)) || inOneLine(tab.worktree?.said ?? '');
