// @ts-check
// The parts of what an agent answered a prompt, for the contents beside a chat in Focus (js/focussides.js): the headings
// in its replies. An answer with fewer than two has none, as one heading says no more than the prompt does.

/** @typedef {import('./compactlines.js').CompactLine} CompactLine */

/** A heading as Markdown has it, and a line that is all bold, which agents write for one. */
const HEADING = /^ {0,3}#{1,6}\s+(.+?)[\s#]*$/;
const BOLD_LINE = /^\*\*([^*]+)\*\*:?$/;
/** Where code starts or ends: a # in it is no heading. */
const FENCE = /^\s*(?:```|~~~)/;
/** Markdown's marks in a heading, which the reply draws as looks. */
const MARKS = /[`*]+/;
const MIN_PARTS = 2;
const MAX_PARTS = 12;
const PROMPT = '.cv-prompt';

/** The headings in a reply, as written. @param {string} text */
function headingsIn(text) {
  /** @type {string[]} */
  const found = [];
  let code = false;
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) code = !code;
    const heading = code ? null : (HEADING.exec(line) ?? BOLD_LINE.exec(line.trim()))?.[1];
    if (heading) found.push(heading);
  }
  return found;
}

/** Each reply's headings: a chat is drawn several times a second, and a reply that stays is the same object. @type {WeakMap<CompactLine, string[]>} */
const known = new WeakMap();

/** @param {CompactLine} reply */
function headingsOf(reply) {
  const had = known.get(reply) ?? headingsIn(reply.text);
  known.set(reply, had);
  return had;
}

/**
 * The parts of an answer: its replies' headings, in order, each once.
 * @param {CompactLine[]} replies
 * @returns {string[]}
 */
export function partsOf(replies) {
  const parts = [...new Set(replies.flatMap(headingsOf))];
  return parts.length < MIN_PARTS ? [] : parts.slice(0, MAX_PARTS);
}

/** A part as its name reads, without Markdown's marks. @param {string} part */
export const partName = part => part.split(MARKS).join('').trim();

/**
 * Where a part starts in the feed, among what follows its prompt; null when it isn't there.
 * @param {HTMLElement} prompt
 * @param {string} part
 * @returns {Range | null}
 */
export function placeOfPart(prompt, part) {
  // The marks split a heading's words over several elements: its first words find it.
  const words = part.split(MARKS).find(piece => piece.trim())?.trim() ?? '';
  const doc = prompt.ownerDocument;
  for (let el = prompt.nextElementSibling; el && !el.matches(PROMPT); el = el.nextElementSibling) {
    const texts = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const at = headingAt(node.nodeValue ?? '', words, !!node.parentElement?.closest('b'));
      if (at < 0) continue;
      const range = doc.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + words.length);
      return range;
    }
  }
  return null;
}

/**
 * Where a text has a heading's words as a heading: after its #s, or in bold. The same words may come up before it.
 * @param {string} text
 * @param {string} words
 * @param {boolean} bold
 */
function headingAt(text, words, bold) {
  if (bold) return text.startsWith(words) ? 0 : -1;
  for (let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at + 1)) {
    if (/^ {0,3}#{1,6}\s+$/.test(text.slice(text.lastIndexOf('\n', at) + 1, at))) return at;
  }
  return -1;
}
