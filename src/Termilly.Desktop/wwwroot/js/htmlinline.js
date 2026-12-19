// @ts-check
// HTML back to Markdown, within a line (js/htmlmarkdown.js does the blocks): bold, italic, strikethrough, inline code,
// links and images, line breaks; the text escaped so it reads back as the same text, not as marks. Works on any tree of
// nodes shaped as the DOM's (the Notepad's Rich view, a paste parsed apart from the page, or a test's own).

import { SAFE_ADDRESS, LINK_HREF } from './markdown.js';

/**
 * A node, as much of the DOM's as the conversion reads.
 * @typedef {{ nodeType: number, nodeName: string, nodeValue: string | null, childNodes: ArrayLike<HtmlNode>,
 *   getAttribute?: (name: string) => string | null, checked?: boolean }} HtmlNode
 */

/** The DOM's node types read here. */
export const NODE = Object.freeze({ element: 1, text: 3 });
/** The tags read here, as nodeName gives them. */
export const TAG = Object.freeze({
  a: 'A', b: 'B', strong: 'STRONG', i: 'I', em: 'EM', s: 'S', del: 'DEL', strike: 'STRIKE', code: 'CODE', kbd: 'KBD',
  samp: 'SAMP', tt: 'TT', br: 'BR', img: 'IMG', input: 'INPUT', span: 'SPAN', p: 'P', div: 'DIV', pre: 'PRE',
  ul: 'UL', ol: 'OL', li: 'LI', blockquote: 'BLOCKQUOTE', table: 'TABLE', tr: 'TR', th: 'TH', td: 'TD', hr: 'HR',
});
/** What holds nothing to write: scripts, styles, a page's head, controls. */
export const SKIPPED = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'META', 'LINK', 'TEMPLATE', 'NOSCRIPT', 'IFRAME',
  'OBJECT', 'EMBED', 'SVG', 'BUTTON', 'SELECT', 'TEXTAREA', 'CANVAS']);
export const LF = '\n';

/** The marks, by what they do. */
const MARK = Object.freeze({ bold: '**', italic: '*', strike: '~~' });
/** @typedef {keyof typeof MARK} Mark */
/** @type {Readonly<Record<string, Mark>>} */
const MARK_TAGS = Object.freeze({
  [TAG.b]: 'bold', [TAG.strong]: 'bold', [TAG.i]: 'italic', [TAG.em]: 'italic',
  [TAG.s]: 'strike', [TAG.del]: 'strike', [TAG.strike]: 'strike',
});
const CODE_TAGS = new Set(/** @type {string[]} */ ([TAG.code, TAG.kbd, TAG.samp, TAG.tt]));
/** Styles that mark text as the tags do (pasted from word processors), and the bold that isn't (Google Docs wraps all in one). */
const STYLE_MARKS = /** @type {const} */ ([
  [/font-weight:\s*(?:bold|[6-9]00)/i, 'bold'], [/font-style:\s*italic/i, 'italic'], [/text-decoration[\w-]*:[^;]*line-through/i, 'strike'],
]);
const NOT_BOLD = /font-weight:\s*(?:normal|[1-4]00)/i;
export const STYLE = 'style';
const CLASS = 'class';
/** The class markdown.js gives a link to an image. */
const IMAGE_CLASS = 'md-image';
/** What markdown.js shows for an image: this, then its words. */
const IMAGE_WORDS = /^Image(?::\s*)?/;
const BACKTICK = '`';
const WEB = /^https?:\/\//i;

/** @param {HtmlNode} node */
export const nameOf = node => node.nodeName.toUpperCase();
/** @param {HtmlNode} node @param {string} name */
export const attrOf = (node, name) => node.getAttribute?.(name) ?? null;
/** @param {HtmlNode} node */
export const childrenOf = node => Array.from(node.childNodes);
/** @param {HtmlNode} node @param {string} tag */
export const isTag = (node, tag) => node.nodeType === NODE.element && nameOf(node) === tag;

/**
 * A node's text as written, for code: line breaks as LF, a block inside (a line the editor made) on a line of its own.
 * @param {HtmlNode} node
 * @returns {string}
 */
export function rawText(node) {
  if (node.nodeType === NODE.text) return (node.nodeValue ?? '').replace(/\u00a0/g, ' ');
  if (node.nodeType !== NODE.element || SKIPPED.has(nameOf(node))) return '';
  if (nameOf(node) === TAG.br) return LF;
  const inner = childrenOf(node).map(rawText).join('');
  return nameOf(node) === TAG.div || nameOf(node) === TAG.p ? `${LF}${inner}` : inner;
}

/** HTML's text as a line holds it: its line ends and runs of them a space, no-break spaces plain ones. @param {string} s */
const flatText = s => s.replace(/[ \t]*[\r\n][ \t\r\n]*/g, ' ').replace(/\u00a0/g, ' ').replace(/[\u200b\ufeff]/g, '');

/**
 * Text escaped so it reads back as itself: backslashes, code ticks, stars and brackets always; underscores that could
 * start or end emphasis (not those inside a word); tildes in pairs.
 * @param {string} s
 */
export const escapeText = s => s.replace(/[\\`*[\]]/g, '\\$&').replace(/(?<!\w)_|_(?!\w)/g, '\\_').replace(/~(?=~)|(?<=~)~/g, '\\~');

/**
 * Nodes within a line as Markdown, line breaks as LF. `open` holds the marks already around them (a bold in a bold
 * adds nothing).
 * @param {HtmlNode[]} nodes
 * @param {ReadonlySet<Mark>} [open]
 * @returns {string}
 */
export function inlineMarkdown(nodes, open = new Set()) {
  return nodes.map(node => inlineNode(node, open)).join('');
}

/** @param {HtmlNode} node @param {ReadonlySet<Mark>} open @returns {string} */
function inlineNode(node, open) {
  if (node.nodeType === NODE.text) return escapeText(flatText(node.nodeValue ?? ''));
  if (node.nodeType !== NODE.element) return '';
  const name = nameOf(node);
  if (SKIPPED.has(name) || name === TAG.input) return '';
  if (name === TAG.br) return LF;
  if (name === TAG.img) return imageOf(attrOf(node, 'src') ?? '', attrOf(node, 'alt') ?? '');
  if (name === TAG.a) return linkOf(node, open);
  if (CODE_TAGS.has(name)) return codeSpan(rawText(node));
  const mark = markOf(node);
  if (!mark || open.has(mark)) return inlineMarkdown(childrenOf(node), open);
  return wrap(MARK[mark], inlineMarkdown(childrenOf(node), new Set([...open, mark])));
}

/** The mark an element makes, by its tag or its style. @param {HtmlNode} node @returns {Mark | null} */
function markOf(node) {
  const style = attrOf(node, STYLE) ?? '';
  const tagged = MARK_TAGS[nameOf(node)];
  if (tagged) return MARK[tagged] === MARK.bold && NOT_BOLD.test(style) ? null : tagged;
  return STYLE_MARKS.find(([test]) => test.test(style))?.[1] ?? null;
}

/**
 * Marks around each line of some text, with its spaces outside them (Markdown's marks hug their words).
 * @param {string} mark @param {string} inner
 */
function wrap(mark, inner) {
  return inner.split(LF).map(line => {
    const [, lead, words, trail] = /** @type {RegExpExecArray} */ (/^(\s*)([\s\S]*?)(\s*)$/.exec(line));
    return words ? `${lead}${mark}${words}${mark}${trail}` : line;
  }).join(LF);
}

/** Code within a line, between enough ticks that none inside ends it. @param {string} text */
function codeSpan(text) {
  const code = text.replace(/\s*\n\s*/g, ' ');
  if (!code.trim()) return code;
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map(run => run.length));
  const ticks = BACKTICK.repeat(longest + 1);
  const pad = code.startsWith(BACKTICK) || code.endsWith(BACKTICK) ? ' ' : '';
  return `${ticks}${pad}${code}${pad}${ticks}`;
}

/** An address as a link holds it: no spaces or brackets to end it early. @param {string} href */
const addressOf = href => href.trim().replace(/[\s()<>]/g, c => encodeURIComponent(c));

/** An image: Markdown's when it's on the web, else its words. @param {string} src @param {string} alt */
function imageOf(src, alt) {
  const words = alt.replace(/[[\]]/g, '');
  return SAFE_ADDRESS.test(src) ? `![${words}](${addressOf(src)})` : escapeText(flatText(alt));
}

/**
 * A link: its words in brackets and its address, a web address that's its own words bare, an image's link as the
 * image. An address that isn't on the web or mail leaves the words alone, as markdown.js does.
 * @param {HtmlNode} node @param {ReadonlySet<Mark>} open
 */
function linkOf(node, open) {
  const href = attrOf(node, LINK_HREF) ?? attrOf(node, 'href') ?? '';
  const words = inlineMarkdown(childrenOf(node), open);
  if (!SAFE_ADDRESS.test(href)) return words;
  const shown = rawText(node).trim();
  if ((attrOf(node, CLASS) ?? '').split(/\s+/).includes(IMAGE_CLASS)) return imageOf(href, shown.replace(IMAGE_WORDS, ''));
  if (shown === href && WEB.test(href)) return href;
  // Its words' spaces at either end outside the brackets, as a mark's are (a link split in two starts with one).
  const [, lead, inner, trail] = /** @type {RegExpExecArray} */ (/^(\s*)([\s\S]*?)(\s*)$/.exec(words.replace(/\n/g, ' ')));
  return inner ? `${lead}[${inner}](${addressOf(href)})${trail}` : words;
}
