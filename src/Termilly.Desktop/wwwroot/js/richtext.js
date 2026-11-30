// @ts-check
// The Notepad's Rich view (js/notepadrich.js) as pure steps: the page's text put back together from its blocks (those
// not edited kept as they were written, edited ones as js/htmlmarkdown.js writes them), where a place in a block's
// Markdown is in the text it shows and back, which blocks the view can write back unchanged, and links added or taken
// off by where they are in the text.

import { markdownHtml, markdownBlocks, SAFE_ADDRESS } from './markdown.js';
import { htmlMarkdown } from './htmlmarkdown.js';
import { changeOf } from './markdownedit.js';

/** @typedef {import('./markdown.js').MdChunk} MdChunk */
/** @typedef {import('./htmlinline.js').HtmlNode} HtmlNode */
/** @typedef {import('./markdownlines.js').Edit} Edit */

/**
 * A block of the page as the view has it: one of the page's own, not edited (kept, with its index and what was
 * before it), or Markdown written from what's there now.
 * @typedef {{ source: string, kept: boolean, index?: number, before?: string }} Piece
 */
/** Where a piece went in the text; null for one left out (it held nothing). @typedef {{ from: number, to: number } | null} Span */

const LF = '\n';
const BLANK = `${LF}${LF}`;
/** Marks a place in a block's Markdown while it's drawn, to find it in the text shown: a character no page holds. */
const PLACE = '';
/** A line break in a drawn block: counted as a character of its text, so the places either side of it differ. */
const LINE_BREAK = /<br>/g;

/**
 * The page's text from its pieces: kept ones that were next to each other keep what was between them, others get a
 * blank line; the page's end stays as it was when its last block did.
 * @param {Piece[]} pieces
 * @param {{ count: number, tail: string }} page how many blocks the page had, and what followed the last
 * @returns {{ text: string, spans: Span[] }}
 */
export function joinPieces(pieces, page) {
  let text = '';
  /** @type {Piece | null} */
  let last = null;
  /** @type {Span[]} */
  const spans = [];
  for (const piece of pieces) {
    if (!piece.kept && !piece.source.trim()) {
      spans.push(null);
      continue;
    }
    const follows = piece.kept && (last ? !!last.kept && last.index === (piece.index ?? 0) - 1 : piece.index === 0);
    text += follows ? piece.before ?? '' : last ? BLANK : '';
    spans.push({ from: text.length, to: text.length + piece.source.length });
    text += piece.source;
    last = piece;
  }
  if (last) text += last.kept && last.index === page.count - 1 ? page.tail : page.tail ? LF : '';
  return { text, spans };
}

/** @typedef {(html: string) => string} TextOf the text in some HTML, as the DOM's textContent gives it */

/**
 * A block's Markdown and the places in it that show somewhere in its text: a place inside the Markdown's own marks
 * (between a list's dash and its task box, within a pair of stars, in a link's address) changes what the block reads
 * as, or shows nowhere, so it has none. A line break counts as a character (js/richcaret.js counts it too).
 * @param {string} source @param {TextOf} textOf
 */
function placesIn(source, textOf) {
  const textOfMd = (/** @type {string} */ md) => textOf(markdownHtml(md).replace(LINE_BREAK, LF));
  const plain = textOfMd(source);
  /** @type {Map<number, number>} */
  const known = new Map();
  /** Where a place shows, or -1 for one that doesn't. @param {number} at */
  const shown = at => {
    let found = known.get(at);
    if (found === undefined) {
      const text = textOfMd(source.slice(0, at) + PLACE + source.slice(at));
      const i = text.indexOf(PLACE);
      found = i >= 0 && text.slice(0, i) + text.slice(i + 1) === plain ? i : -1;
      known.set(at, found);
    }
    return found;
  };
  /** The first place from `at` (going by `step`) that shows, up to `limit`, or -1. @param {number} at @param {number} step @param {number} limit */
  const showing = (at, step, limit) => {
    for (let p = at; p >= 0 && p <= limit; p += step) if (shown(p) >= 0) return p;
    return -1;
  };
  return { plain, shown, showing };
}

/**
 * Where a place in a block's Markdown is in the text the block shows (how many characters before it); a place inside
 * its marks counts as the nearest one before it that shows.
 * @param {string} source @param {number} at @param {TextOf} textOf
 */
export function shownAt(source, at, textOf) {
  const places = placesIn(source, textOf);
  const before = places.showing(at, -1, source.length);
  const p = before >= 0 ? before : places.showing(at, 1, source.length);
  return p >= 0 ? places.shown(p) : Math.min(at, places.plain.length);
}

/**
 * Where a place in the text a block shows is in its Markdown. Several places can show at the same one (around a
 * mark's stars, a link's brackets); a start takes the last on its line (inside the marks), an end the first.
 * @param {string} source @param {number} shown @param {TextOf} textOf @param {boolean} isEnd
 */
export function sourceAt(source, shown, textOf, isEnd) {
  const places = placesIn(source, textOf);
  let low = 0;
  let high = source.length;
  // The first place showing at or after `shown`; places that show nowhere are passed over.
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const p = places.showing(mid, 1, high);
    if (p < 0 || places.shown(p) >= shown) high = mid;
    else low = p + 1;
  }
  let at = places.showing(low, 1, source.length);
  if (at < 0) return source.length;
  const step = isEnd ? -1 : 1;
  for (let next = at + step; next >= 0 && next <= source.length; next += step) {
    // Never onto another line: the end of one shows where the next starts.
    if (source[isEnd ? next : next - 1] === LF) break;
    const p = places.shown(next);
    if (p >= 0 && p !== shown) break;
    if (p === shown) at = next;
  }
  return at;
}

/**
 * What the HTML of a block doesn't show and so can't write back: comments, raw HTML tags, links to addresses that
 * aren't on the web (they show as their words alone), a link's title, and a fence's words after its language.
 */
const HIDDEN = [/<!--|-->/, /<\/?(?!https?:)[a-z][^>]*>/i, /\]\(\s*<?(?!https?:\/\/|mailto:)/i,
  /\]\(\s*<?[^\s)>]*>?\s+["'(]/, /^ {0,3}(?:`{3,}|~{3,})[ \t]*[\w+#.-]*[ \t]+\S/m];

/** How many line ends run from a place in the text, going by `step` (-1 for those before it), up to a blank line's two. */
function lineEnds(/** @type {string} */ text, /** @type {number} */ at, /** @type {number} */ step) {
  let n = 0;
  for (let i = step < 0 ? at - 1 : at; n < BLANK.length && text[i] === LF; i += step) n++;
  return n;
}

/**
 * Whether a change stays within the blocks it touches: every other block reads the same after it, where it moved to.
 * Typing a comment's or a fence's opening would otherwise take in all the blocks after it (Markdown can't hold them
 * as text), so such an edit isn't made.
 * @param {string} before @param {string} after the text before and after the change
 */
export function othersUnchanged(before, after) {
  const { from, to, insert } = changeOf(before, after);
  const delta = after.length - before.length;
  const now = new Set(markdownBlocks(after).blocks.map(b => `${b.from}:${b.source}`));
  // A block the change is inside, or only borders when what it puts in has no blank line (typing at its start or
  // end, two blocks joined): that block may change. Blocks put in between must leave the blocks either side as they
  // were, so the start of the block after them doesn't count as touched.
  const touched = (/** @type {{ from: number, to: number }} */ b) => (from < b.to && to > b.from)
    || (from === to && from > b.from && from < b.to)
    || ((b.from === to || b.to === from) && !insert.includes(BLANK));
  return markdownBlocks(before).blocks.every(b => touched(b)
    || now.has(`${b.to <= from ? b.from : b.from + delta}:${b.source}`));
}

/**
 * Whether an edit can be made: it leaves the blocks kept as written as they were (keepsKept) and changes no block it
 * doesn't touch.
 * @param {{ from: number, to: number }[]} kept @param {string} before @param {string} after
 * @param {{ start: number, end: number } | null} selection
 */
export const editKeepsBlocks = (kept, before, after, selection) =>
  keepsKept(kept, before, after, selection) && othersUnchanged(before, after);

/**
 * Whether a change leaves the blocks kept as written as they were: each still there, whole, and still a block of its
 * own (as far from the text either side as before, a blank line at most), and the selection it was made on didn't
 * take any in. A change that doesn't is left undone, or a kept block would be lost, or read as part of another.
 * @param {{ from: number, to: number }[]} kept the kept blocks' places in the text
 * @param {string} before @param {string} after the text before and after the change
 * @param {{ start: number, end: number } | null} selection where it was made
 */
export function keepsKept(kept, before, after, selection) {
  const { from, to } = changeOf(before, after);
  const delta = after.length - before.length;
  /** @type {Set<string> | null} where each block starts in the new text and what it is, read once when needed */
  let blocks = null;
  // Still read as the same block of its own: not taken into a code block or a comment the change opened above it.
  const standsAlone = (/** @type {number} */ at, /** @type {string} */ source) => {
    blocks ??= new Set(markdownBlocks(after).blocks.map(c => `${c.from}:${c.source}`));
    return blocks.has(`${at}:${source}`);
  };
  return kept.every(span => {
    if (selection && selection.start < span.to && selection.end > span.from) return false;
    if ((from < span.to && to > span.from) || (from > span.from && from < span.to)) return false;
    const at = to <= span.from ? span.from + delta : span.from;
    const end = at + span.to - span.from;
    if (after.slice(at, end) !== before.slice(span.from, span.to)) return false;
    const needBefore = span.from === 0 ? BLANK.length : lineEnds(before, span.from, -1);
    const needAfter = span.to === before.length ? BLANK.length : lineEnds(before, span.to, 1);
    return (at === 0 || lineEnds(after, at, -1) >= needBefore) && (end === after.length || lineEnds(after, end, 1) >= needAfter)
      && standsAlone(at, before.slice(span.from, span.to));
  });
}

/**
 * The lines of a selection, each without what starts it as a block (a quote's marks, a list item's marker and task
 * box, a heading's marks), last first: an inline mark put on each stays within its line's words.
 * @param {string} text @param {number} start @param {number} end
 * @returns {{ from: number, to: number }[]}
 */
export function wordsOnLines(text, start, end) {
  const out = [];
  let lineStart = text.lastIndexOf(LF, start - 1) + 1;
  while (lineStart <= end) {
    const lineEnd = text.indexOf(LF, lineStart) < 0 ? text.length : text.indexOf(LF, lineStart);
    const lead = BLOCK_START.exec(text.slice(lineStart, lineEnd))?.[0].length ?? 0;
    const from = Math.max(start, lineStart + lead);
    const to = Math.min(end, lineEnd);
    if (from < to) out.unshift({ from, to });
    lineStart = lineEnd + 1;
  }
  return out;
}

/** What starts a line as a block: quote marks, then a list marker and its task box, or a heading's marks. */
const BLOCK_START = /^\s*(?:>\s?)*\s*(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+)?/;

/**
 * Whether the view can write a block back as it reads: nothing in it that the page doesn't show, and its HTML read
 * back draws the same again. Those it can't are shown but not edited there, so nothing in them is lost.
 * @param {MdChunk} chunk
 * @param {(html: string) => ArrayLike<HtmlNode>} parse
 */
export const writesBack = (chunk, parse) => !HIDDEN.some(test => test.test(chunk.source))
  && markdownHtml(htmlMarkdown(parse(chunk.html))) === chunk.html;

const LINK = /!?\[((?:\\.|[^\]\\])*)\]\(\s*<?[^\s)>]*>?(?:\s+"[^"]*")?\s*\)/g;

/**
 * The link around a stretch of the text, if one holds it all.
 * @param {string} text @param {number} start @param {number} end
 */
export function linkAround(text, start, end) {
  for (const m of text.matchAll(LINK)) {
    const from = m.index ?? 0;
    if (from > start) break;
    if (end <= from + m[0].length) return { from, to: from + m[0].length, words: m[1] };
  }
  return null;
}

/**
 * The link around the selection taken off, its words kept and selected.
 * @param {string} text @param {{ from: number, to: number, words: string }} link
 * @returns {Edit}
 */
export const unlink = (text, link) => ({
  text: text.slice(0, link.from) + link.words + text.slice(link.to),
  selectionStart: link.from, selectionEnd: link.from + link.words.length,
});

/**
 * The selection made a link to `address` (its words the address when nothing's selected), the caret after it.
 * @param {string} text @param {number} start @param {number} end @param {string} address
 * @returns {Edit}
 */
export function addLink(text, start, end, address) {
  const href = address.trim().replace(/[\s()<>]/g, c => encodeURIComponent(c));
  // A link is within a line: a selection over several takes the first line's part.
  const lineEnd = text.indexOf(LF, start);
  if (lineEnd >= 0 && lineEnd < end) end = lineEnd;
  const link = `[${text.slice(start, end) || address.trim()}](${href})`;
  const caret = start + link.length;
  return { text: text.slice(0, start) + link + text.slice(end), selectionStart: caret, selectionEnd: caret };
}

/** Whether an address can be linked to (on the web or mail, as markdown.js opens). @param {string} address */
export const linkable = address => SAFE_ADDRESS.test(address.trim());

/**
 * What goes between pasted blocks and the text beside them so they stand alone: a blank line, or as much of one as
 * the text has there already.
 * @param {string} beside the text next to them, nearest character first
 */
const blockGap = beside => (!beside || beside.startsWith(BLANK) ? '' : beside.startsWith(LF) ? LF : BLANK);

/**
 * Markdown pasted or dropped into the text at a selection: blocks (a heading, a list, more than one paragraph) on
 * lines of their own, words within the line.
 * @param {string} text @param {number} start @param {number} end @param {string} md
 * @param {boolean} [blocks] whether it's blocks, as its HTML said; plain text is when it has a blank line
 * @returns {Edit}
 */
export function insertMarkdown(text, start, end, md, blocks = md.includes(BLANK)) {
  const lead = blocks ? blockGap([...text.slice(Math.max(0, start - BLANK.length), start)].reverse().join('')) : '';
  const trail = blocks ? blockGap(text.slice(end)) : '';
  const insert = lead + md + trail;
  const caret = start + lead.length + md.length;
  return { text: text.slice(0, start) + insert + text.slice(end), selectionStart: caret, selectionEnd: caret };
}
