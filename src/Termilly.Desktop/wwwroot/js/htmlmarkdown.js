// @ts-check
// HTML back to Markdown (the Notepad's Rich view, js/notepadrich.js): headings, paragraphs (their line breaks kept),
// lists with task boxes, quotes, code blocks with their language, tables and rules, written as markdown.js reads them,
// so what it draws from the result is what was there. Anything else (a section, a span, a word processor's wrappers) is
// read for what it holds; scripts, styles and controls are left out. Lines within a block go through js/htmlinline.js.

import { CODE_LANG } from './markdown.js';
import { NODE, TAG, SKIPPED, LF, STYLE, nameOf, attrOf, childrenOf, isTag, rawText, inlineMarkdown } from './htmlinline.js';

/** @typedef {import('./htmlinline.js').HtmlNode} HtmlNode */
/**
 * A block written: paragraph text (which can sit on a list item's line), a list (which follows an item's line
 * straight away) or another block.
 * @typedef {{ md: string, kind: BlockKind }} Block
 */
const BLOCK = Object.freeze({ text: 'text', list: 'list', other: 'other' });
/** @typedef {typeof BLOCK[keyof typeof BLOCK]} BlockKind */

const HEADINGS = Object.freeze(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
/** Elements that hold blocks, read for what's in them. */
const CONTAINERS = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'FIGURE',
  'FIGCAPTION', 'BODY', 'HTML', 'CENTER', 'DETAILS', 'SUMMARY', 'DL', 'DT', 'DD', 'FORM', 'FIELDSET', 'ADDRESS']);
const BLOCKS = new Set([TAG.p, TAG.pre, TAG.ul, TAG.ol, TAG.li, TAG.blockquote, TAG.table, TAG.hr, ...HEADINGS]);
const HEADING_MARK = '#';
const RULE = '---';
const BULLET = '-';
const FENCE_TICK = '`';
/** A fence is at least this many ticks. */
const MIN_FENCE = 3;
const QUOTE_MARK = '>';
const BLANK = `${LF}${LF}`;
const TASK_BOX = Object.freeze({ on: '[x]', off: '[ ]' });
/** A table column's alignment as its rule writes it. */
const ALIGN_RULE = Object.freeze({ center: ':---:', right: '---:' });
const ALIGN = /text-align:\s*(center|right)/i;
const LANGUAGE_CLASS = /(?:^|\s)(?:language|lang)-([\w+#.-]+)/;
const PIPE = /\|/g;

/**
 * Line starts that would read as a block (a heading, a quote, a list item, a rule), escaped so they stay text. Stars,
 * underscores, ticks and tildes are escaped wherever they are (js/htmlinline.js).
 */
const LINE_STARTS = /** @type {const} */ ([
  [/^(#{1,6})(?=\s|$)/, '\\$1'], [/^>/, '\\>'], [/^([-+])(?=\s|$)/, '\\$1'], [/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2'],
  [/^-(?=(?:\s*-){2,}\s*$)/, '\\-'],
]);

/**
 * Nodes as Markdown: their blocks, a blank line between each.
 * @param {ArrayLike<HtmlNode>} nodes
 */
export const htmlMarkdown = nodes => htmlMarkdownPaste(nodes).md;

/**
 * Nodes as Markdown, and whether that's blocks (a heading, a list, more than one paragraph) or only words, which a
 * paste puts within the line it's in.
 * @param {ArrayLike<HtmlNode>} nodes
 */
export function htmlMarkdownPaste(nodes) {
  const blocks = blocksOf(Array.from(nodes));
  return { md: blocks.map(b => b.md).join(BLANK), blocks: blocks.length > 1 || blocks[0]?.kind !== BLOCK.text };
}

/** @param {HtmlNode} node */
function isBlock(node) {
  if (node.nodeType !== NODE.element) return false;
  const name = nameOf(node);
  if (BLOCKS.has(name) || CONTAINERS.has(name)) return true;
  // A span or bold around paragraphs (word processors): read for its blocks.
  return !SKIPPED.has(name) && childrenOf(node).some(isBlock);
}

/**
 * Nodes as blocks: runs of text and marks between blocks are paragraphs.
 * @param {HtmlNode[]} nodes
 * @returns {Block[]}
 */
function blocksOf(nodes) {
  /** @type {Block[]} */
  const out = [];
  /** @type {HtmlNode[]} */
  let run = [];
  const flush = () => {
    out.push(...paragraphs(inlineMarkdown(run)));
    run = [];
  };
  for (const node of nodes) {
    if (!isBlock(node)) {
      run.push(node);
      continue;
    }
    flush();
    out.push(...blockOf(node));
  }
  flush();
  return out;
}

/** @param {HtmlNode} node @returns {Block[]} */
function blockOf(node) {
  const name = nameOf(node);
  const level = HEADINGS.indexOf(name) + 1;
  if (level) return heading(node, level);
  switch (name) {
    case TAG.p: return paragraphs(inlineMarkdown(childrenOf(node)));
    case TAG.ul: case TAG.ol: return [{ md: listOf(node), kind: BLOCK.list }];
    case TAG.li: return [{ md: itemOf(node, [], BULLET), kind: BLOCK.list }];
    case TAG.blockquote: return quoteOf(node);
    case TAG.pre: return [{ md: fenceOf(node), kind: BLOCK.other }];
    case TAG.table: return tableOf(node);
    case TAG.hr: return [{ md: RULE, kind: BLOCK.other }];
    default: return SKIPPED.has(name) ? [] : blocksOf(childrenOf(node));
  }
}

/** A line escaped where it starts, so it isn't read as a block. @param {string} line */
const escapeStart = line => LINE_STARTS.reduce((s, [test, by]) => s.replace(test, by), line);

/**
 * Lines of text as paragraphs: each line trimmed and escaped at its start; an empty line ends one (Markdown has no
 * empty line within a paragraph).
 * @param {string} text
 * @returns {Block[]}
 */
function paragraphs(text) {
  /** @type {Block[]} */
  const out = [];
  /** @type {string[]} */
  let lines = [];
  for (const line of [...text.split(LF).map(l => l.trim()), '']) {
    if (line) {
      lines.push(escapeStart(line));
    } else if (lines.length) {
      out.push({ md: lines.join(LF), kind: BLOCK.text });
      lines = [];
    }
  }
  return out;
}

/** A heading on one line; marks at its end would be read as closing ones, so they're escaped. @param {HtmlNode} node @param {number} level @returns {Block[]} */
function heading(node, level) {
  const words = inlineMarkdown(childrenOf(node)).replace(/\s*\n\s*/g, ' ').trim().replace(/(\s)(#+)$/, '$1\\$2');
  return words ? [{ md: `${HEADING_MARK.repeat(level)} ${words}`, kind: BLOCK.other }] : [];
}

/**
 * Every line but the first indented (under a list item's marker).
 * @param {string} md @param {string} pad
 */
const indentRest = (md, pad) => md.split(LF).map((line, i) => (i && line ? pad + line : line)).join(LF);

/**
 * A list: its items numbered from its start when it's ordered. A list right inside a list (as editors indent) goes
 * with the item before it.
 * @param {HtmlNode} node
 * @returns {string}
 */
function listOf(node) {
  const ordered = nameOf(node) === TAG.ol;
  const written = attrOf(node, 'start');
  const start = written ? Number(written) : Number.NaN;
  const first = ordered && Number.isFinite(start) ? start : 1;
  /** @type {{ item: HtmlNode, more: HtmlNode[] }[]} */
  const items = [];
  for (const child of childrenOf(node)) {
    if (isTag(child, TAG.li)) items.push({ item: child, more: [] });
    else if ((isTag(child, TAG.ul) || isTag(child, TAG.ol)) && items.length) items[items.length - 1].more.push(child);
    else if (isTag(child, TAG.ul) || isTag(child, TAG.ol)) items.push({ item: child, more: [] });
  }
  return items.map(({ item, more }, i) => (isTag(item, TAG.li)
    ? itemOf(item, more, ordered ? `${first + i}.` : BULLET)
    : listOf(item))).join(LF);
}

/**
 * The task box an item starts with, if it does.
 * @param {HtmlNode[]} nodes
 */
function boxOf(nodes) {
  const first = nodes.find(n => n.nodeType === NODE.element || (n.nodeValue ?? '').trim());
  return first && isTag(first, TAG.input) && attrOf(first, 'type') === 'checkbox' ? first : null;
}

/**
 * A list item: its marker (and task box), its first paragraph on the marker's line, what else it holds under it.
 * @param {HtmlNode} node @param {HtmlNode[]} more lists that follow it @param {string} marker
 */
function itemOf(node, more, marker) {
  const children = childrenOf(node);
  const box = boxOf(children);
  const blocks = blocksOf(children.filter(n => n !== box).concat(more));
  const pad = ' '.repeat(marker.length + 1);
  let out = marker;
  if (box) out += ` ${(typeof box.checked === 'boolean' ? box.checked : attrOf(box, 'checked') !== null) ? TASK_BOX.on : TASK_BOX.off}`;
  const [first] = blocks;
  if (first?.kind === BLOCK.text) {
    out += ` ${indentRest(first.md, pad)}`;
    blocks.shift();
  } else if (box) {
    out += ' '; // a task box needs a space after it, even with no words
  }
  for (const block of blocks) out += (block.kind === BLOCK.list ? LF : BLANK) + pad + indentRest(block.md, pad);
  return out;
}

/** A quote: its blocks, each line marked. @param {HtmlNode} node @returns {Block[]} */
function quoteOf(node) {
  const md = blocksOf(childrenOf(node)).map(b => b.md).join(BLANK);
  if (!md) return [];
  return [{ md: md.split(LF).map(line => (line ? `${QUOTE_MARK} ${line}` : QUOTE_MARK)).join(LF), kind: BLOCK.other }];
}

/** The language a code block says it's in. @param {HtmlNode} pre */
function languageOf(pre) {
  const code = childrenOf(pre).find(n => isTag(n, TAG.code));
  const named = attrOf(pre, CODE_LANG) ?? attrOf(pre, 'lang')
    ?? LANGUAGE_CLASS.exec(`${attrOf(pre, 'class') ?? ''} ${code ? attrOf(code, 'class') ?? '' : ''}`)?.[1] ?? '';
  return named.replace(/[^\w+#.-]/g, '');
}

/** A code block, fenced with more ticks than any of its lines starts with. @param {HtmlNode} pre */
function fenceOf(pre) {
  const code = rawText(pre).replace(/^\n/, '').replace(/\n$/, '');
  const longest = Math.max(0, ...code.split(LF).map(line => /^\s*(`*)/.exec(line)?.[1].length ?? 0));
  const fence = FENCE_TICK.repeat(Math.max(MIN_FENCE, longest + 1));
  return `${fence}${languageOf(pre)}${LF}${code ? `${code}${LF}` : ''}${fence}`;
}

/** @param {HtmlNode} node @returns {HtmlNode[]} */
const rowsOf = node => childrenOf(node).flatMap(child => (isTag(child, TAG.tr) ? [child]
  : child.nodeType === NODE.element && !isTag(child, TAG.table) ? rowsOf(child) : []));

/** A table cell's words on one line, its bars escaped. @param {HtmlNode} cell */
const cellOf = cell => inlineMarkdown(childrenOf(cell)).replace(/\s*\n\s*/g, ' ').trim().replace(PIPE, '\\|');

/** A table: its first row the head, the rule under it saying how each column aligns. @param {HtmlNode} node @returns {Block[]} */
function tableOf(node) {
  const rows = rowsOf(node).map(row => childrenOf(row).filter(c => isTag(c, TAG.th) || isTag(c, TAG.td)));
  if (!rows.length || !rows[0].length) return [];
  const line = (/** @type {string[]} */ cells) => `| ${cells.join(' | ')} |`;
  const rule = rows[0].map(cell => {
    const align = (ALIGN.exec(attrOf(cell, STYLE) ?? '')?.[1] ?? attrOf(cell, 'align') ?? '').toLowerCase();
    return ALIGN_RULE[/** @type {keyof typeof ALIGN_RULE} */ (align)] ?? RULE;
  });
  return [{ md: [line(rows[0].map(cellOf)), line(rule), ...rows.slice(1).map(r => line(r.map(cellOf)))].join(LF), kind: BLOCK.other }];
}
