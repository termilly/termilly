// @ts-check
// The parts of what an agent answered a prompt, for the contents beside a chat in Focus (js/focussides.js): the headings
// in its replies, and where each is in the feed. An answer with fewer than two has none, as one heading says no more
// than the prompt does.

import { fenceAfter } from './codeblocks.js';
import { CODE_BLOCK } from './codehtml.js';
import { PROMPT } from './workersaid.js';

/** @typedef {import('./compactlines.js').CompactLine} CompactLine */
/** A heading: its name, its line as the feed draws it, and how many lines of its reply that read the same come before it. */
/** @typedef {{ name: string, line: string, before: number }} Heading */
/** A heading and which of the answer's replies it's in. @typedef {Heading & { reply: number }} ChatPart */

/** How a heading starts in Markdown, and a line that is all bold, which agents write for one. */
const HEADING_START = /^ {0,3}#{1,6}\s/;
const HASH = '#';
const BOLD_LINE = /^\*\*([^*]+)\*\*:?$/;
/** What a reply draws as looks, not as written (js/compactlines.js): code, then bold. */
const CODE = /`([^`\n]+)`/g;
const BOLD = /\*\*([^*\n]+)\*\*/g;
const MIN_PARTS = 2;
const MAX_PARTS = 12;
const REPLY = '.cv-reply';
/** What stands on lines of its own in a reply, with no line break in the text around it. */
const APART = `table, ${CODE_BLOCK}`;
/** A heading has words: a line of marks alone is none. */
const WORDS = /[\p{L}\p{N}]/u;

/** What's between the marks. @param {string} _marked @param {string} words */
const inside = (_marked, words) => words;
/** A line of a reply as its text reads in the feed. @param {string} line */
const drawnLine = line => line.replace(CODE, inside).replace(BOLD, inside).trim();

/**
 * What a line says as a heading in Markdown, if it is one. It may end in more #, after a space: the one in "C#" is its
 * own. Read from the end by hand: a pattern for it goes over a long run of spaces again and again.
 * @param {string} line
 */
function headingText(line) {
  const start = HEADING_START.exec(line);
  if (!start) return null;
  const text = line.slice(start[0].length).trim();
  let end = text.length;
  while (text[end - 1] === HASH) end--;
  const closed = end === 0 || /\s/.test(text[end - 1]);
  return closed ? text.slice(0, end).trimEnd() : text;
}

/** The headings in a reply. @param {string} text @returns {Heading[]} */
export function headingsIn(text) {
  /** @type {Heading[]} */
  const found = [];
  /** @type {Map<string, number>} */
  const seen = new Map();
  let fence = '';
  for (const written of text.split('\n')) {
    const inCode = !!fence;
    fence = fenceAfter(written, fence);
    // A code block's lines aren't among the reply's words: it may be collapsed.
    if (inCode || fence) continue;
    const line = drawnLine(written), before = seen.get(line) ?? 0;
    seen.set(line, before + 1);
    const heading = headingText(written) ?? BOLD_LINE.exec(written.trim())?.[1];
    const name = heading && drawnLine(heading);
    if (name && WORDS.test(name)) found.push({ name, line, before });
  }
  return found;
}

/** Each reply's headings: a chat is drawn several times a second, and a reply that stays is the same object. @type {WeakMap<CompactLine, Heading[]>} */
const known = new WeakMap();

/** @param {CompactLine} reply */
function headingsOf(reply) {
  const had = known.get(reply) ?? headingsIn(reply.text);
  known.set(reply, had);
  return had;
}

/**
 * The parts of an answer: its replies' headings, in order.
 * @param {CompactLine[]} replies those the feed shows
 * @returns {ChatPart[]}
 */
export function partsOf(replies) {
  const parts = replies.flatMap((line, reply) => headingsOf(line).map(heading => ({ ...heading, reply })));
  return parts.length < MIN_PARTS ? [] : parts.slice(0, MAX_PARTS);
}

/**
 * Where a heading's line starts in a reply's drawn text, or -1.
 * @param {string} text
 * @param {Heading} heading
 */
export function headingAt(text, { line, before }) {
  let at = 0, seen = 0;
  for (const drawn of text.split('\n')) {
    if (drawn.trim() === line && seen++ === before) return at + drawn.indexOf(line);
    at += drawn.length + 1;
  }
  return -1;
}

/** The replies the feed shows after a prompt, up to the next one. @param {HTMLElement} prompt */
function repliesAfter(prompt) {
  const replies = [];
  for (let el = prompt.nextElementSibling; el && !el.matches(PROMPT); el = el.nextElementSibling) {
    replies.push(...(el.matches(REPLY) ? [el] : el.querySelectorAll(REPLY)));
  }
  return replies;
}

/**
 * Where a part starts in the feed; its reply's start when the reply is drawn otherwise, and null when that isn't there.
 * @param {HTMLElement} prompt
 * @param {ChatPart} part
 * @returns {Range | null}
 */
export function placeOfPart(prompt, part) {
  const reply = repliesAfter(prompt)[part.reply];
  if (!reply) return null;
  const doc = prompt.ownerDocument, texts = doc.createTreeWalker(reply, NodeFilter.SHOW_TEXT);
  /** Each text's node, and where it starts in them all. @type {{ node: Node, from: number }[]} */
  const nodes = [];
  let text = '';
  /** @type {Element | null | undefined} */
  let apart = null;
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const now = node.parentElement?.closest(APART);
    if (now !== apart) text += '\n';
    apart = now;
    if (now?.matches(CODE_BLOCK)) continue;
    nodes.push({ node, from: text.length });
    text += node.nodeValue ?? '';
  }
  const at = headingAt(text, part), found = nodes.findLast(({ from }) => from <= at);
  const range = doc.createRange();
  range.selectNodeContents(reply);
  if (found) {
    // Its first letter alone: the rest of the reply has its time, which stands at the top in some styles.
    range.setStart(found.node, at - found.from);
    range.setEnd(found.node, at - found.from + 1);
  }
  return range;
}
