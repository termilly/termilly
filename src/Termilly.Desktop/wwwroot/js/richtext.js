// @ts-check
// The Notepad's Rich view (js/notepadrich.js) as pure steps: the page's text put back together from its blocks (those
// not edited kept as they were written, edited ones as js/htmlmarkdown.js writes them), where a place in a block's
// Markdown is in the text it shows and back, which blocks the view can write back unchanged, and links added or taken
// off by where they are in the text.

import { markdownHtml, SAFE_ADDRESS } from './markdown.js';
import { htmlMarkdown } from './htmlmarkdown.js';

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
/** How far either way a place is looked for once the search is close: past a link's address, a mark's stars. */
const NEAR = 400;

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
 * as, or shows nowhere, so it has none.
 * @param {string} source @param {TextOf} textOf
 */
function placesIn(source, textOf) {
  const plain = textOf(markdownHtml(source));
  /** @type {Map<number, number>} */
  const known = new Map();
  /** Where a place shows, or -1 for one that doesn't. @param {number} at */
  const shown = at => {
    let found = known.get(at);
    if (found === undefined) {
      const text = textOf(markdownHtml(source.slice(0, at) + PLACE + source.slice(at)));
      const i = text.indexOf(PLACE);
      found = i >= 0 && text.slice(0, i) + text.slice(i + 1) === plain ? i : -1;
      known.set(at, found);
    }
    return found;
  };
  /** The first place from `at` (going by `step`) that shows, within `limit`, or -1. @param {number} at @param {number} step @param {number} limit */
  const showing = (at, step, limit) => {
    for (let p = at, n = 0; p >= 0 && p <= limit && n < NEAR; p += step, n++) if (shown(p) >= 0) return p;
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
  for (let next = at + step, n = 0; next >= 0 && next <= source.length && n < NEAR; next += step, n++) {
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
 * aren't on the web (they show as their words alone).
 */
const HIDDEN = [/<!--|-->/, /<\/?(?!https?:)[a-z][^>]*>/i, /\]\(\s*<?(?!https?:\/\/|mailto:)/i];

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
  const link = `[${text.slice(start, end).replace(/\n/g, ' ') || address.trim()}](${href})`;
  const caret = start + link.length;
  return { text: text.slice(0, start) + link + text.slice(end), selectionStart: caret, selectionEnd: caret };
}

/** Whether an address can be linked to (on the web or mail, as markdown.js opens). @param {string} address */
export const linkable = address => SAFE_ADDRESS.test(address.trim());

/**
 * Markdown pasted or dropped into the text at a selection: blocks of it on lines of their own, words within the line.
 * @param {string} text @param {number} start @param {number} end @param {string} md
 * @returns {Edit}
 */
export function insertMarkdown(text, start, end, md) {
  const blocks = md.includes(BLANK);
  const lead = blocks && start > 0 && text[start - 1] !== LF ? BLANK : '';
  const trail = blocks && end < text.length && text[end] !== LF ? BLANK : '';
  const insert = lead + md + trail;
  const caret = start + lead.length + md.length;
  return { text: text.slice(0, start) + insert + text.slice(end), selectionStart: caret, selectionEnd: caret };
}
