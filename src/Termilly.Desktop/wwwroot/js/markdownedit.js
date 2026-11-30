// @ts-check
// The Notepad's Markdown formatting (its format row and keys, js/notepadformat.js), as pure edits: a page's text and
// selection in, the text and selection after the command out. Each command toggles: run on what it already formats,
// it takes the formatting off.

/** @typedef {import('./markdownlines.js').Edit} Edit */
/** @typedef {{ from: number, to: number, insert: string }} Change */

import { LF, lineStart, lineEnd, linesOf, isBlank, runOf, partsOf, marksOnLine } from './markdownlines.js';
import { toggleCode } from './markdowncode.js';

/** The format row's commands (each a button, a More item or a key). */
export const MD_COMMAND = Object.freeze({
  bold: 'bold', italic: 'italic', strike: 'strike', code: 'code', link: 'link',
  bullets: 'bullets', numbered: 'numbered', tasks: 'tasks', quote: 'quote',
  codeBlock: 'codeBlock', table: 'table', rule: 'rule',
});
/** @typedef {typeof MD_COMMAND[keyof typeof MD_COMMAND]} MdCommand */

/** The heading picker's levels: Paragraph (0) to Heading 4. */
export const HEADING_LEVELS = Object.freeze([0, 1, 2, 3, 4]);

const SPACE = ' ';
const HEADING_MARK = '#';
/** The marks that wrap text in a line, by command. */
const INLINE_MARK = Object.freeze({ bold: '**', italic: '*', strike: '~~' });
/** The emphasis mark: one is italic, two bold, three both. */
const STAR = '*';
const QUOTE_MARK = '>';
const BULLET = '- ';
const TASK = '- [ ] ';
const FENCE = '```';
const BACKTICK = '`';
const RULE = '---';
/** What a new link's address starts as, selected so typing replaces it. */
const LINK_ADDRESS = 'url';
const LINK_OPEN = '[';
const LINK_MIDDLE = '](';
const LINK_CLOSE = ')';
/** A new table's header cells; the first is selected. */
const TABLE_HEADERS = Object.freeze(['Column 1', 'Column 2']);
/** What a table's header rule is made of. */
const TABLE_DASH = '-';

/**
 * A line's indent and list mark: a task (- [ ] or - [x]), a bullet (- * +) or a number (1. or 1)), each followed
 * by one to four spaces, as Markdown allows.
 */
const LIST_LINE = /^(?<indent>\s*)(?:(?<task>[-*+] {1,4}\[[ xX]\] {1,4})|(?<bullet>[-*+] {1,4})|\d+[.)] {1,4})/;
const QUOTE_LINE = /^(\s*)> ?/;
/** One quote mark at a line's start, as Markdown reads it (indented at most three spaces). */
const QUOTE_PREFIX = /^ {0,3}> ?/;
const HEADING_LINE = /^(#{1,6}) +/;
const ADDRESS = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i;
const WHOLE_LINK = /^\[([^\]]*)\]\([^)]*\)$/;
/** A fence line: three or more backticks or tildes, indented at most three spaces (four is indented code), captured. */
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/;
const LIST_KIND = Object.freeze({ tasks: 'tasks', bullets: 'bullets', numbered: 'numbered' });

/**
 * The text with the lines from..to replaced, the selection over the new lines (or a caret moved with its line when it
 * was one).
 * @param {string} text @param {number} start @param {number} end
 * @param {(lines: string[]) => string[]} change
 * @returns {Edit}
 */
function changeLines(text, start, end, change) {
  const { from, to, lines } = linesOf(text, start, end);
  const changed = change(lines).join(LF);
  const out = text.slice(0, from) + changed + text.slice(to);
  if (start === end && lines.length === 1) {
    const caret = Math.max(from, Math.min(from + changed.length, start + changed.length - lines[0].length));
    return { text: out, selectionStart: caret, selectionEnd: caret };
  }
  return { text: out, selectionStart: from, selectionEnd: from + changed.length };
}

// ---- Marks within a line: bold, italic, strikethrough (inline code: js/markdowncode.js) ----

/**
 * Whether runs of `mark`'s character this long on both sides make the mark: stars count by their number (one or three
 * is italic, two or more bold), the others by being there.
 * @param {string} mark @param {number} run
 */
function marked(mark, run) {
  if (mark[0] !== STAR) return run >= mark.length;
  return mark.length === 1 ? run % 2 === 1 : run >= mark.length;
}

/**
 * Whether the runs starting at `open` and `close` are one span's: the line's runs that make the mark pair up in turn,
 * first with second, third with fourth, so `**a** and **b**` is two spans, not one.
 * @param {string} text @param {number} open @param {number} close @param {string} mark
 */
function paired(text, open, close, mark) {
  // A list's own mark (the * of "* item") is no emphasis.
  const from = lineStart(text, open);
  const body = from + (listOf(text.slice(from, lineEnd(text, open)))?.length ?? 0);
  const runs = marksOnLine(text, open, mark[0]).filter(run => run.start >= body && marked(mark, run.length));
  const at = runs.findIndex(run => run.start === open);
  return at >= 0 && at % 2 === 0 && runs[at + 1]?.start === close;
}

/**
 * The run of a mark's character around a point (some before it, some after): how many before, and how long.
 * @param {string} text @param {number} at @param {string} ch
 */
function runAround(text, at, ch) {
  const before = runOf(text, at, ch, -1);
  return { before, length: before + runOf(text, at, ch, 1) };
}

/**
 * A part's marks, when it has them: one span's runs around its two ends, outside it, inside it or across them. Null
 * when the part doesn't have the mark.
 * @param {string} text @param {{ start: number, end: number }} p @param {string} mark
 */
function marksOf(text, p, mark) {
  const left = runAround(text, p.start, mark[0]);
  const right = runAround(text, p.end, mark[0]);
  const open = p.start - left.before;
  const close = p.end - right.before;
  // The caret between an empty pair of marks (**|**): one run, the marks either side of the caret.
  const n = mark.length;
  if (p.start === p.end && left.before === n && left.length === 2 * n) {
    return { left: { before: n, length: n }, right: { before: 0, length: n } };
  }
  if (open + left.length > close || !marked(mark, Math.min(left.length, right.length))) return null;
  return paired(text, open, close, mark) ? { left, right } : null;
}

/**
 * The parts a selection formats: each line's, spaces at their edges left out; the caret itself when nothing's selected.
 * @param {string} text @param {number} start @param {number} end
 */
const inlineParts = (text, start, end) => (start === end ? [{ start, end }] : partsOf(text, start, end));

/**
 * Bold, italic or strikethrough on or off. Each line's part is done on its own: on for the lines without it unless every
 * one has it already (outside its part, inside it or across its ends), then off for all. On one line the selection
 * stays on the text, inside the marks; over several it covers the marks too.
 * @param {string} text @param {number} start @param {number} end @param {string} mark
 * @returns {Edit}
 */
function toggleInline(text, start, end, mark) {
  const n = mark.length;
  const parts = inlineParts(text, start, end);
  const marks = parts.map(p => marksOf(text, p, mark));
  const allOn = marks.every(Boolean);
  const inside = parts.length === 1 && !allOn ? n : 0;
  let out = text;
  let shift = 0;
  /** @type {number[]} where each part starts and ends after the change */
  const ends = [];
  parts.forEach((p, i) => {
    let s = p.start + shift;
    let e = p.end + shift;
    const has = marks[i];
    if (allOn && has) {
      // Off: a mark's worth taken from the start of each run, the part moved in with its text.
      const cutLeft = s - has.left.before;
      out = out.slice(0, cutLeft) + out.slice(cutLeft + n);
      const cutRight = e - n - has.right.before;
      out = out.slice(0, cutRight) + out.slice(cutRight + n);
      s -= Math.min(n, has.left.before);
      e -= n + Math.min(n, has.right.before);
      shift -= 2 * n;
    } else if (!has) {
      // On, for the lines without it; those with it stay as they are.
      out = out.slice(0, s) + mark + out.slice(s, e) + mark + out.slice(e);
      e += 2 * n;
      shift += 2 * n;
    }
    ends.push(s, e);
  });
  return { text: out, selectionStart: (ends[0] ?? start) + inside, selectionEnd: (ends.at(-1) ?? end) - inside };
}

// ---- Links ----

/**
 * A link: the selection becomes its text with the address selected to type, an address selected becomes its address
 * with the caret in its text, and a whole link selected goes back to its text.
 * @param {string} text @param {number} start @param {number} end
 * @returns {Edit}
 */
function toggleLink(text, start, end) {
  const picked = text.slice(start, end);
  const whole = WHOLE_LINK.exec(picked);
  if (whole) {
    const out = text.slice(0, start) + whole[1] + text.slice(end);
    return { text: out, selectionStart: start, selectionEnd: start + whole[1].length };
  }
  if (ADDRESS.test(picked)) {
    const out = text.slice(0, start) + LINK_OPEN + LINK_MIDDLE + picked + LINK_CLOSE + text.slice(end);
    const caret = start + LINK_OPEN.length;
    return { text: out, selectionStart: caret, selectionEnd: caret };
  }
  const out = text.slice(0, start) + LINK_OPEN + picked + LINK_MIDDLE + LINK_ADDRESS + LINK_CLOSE + text.slice(end);
  const address = start + LINK_OPEN.length + picked.length + LINK_MIDDLE.length;
  return { text: out, selectionStart: address, selectionEnd: address + LINK_ADDRESS.length };
}

// ---- Line starts: headings, lists, quotes ----

/** A line's list kind and the length of its indent and mark, or null. @param {string} line */
function listOf(line) {
  const m = LIST_LINE.exec(line);
  if (!m) return null;
  const { indent = '', task, bullet } = m.groups ?? {};
  const kind = task ? LIST_KIND.tasks : bullet ? LIST_KIND.bullets : LIST_KIND.numbered;
  return { kind, indent, mark: m[0].slice(indent.length), length: m[0].length };
}

/**
 * The heading level of the line holding `at`: 0 for a paragraph.
 * @param {string} text @param {number} at
 */
export function headingLevelAt(text, at) {
  return levelOf(text.slice(lineStart(text, at), lineEnd(text, at)));
}

/** A line's heading level: 0 for a paragraph. @param {string} line */
function levelOf(line) {
  const m = HEADING_LINE.exec(line);
  return m ? m[1].length : 0;
}

/** What the heading picker shows for a selection whose lines have different levels. */
export const MIXED_HEADINGS = -1;

/**
 * The heading level of the selected lines (blank lines among several left out), or MIXED_HEADINGS when they differ.
 * @param {string} text @param {number} start @param {number} end
 */
export function headingLevelOf(text, start, end) {
  const { lines } = linesOf(text, start, end);
  const levels = new Set(lines.filter(line => lines.length === 1 || !isBlank(line)).map(levelOf));
  return levels.size > 1 ? MIXED_HEADINGS : [...levels][0] ?? 0;
}

/**
 * The selected lines made headings of a level (0: back to paragraphs).
 * @param {string} text @param {number} start @param {number} end @param {number} level
 * @returns {Edit}
 */
export function setHeading(text, start, end, level) {
  const mark = level > 0 ? HEADING_MARK.repeat(level) + SPACE : '';
  return changeLines(text, start, end, lines => lines.map(line =>
    (isBlank(line) && lines.length > 1 ? line : mark + line.replace(HEADING_LINE, ''))));
}

/**
 * A list's mark for its nth line (0 the first).
 * @param {string} kind @param {number} n
 */
const listMark = (kind, n) => (kind === LIST_KIND.tasks ? TASK : kind === LIST_KIND.bullets ? BULLET : `${n + 1}. `);

/**
 * The selected lines made a list of a kind (a list of another kind changes kind), or plain lines when all are that kind
 * already. Blank lines among several stay blank.
 * @param {string} text @param {number} start @param {number} end @param {string} kind
 * @returns {Edit}
 */
function toggleList(text, start, end, kind) {
  return changeLines(text, start, end, lines => {
    const used = lines.filter(line => lines.length === 1 || !isBlank(line));
    const off = used.every(line => listOf(line)?.kind === kind);
    let n = 0;
    return lines.map(line => {
      if (!used.includes(line)) return line;
      const list = listOf(line);
      const indent = list?.indent ?? /^\s*/.exec(line)?.[0] ?? '';
      const body = line.slice(list ? list.length : indent.length);
      if (off) return indent + body;
      // Items of that kind already keep their mark (a ticked task stays ticked); numbers are counted again.
      if (list?.kind === kind && kind !== LIST_KIND.numbered) return line;
      return indent + listMark(kind, n++) + body;
    });
  });
}

/**
 * The selected lines quoted, or unquoted when all are quoted already.
 * @param {string} text @param {number} start @param {number} end
 * @returns {Edit}
 */
function toggleQuote(text, start, end) {
  return changeLines(text, start, end, lines => {
    const off = lines.every(line => QUOTE_LINE.test(line) || (lines.length > 1 && isBlank(line)));
    // Turning on leaves quoted lines at the depth they have.
    return lines.map(line => (off ? line.replace(QUOTE_LINE, (_, indent) => indent)
      : QUOTE_LINE.test(line) ? line
        : isBlank(line) && lines.length > 1 ? QUOTE_MARK : `${QUOTE_MARK}${SPACE}${line}`));
  });
}

// ---- Blocks: code blocks, tables, rules ----

/**
 * A block put in place of the selection on lines of its own, a blank line from the text around it.
 * @param {string} text @param {number} start @param {number} end @param {string} block
 * @param {number} pickFrom where in the block to select from @param {number} pickTo
 * @returns {Edit}
 */
function insertBlock(text, start, end, block, pickFrom, pickTo) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before === '' || before.endsWith(LF + LF) ? '' : before.endsWith(LF) ? LF : LF + LF;
  const tail = after === '' ? LF : after.startsWith(LF + LF) ? '' : after.startsWith(LF) ? LF : LF + LF;
  const at = start + lead.length;
  return { text: before + lead + block + tail + after, selectionStart: at + pickFrom, selectionEnd: at + pickTo };
}

/**
 * A line's fence: its character (` or ~), how many (0: not a fence) and whether it's a bare one that can close a block.
 * @param {string} line the line's own text, past any quote and list marks around it
 */
function fenceOf(line) {
  const m = FENCE_LINE.exec(line);
  return { mark: m ? m[1][0] : '', length: m ? m[1].length : 0, bare: !!m && line.trim() === m[1] };
}

const spacesOf = (/** @type {string} */ line) => runOf(line, 0, SPACE, 1);

/**
 * A line inside its quotes: how many deep, and the rest. In a code block no deeper than `most`: a > past the block's
 * own quotes is its code.
 * @param {string} line
 * @param {number} [most]
 */
function unquoted(line, most = Infinity) {
  let depth = 0;
  for (let m = QUOTE_PREFIX.exec(line); m && depth < most; m = QUOTE_PREFIX.exec(line)) {
    line = line.slice(m[0].length);
    depth++;
  }
  return { depth, rest: line };
}

/**
 * Whether a line ends an open code block by ending what holds it: fewer quotes than the block's, or a line (not blank)
 * indented less than the list item's text the block sits in.
 * @param {{ depth: number, base: number }} block @param {{ depth: number, rest: string }} line
 */
const leaves = (block, { depth, rest }) => depth < block.depth || (!isBlank(rest) && spacesOf(rest) < block.base);

/**
 * Whether the lines starting at `open` and `close` are one code block's fences: read from the top, a fence opens a block
 * that only a bare fence of its character, at least as long, closes; other fences inside are its text. So two blocks
 * with text between them aren't one, nor are backtick lines inside a ~~~ block.
 * @param {string} text @param {number} open @param {number} close
 */
function oneBlock(text, open, close) {
  return codeBlocks(text).some(block => block.fenced && block.open === open && block.close === close);
}

/**
 * The page's fenced code blocks, read from the top: where each opening fence line starts and the line that ends it, a
 * closing fence (fenced) or the end of the quote or list item it's in (-1: open to the end of the page, as Markdown
 * reads an unclosed one). A fence counts inside quotes and list items too, on the item's own line or under it.
 * @param {string} text
 * @returns {{ open: number, close: number, fenced: boolean }[]}
 */
function codeBlocks(text) {
  const blocks = [];
  /** @type {{ at: number, mark: string, length: number, base: number, depth: number } | null} */
  let opened = null;
  let base = 0;
  for (let at = 0; at <= text.length; at = lineEnd(text, at) + 1) {
    const line = unquoted(text.slice(at, lineEnd(text, at)), opened ? opened.depth : Infinity);
    if (opened && leaves(opened, line)) {
      blocks.push({ open: opened.at, close: at, fenced: false });
      opened = null;
    }
    if (opened) {
      const fence = fenceOf(line.rest.slice(Math.min(opened.base, spacesOf(line.rest))));
      if (fence.bare && fence.mark === opened.mark && fence.length >= opened.length) {
        blocks.push({ open: opened.at, close: at, fenced: true });
        opened = null;
      }
      continue;
    }
    const list = listOf(line.rest);
    if (list) base = list.length;
    else if (!isBlank(line.rest) && spacesOf(line.rest) < base) base = 0;
    const fence = fenceOf(line.rest.slice(list ? list.length : Math.min(base, spacesOf(line.rest))));
    if (fence.length) opened = { at, mark: fence.mark, length: fence.length, base, depth: line.depth };
  }
  if (opened) blocks.push({ open: opened.at, close: -1, fenced: false });
  return blocks;
}

/** Whether the line holding `at` is inside a fenced code block (its text, not a fence). @param {string} text @param {number} at */
function inCodeBlock(text, at) {
  const line = lineStart(text, at);
  return codeBlocks(text).some(block => block.open < line && (block.close < 0 || line < block.close));
}

/**
 * A fence for a block holding these lines: longer than any backtick fence in them, so theirs stay code.
 * @param {string[]} lines
 */
const fenceFor = lines => BACKTICK.repeat(Math.max(FENCE.length,
  ...lines.map(line => fenceOf(line)).filter(fence => fence.mark === BACKTICK).map(fence => fence.length + 1)));

/**
 * The selected lines fenced as a code block, or the fences taken off a code block they're in (the fences selected, or
 * on the lines just around).
 * @param {string} text @param {number} start @param {number} end
 * @returns {Edit}
 */
function toggleCodeBlock(text, start, end) {
  const { from, to, lines } = linesOf(text, start, end);
  if (lines.length >= 2 && oneBlock(text, from, lineStart(text, to))) {
    const inner = lines.slice(1, -1).join(LF);
    return { text: text.slice(0, from) + inner + text.slice(to), selectionStart: from, selectionEnd: from + inner.length };
  }
  const above = from > 0 ? lineStart(text, from - 1) : -1;
  const below = to < text.length ? to + 1 : -1;
  if (above >= 0 && below >= 0 && oneBlock(text, above, below)) {
    const out = text.slice(0, above) + text.slice(from, to) + text.slice(lineEnd(text, below));
    // Kept within the body: a selection that took its last line feed ends where the body does.
    const inBody = (/** @type {number} */ at) => Math.min(above + to - from, at - (from - above));
    return { text: out, selectionStart: inBody(start), selectionEnd: inBody(end) };
  }
  const body = lines.join(LF);
  if (lines.length === 1 && isBlank(body)) {
    return insertBlock(text, from, to, FENCE + LF + LF + FENCE, FENCE.length + 1, FENCE.length + 1);
  }
  const fence = fenceFor(lines);
  const open = fence.length + 1;
  return insertBlock(text, from, to, fence + LF + body + LF + fence, open, open + body.length);
}

/** A two-column table where the caret is, its first header selected. @param {string} text @param {number} start @param {number} end */
function insertTable(text, start, end) {
  const row = (/** @type {readonly string[]} */ cells) => `| ${cells.join(' | ')} |`;
  const width = TABLE_HEADERS[0].length;
  const table = [row(TABLE_HEADERS), row(TABLE_HEADERS.map(() => TABLE_DASH.repeat(width))),
    row(TABLE_HEADERS.map(() => SPACE.repeat(width)))].join(LF);
  return insertBlock(text, start, end, table, 2, 2 + width);
}

/** A horizontal rule where the caret is, the caret on the line after it. @param {string} text @param {number} start @param {number} end */
function insertRule(text, start, end) {
  const edit = insertBlock(text, start, end, RULE, RULE.length, RULE.length);
  const next = Math.min(edit.text.length, lineEnd(edit.text, edit.selectionStart) + 1);
  return { ...edit, selectionStart: next, selectionEnd: next };
}

// ---- The commands ----

/** @type {Readonly<Record<MdCommand, (text: string, start: number, end: number) => Edit>>} */
const COMMANDS = Object.freeze({
  bold: (t, s, e) => toggleInline(t, s, e, INLINE_MARK.bold),
  italic: (t, s, e) => toggleInline(t, s, e, INLINE_MARK.italic),
  strike: (t, s, e) => toggleInline(t, s, e, INLINE_MARK.strike),
  code: toggleCode,
  link: toggleLink,
  bullets: (t, s, e) => toggleList(t, s, e, LIST_KIND.bullets),
  numbered: (t, s, e) => toggleList(t, s, e, LIST_KIND.numbered),
  tasks: (t, s, e) => toggleList(t, s, e, LIST_KIND.tasks),
  quote: toggleQuote,
  codeBlock: toggleCodeBlock,
  table: insertTable,
  rule: insertRule,
});

/**
 * A format row command run on a page's text and selection.
 * @param {string} text @param {number} start @param {number} end @param {MdCommand} command
 * @returns {Edit}
 */
export const applyCommand = (text, start, end, command) => COMMANDS[command](text, start, end);

/**
 * Enter in a list, a task list or a quote: the next line starts with the next mark (the next number, an open task). On
 * an item with nothing in it, Enter ends the list instead, taking that mark off. Null where Enter is a plain line feed.
 * @param {string} text @param {number} start @param {number} end
 * @returns {Edit | null}
 */
export function continueList(text, start, end) {
  const from = lineStart(text, start);
  const line = text.slice(from, lineEnd(text, start));
  const list = listOf(line);
  const quote = list ? null : QUOTE_LINE.exec(line);
  const markLength = list?.length ?? quote?.[0].length ?? 0;
  // In a code block a - or > is code: Enter is a plain line feed there.
  if (!markLength || start - from < markLength || inCodeBlock(text, start)) return null;
  if (isBlank(line.slice(markLength)) && start === end) {
    const out = text.slice(0, from) + text.slice(from + line.length);
    return { text: out, selectionStart: from, selectionEnd: from };
  }
  const number = list?.kind === LIST_KIND.numbered ? Number(/\d+/.exec(list.mark)?.[0]) : 0;
  const next = list
    ? list.indent + (list.kind === LIST_KIND.tasks ? list.mark.replace(/\[[xX]\]/, '[ ]')
      : list.kind === LIST_KIND.numbered ? list.mark.replace(/\d+/, String(number + 1)) : list.mark)
    : /** @type {RegExpExecArray} */ (quote)[1] + QUOTE_MARK + SPACE;
  const insert = LF + next;
  const caret = start + insert.length;
  return { text: text.slice(0, start) + insert + text.slice(end), selectionStart: caret, selectionEnd: caret };
}

/**
 * The least change that turns one text into another: what to replace and with what, so a text box can type just that
 * (its Undo then takes back the command in one step).
 * @param {string} before @param {string} after
 * @returns {Change}
 */
export function changeOf(before, after) {
  let from = 0;
  const most = Math.min(before.length, after.length);
  while (from < most && before[from] === after[from]) from++;
  let tail = 0;
  while (tail < most - from && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return { from, to: before.length - tail, insert: after.slice(from, after.length - tail) };
}
