// @ts-check
// Fenced code blocks in a Notepad page (js/markdownedit.js): finding them as Markdown reads them, inside quotes and
// list items too, and the Code block command that puts a fence around lines or takes one off.

import { LF, lineStart, lineEnd, linesOf, isBlank, runOf, listOf, insertBlock } from './markdownlines.js';

/** @typedef {import('./markdownlines.js').Edit} Edit */
/**
 * A code block: where its opening fence line starts and the line that ends it, a closing fence (fenced) or the end of
 * the quote or list item it's in (-1: open to the page's end, as Markdown reads an unclosed one); and what holds each
 * fence on its line (a quote's >, a list item's mark), kept when the fence comes off.
 * @typedef {{ open: number, close: number, fenced: boolean, openHolder: string, closeHolder: string }} CodeBlock
 */
/** @typedef {{ quote: boolean, indent: number }} Holder a quote, or a list item whose text starts `indent` in */

const FENCE = '```';
const BACKTICK = '`';
const SPACE = ' ';
/** Where a task's box starts in its mark. */
const TASK_BOX = '[';
/** A fence line: three or more backticks or tildes, indented at most three spaces (four is indented code), captured. */
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/;
/** One quote mark at a line's start, as Markdown reads it (indented at most three spaces). */
const QUOTE_PREFIX = /^ {0,3}> ?/;

/**
 * A line's fence: its character (` or ~), how many (0: not a fence) and whether it's a bare one that can close a block.
 * @param {string} line the line's own text, past the quotes and list marks that hold it
 */
function fenceOf(line) {
  const m = FENCE_LINE.exec(line);
  return { mark: m ? m[1][0] : '', length: m ? m[1].length : 0, bare: !!m && line.trim() === m[1] };
}

const spacesOf = (/** @type {string} */ line) => runOf(line, 0, SPACE, 1);

/**
 * How many of the holders a line goes on in (a quote needs its >, a list item its indent or a blank line), and the
 * rest of the line past them.
 * @param {Holder[]} holders
 * @param {string} line
 */
function goesOn(holders, line) {
  let rest = line;
  let n = 0;
  for (const holder of holders) {
    const quote = holder.quote ? QUOTE_PREFIX.exec(rest) : null;
    if (quote) rest = rest.slice(quote[0].length);
    else if (holder.quote || !(isBlank(rest) || spacesOf(rest) >= holder.indent)) break;
    else rest = rest.slice(Math.min(holder.indent, spacesOf(rest)));
    n++;
  }
  return { n, rest };
}

/** @typedef {NonNullable<ReturnType<typeof listOf>>} ListMark */

/**
 * Where a list item's lines go on from: past its bullet or number. A task's [ ] is the start of its text, not of its
 * mark, so the lines under "- [ ] x" are indented two, not six.
 * @param {ListMark} list
 */
const itemIndent = list => list.indent.length + (list.mark.includes(TASK_BOX) ? list.mark.indexOf(TASK_BOX) : list.mark.length);

/**
 * The quotes and list items a line starts, from its start: each one's holder, and the rest of the line past them.
 * @param {string} rest
 */
function opensHolders(rest) {
  /** @type {Holder[]} */
  const opened = [];
  for (;;) {
    const quote = QUOTE_PREFIX.exec(rest);
    const list = quote ? null : listOf(rest);
    if (!quote && !list) return { opened, rest };
    opened.push(quote ? { quote: true, indent: 0 } : { quote: false, indent: itemIndent(/** @type {ListMark} */ (list)) });
    rest = rest.slice(quote ? quote[0].length : /** @type {ListMark} */ (list).length);
  }
}

/**
 * The page's fenced code blocks, read from the top. A fence opens a block that only a bare fence of its character, at
 * least as long, closes, or the end of the quotes and list items holding it; inside, other fences, quotes and list
 * marks are its code.
 * @param {string} text
 * @returns {CodeBlock[]}
 */
export function codeBlocks(text) {
  /** @type {CodeBlock[]} */
  const blocks = [];
  /** @type {Holder[]} */
  let holders = [];
  /** @type {{ at: number, mark: string, length: number, depth: number, holder: string } | null} */
  let opened = null;
  for (let at = 0; at <= text.length; at = lineEnd(text, at) + 1) {
    const line = text.slice(at, lineEnd(text, at));
    if (opened) {
      const kept = goesOn(holders.slice(0, opened.depth), line);
      const fence = fenceOf(kept.rest);
      const ends = kept.n < opened.depth;
      const closes = !ends && fence.bare && fence.mark === opened.mark && fence.length >= opened.length;
      if (ends || closes) {
        blocks.push({ open: opened.at, close: at, fenced: closes, openHolder: opened.holder, closeHolder: line.slice(0, line.length - kept.rest.length) });
        opened = null;
      }
      if (!ends) continue;
    }
    const kept = goesOn(holders, line);
    const started = opensHolders(kept.rest);
    holders = [...holders.slice(0, kept.n), ...started.opened];
    const fence = fenceOf(started.rest);
    if (fence.length) opened = { at, mark: fence.mark, length: fence.length, depth: holders.length, holder: line.slice(0, line.length - started.rest.length) };
  }
  if (opened) blocks.push({ open: opened.at, close: -1, fenced: false, openHolder: opened.holder, closeHolder: '' });
  return blocks;
}

/**
 * Whether the line holding `at` is a code block's: its opening fence or its code (a list or quote mark there is code,
 * or the fence's line text).
 * @param {string} text @param {number} at
 */
export function inCodeBlock(text, at) {
  const line = lineStart(text, at);
  return codeBlocks(text).some(block => block.open <= line && (block.close < 0 || line < block.close));
}

/**
 * The fenced code block Code block takes off here: the one selected with its fences (whole), or the one the selection
 * lies inside, between them. Null elsewhere: Code block then puts one in.
 * @param {string} text @param {number} start @param {number} end
 */
export function fencedAt(text, start, end) {
  const { from, to, lines } = linesOf(text, start, end);
  const last = lineStart(text, to);
  const blocks = codeBlocks(text).filter(block => block.fenced);
  const selected = lines.length >= 2 ? blocks.find(block => block.open === from && block.close === last) : undefined;
  if (selected) return { block: selected, whole: true };
  const around = blocks.find(block => block.open < from && to < block.close);
  return around ? { block: around, whole: false } : null;
}

/**
 * A fence for a block holding these lines: longer than any backtick fence in them, so theirs stay code.
 * @param {string[]} lines
 */
const fenceFor = lines => BACKTICK.repeat(Math.max(FENCE.length,
  ...lines.map(line => fenceOf(line)).filter(fence => fence.mark === BACKTICK).map(fence => fence.length + 1)));

/**
 * A code block's fences taken off: each fence line goes, but what holds it on its line (a list item's mark, a quote's >)
 * stays as a line of its own. The selection is mapped onto the code, kept within it.
 * @param {string} text @param {CodeBlock} block @param {number} start @param {number} end
 * @returns {Edit}
 */
function unfence(text, block, start, end) {
  const codeFrom = lineEnd(text, block.open) + 1;
  const codeTo = block.close - 1;
  const code = text.slice(codeFrom, Math.max(codeFrom, codeTo));
  const keep = (/** @type {string} */ holder) => holder.trimEnd();
  const lead = keep(block.openHolder) ? keep(block.openHolder) + LF : '';
  const tail = keep(block.closeHolder) ? LF + keep(block.closeHolder) : '';
  const out = text.slice(0, block.open) + lead + code + tail + text.slice(lineEnd(text, block.close));
  const at = block.open + lead.length;
  const inCode = (/** @type {number} */ pos) => Math.max(at, Math.min(at + code.length, pos - codeFrom + at));
  return { text: out, selectionStart: inCode(start), selectionEnd: inCode(end) };
}

/**
 * The selected lines fenced as a code block, or the fences taken off a code block they're in (the fences selected, or
 * the caret or selection anywhere in its code).
 * @param {string} text @param {number} start @param {number} end
 * @returns {Edit}
 */
export function toggleCodeBlock(text, start, end) {
  const { from, to, lines } = linesOf(text, start, end);
  const last = lineStart(text, to);
  const fenced = fencedAt(text, start, end);
  if (fenced?.whole) return unfence(text, fenced.block, lineEnd(text, from) + 1, last - 1);
  if (fenced) return unfence(text, fenced.block, start, end);
  const body = lines.join(LF);
  if (lines.length === 1 && isBlank(body)) {
    return insertBlock(text, from, to, FENCE + LF + LF + FENCE, FENCE.length + 1, FENCE.length + 1);
  }
  const fence = fenceFor(lines);
  const open = fence.length + 1;
  return insertBlock(text, from, to, fence + LF + body + LF + fence, open, open + body.length);
}
