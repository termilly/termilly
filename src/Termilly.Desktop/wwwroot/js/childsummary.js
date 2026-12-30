// @ts-check
// What a child terminal did, in short, for its done card in its parent's chat (js/worktreedone.js): the start of its
// agent's last answer, or of a worker's report. The short text is kept with the worktree, so the card still says it
// after a restart; not for a terminal kept out of history.

import { persist } from './store.js';
import { AGENT_STATE } from './constants.js';
import { firstSentences } from './shorttext.js';

const SENTENCES = 2;
/** The most of it a card shows. */
const LONGEST = 280;
const PARAGRAPH_END = /\n\s*\n/;
/** A line that only names what follows, or the fence of a code block. */
const HEADING = /^\s*(?:#{1,6}\s|```)/;

/** An answer's first sentences, from its first paragraph with words of its own. @param {string} answer @param {number} [sentences] */
export function inShort(answer, sentences = SENTENCES) {
  const paragraphs = answer.split(PARAGRAPH_END).map(p => p.split('\n').filter(line => !HEADING.test(line)).join(' ').replace(/\s+/g, ' ').trim());
  const short = firstSentences(paragraphs.find(Boolean) ?? '', sentences);
  return short.length > LONGEST ? `${short.slice(0, LONGEST).replace(/\s+\S*$/, '')}…` : short;
}

/** A paragraph that starts in bold up to a stop, which hides where its sentence ends: "**Fixed.** It was". */
const BOLD_START = /^(\*\*|__)(\S.*?[.!?])\1(?=\s|$)/gm;

/** An answer's first sentence, also when it is all bold. @param {string} answer */
export const inOneSentence = answer => inShort(answer.replace(BOLD_START, '$2'), 1);

/** What its agent said as its last turn ended, while it stands there. @param {Tab} tab */
const lastAnswer = tab => (tab.agent?.state === AGENT_STATE.done ? tab.agent.reply ?? tab.agent.message : null) ?? '';

/** Keeps in short what a terminal's agent said as its turn ended. @param {Tab} tab */
export function keepSaid(tab) {
  const said = inShort(lastAnswer(tab));
  if (!tab.worktree || tab.noHistory || !said || said === tab.worktree.said) return;
  tab.worktree.said = said;
  persist();
}

/** What a child terminal did, in short; empty when it said nothing. @param {Tab} tab */
export const childSummary = tab => inShort(tab.worker?.report ?? '') || inShort(lastAnswer(tab)) || (tab.worktree?.said ?? '');
