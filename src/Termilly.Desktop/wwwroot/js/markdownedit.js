// @ts-check
// The Notepad's Markdown formatting (its format row and keys, js/notepadformat.js), as pure edits: a page's text and
// selection in, the text and selection after the command out. Each command toggles: run on what it already formats,
// it takes the formatting off.

/** @typedef {import('./markdownlines.js').Edit} Edit */
/** @typedef {{ from: number, to: number, insert: string }} Change */

import { LF, lineStart, lineEnd, linesOf, isBlank, runOf, partsOf, marksOnLine, listOf, LIST_KIND, insertBlock } from './markdownlines.js';
import { toggleCodeBlock, inCodeBlock } from './markdownblocks.js';
import { toggleCode, spansIn } from './markdowncode.js';

/** The format row's commands (each a button, a More item or a key). */
export const MD_COMMAND = Object.freeze({
  bold: 'bold', italic: 'italic', strike: 'strike', code: 'code', link: 'link',
  bullets: 'bullets', numbered: 'numbered', tasks: 'tasks', quote: 'quote',
  codeBlock: 'codeBlock', table: 'table', rule: 'rule',
});
/** @typedef {typeof MD_COMMAND[keyof typeof MD_COMMAND]} MdCommand */

/** A line that isn't a heading. */
export const PARAGRAPH = 0;
/** The heading buttons' levels: Heading 1 to Heading 4. */
export const HEADING_LEVELS = Object.freeze([1, 2, 3, 4]);

const SPACE = ' ';
const HEADING_MARK = '#';
/** The marks that wrap text in a line, by command. */
const INLINE_MARK = Object.freeze({ bold: '**', italic: '*', strike: '~~' });
/** The emphasis mark: one is italic, two bold, three both. */
const STAR = '*';
const QUOTE_MARK = '>';
const BULLET = '- ';
const TASK = '- [ ] ';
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

const QUOTE_LINE = /^(\s*)> ?/;
const HEADING_LINE = /^(#{1,6}) +/;
const ADDRESS = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i;
const WHOLE_LINK = /^\[([^\]]*)\]\([^)]*\)$/;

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
  const runs = lineMarks(text, open, mark);
  const at = runs.findIndex(run => run.start === open);
  return at >= 0 && at % 2 === 0 && runs[at + 1]?.start === close;
}

/**
 * The runs on the line holding `at` that make `mark`, in order: they pair up first with second, third with fourth.
 * @param {string} text @param {number} at @param {string} mark
 */
function lineMarks(text, at, mark) {
  // A list's own mark (the * of "* item") is no emphasis.
  const from = lineStart(text, at);
  const body = from + (listOf(text.slice(from, lineEnd(text, at)))?.length ?? 0);
  // Inside inline code they're code, not marks.
  const code = spansIn(text, at);
  return marksOnLine(text, at, mark[0]).filter(run => run.start >= body && marked(mark, run.length)
    && !code.some(span => span.start <= run.start && run.start < span.end));
}

/**
 * The marks of the span a part lies in, away from its ends (the caret in a bold word), in marksOf's shape: how far
 * each run starts before the part's ends. Null when it isn't in one.
 * @param {string} text @param {{ start: number, end: number }} p @param {string} mark
 */
function marksAround(text, p, mark) {
  const runs = lineMarks(text, p.start, mark);
  for (let i = 0; i + 1 < runs.length; i += 2) {
    const [open, close] = [runs[i], runs[i + 1]];
    if (open.start + open.length <= p.start && p.end <= close.start) {
      return { left: { before: p.start - open.start, length: open.length }, right: { before: p.end - close.start, length: close.length } };
    }
  }
  return null;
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
  if (open + left.length > close || !marked(mark, Math.min(left.length, right.length))) return marksAround(text, p, mark);
  return paired(text, open, close, mark) ? { left, right } : marksAround(text, p, mark);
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
      // A part away from the closing run (before it, as marksAround gives) only moves with the opening one.
      e -= n + Math.min(n, Math.max(0, has.right.before));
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

/**
 * Whether every line's part of a selection has bold, italic or strikethrough (its button shows pressed).
 * @param {string} text @param {number} start @param {number} end @param {'bold' | 'italic' | 'strike'} command
 */
export function hasMark(text, start, end, command) {
  const parts = inlineParts(text, start, end);
  return parts.length > 0 && parts.every(p => marksOf(text, p, INLINE_MARK[command]) !== null);
}

// ---- Links ----

/** A link on a line (an image's, after a !, left out): its words and address, which can hold one level of brackets. */
const LINK_ON_LINE = /(?<!!)\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g;

/**
 * The link a selection lies in (the caret in its words or address): where it starts and ends, its words. Null outside one.
 * @param {string} text @param {number} start @param {number} end
 */
export function linkAround(text, start, end) {
  const from = lineStart(text, start);
  for (const m of text.slice(from, lineEnd(text, start)).matchAll(LINK_ON_LINE)) {
    const at = from + m.index;
    const stop = at + m[0].length;
    // Selected whole, or the caret or selection within it (the caret at either end is outside).
    if (at <= start && end <= stop && (start < end || (at < start && end < stop))) return { start: at, end: stop, words: m[1] };
  }
  return null;
}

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
  // The caret in a link (Link shows pressed) takes the link off too.
  const around = linkAround(text, start, end);
  if (around) {
    const out = text.slice(0, around.start) + around.words + text.slice(around.end);
    return { text: out, selectionStart: around.start, selectionEnd: around.start + around.words.length };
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

/**
 * The level a heading button sets: its own, or back to paragraphs when the selection already is that level, so a
 * button pressed again takes its heading off.
 * @param {number} current the selection's level (MIXED_HEADINGS when its lines differ) @param {number} level the button's
 */
export const headingPicked = (current, level) => (current === level ? PARAGRAPH : level);

/** The selection's level when its lines have different levels: no heading button shows pressed. */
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
    const used = usedLines(lines);
    const off = allListed(lines, kind);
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

/** The selected lines a command counts: blank ones among several left out. @param {string[]} lines */
const usedLines = lines => lines.filter(line => lines.length === 1 || !isBlank(line));

/** Whether the lines are all a kind of list's items (its button shows pressed). @param {string[]} lines @param {string} kind */
export const allListed = (lines, kind) => usedLines(lines).every(line => listOf(line)?.kind === kind);

/** Whether the lines are all quoted (Quote shows pressed). @param {string[]} lines */
export const allQuoted = lines => usedLines(lines).every(line => QUOTE_LINE.test(line));

/**
 * The selected lines quoted, or unquoted when all are quoted already.
 * @param {string} text @param {number} start @param {number} end
 * @returns {Edit}
 */
function toggleQuote(text, start, end) {
  return changeLines(text, start, end, lines => {
    const off = allQuoted(lines);
    // Turning on leaves quoted lines at the depth they have.
    return lines.map(line => (off ? line.replace(QUOTE_LINE, (_, indent) => indent)
      : QUOTE_LINE.test(line) ? line
        : isBlank(line) && lines.length > 1 ? QUOTE_MARK : `${QUOTE_MARK}${SPACE}${line}`));
  });
}

// ---- Blocks: code blocks, tables, rules ----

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
