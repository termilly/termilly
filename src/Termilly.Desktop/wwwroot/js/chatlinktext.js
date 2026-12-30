// @ts-check
// Links in the Chat's words, drawn as HTML (js/compactlines.js): a file by its icon and name, a web address by a globe,
// its site and last part, one on GitHub by its mark and what it leads to ("PR #12"), a named Markdown link by its name, a
// branch, pull request or issue (js/gitmentions.js) by GitHub's mark; the whole path or address is in the tooltip. In a step, a
// command or a code block the text stays as written. Pure: text in, HTML out; js/compactlinks.js finds the paths and
// opens what's clicked.

import { escapeHtml, ICONS } from './ui.js';
import { gitHubName } from './githubaddress.js';
import { webIcon } from './webicon.js';
import { findWebLinks } from './webaddress.js';
import { mentionsIn } from './todomention.js';
import { fenceAfter } from './codeblocks.js';
import { fileIconHtml, folderIconHtml } from './fileicons.js';

/**
 * A link in a line's text, by character offset: a web address, a To do task (task: its id), or a path that leads
 * somewhere (js/compactlinks.js finds those; path: the whole one), with its tooltip. branch: its ref
 * and whether its repository is on GitHub. name: a Markdown link's own words, or what the text calls a web page.
 * @typedef {{ start: number, end: number, text: string, title?: string, path?: string | null, folder?: boolean, web?: boolean, task?: string,
 *   branch?: { ref: string, onGitHub: boolean }, name?: string }} TextLink
 */
/**
 * A link as it's drawn: quiet, it stays as written and shows under the mouse.
 * @typedef {TextLink & { quiet?: boolean }} DrawnLink
 */

export const LINK_CLASS = 'cv-link';
/** A link's attribute when it's a web address. */
export const WEB_ATTR = 'data-web';
/** A link's attribute when it's a To do task: its id. */
export const TASK_ATTR = 'data-task';
/** A link's attribute when it's a branch, which opens in the Git window: its ref. */
export const BRANCH_ATTR = 'data-branch';
/** The arrow over a branch's link in a repository on GitHub, which asks where to open it. */
export const BRANCH_PICK_CLASS = 'cv-link-pick';
const BRANCH_PICK_TITLE = 'Git window or GitHub';
/** A link's attribute when it stays as written, in the text's colour until the mouse is on it (css/chatlinks.css). */
const QUIET_ATTR = 'data-quiet';
/** A link's attribute when it's drawn shorter: what was written. */
export const WRITTEN_ATTR = 'data-written';
/** A path link's attributes: the whole path, and whether it's a folder's. */
export const PATH_ATTR = 'data-path';
export const FOLDER_ATTR = 'data-folder';
const TASK_TITLE = 'Click to open it in To do';
export const WEB_TITLE = 'Click to open in your browser';
/** Stands in a text for its link while the rest is escaped and marked up: a character no text holds. */
const HOLDER = '\ue000';
const HOLDERS = new RegExp(`${HOLDER}(\\d+)${HOLDER}`, 'g');
/** Code that is one link and nothing else: drawn as the link, without the code's box. */
const CODE_LINK = new RegExp(`<code>(${HOLDER}(\\d+)${HOLDER})</code>`, 'g');
const CODE_HTML = /<code>.*?<\/code>/g;
export const CODE = /`[^`\n]+`/g;
/** Code that is a file's name or path and nothing else, with the line it may name. */
const CODE_NAME = /(?<!`)`([\p{L}\p{N}_.@/\\-]*\.[A-Za-z][A-Za-z0-9]{0,9}(?::\d+(?::\d+)?)?)`(?!`)/gu;
/** Markdown's marks in a link's name. */
const MARKS = /\*\*|`/g;
/** What stands between a Markdown link's name and its address, and what may follow the address (a section, a title). */
const TARGET_OPENS = /\]\(<?(?:file:\/\/\/)?$/;
const TARGET_CLOSES = /^(?:#[^\s)>]*)?>?(?:[ \t]{1,8}"[^"\n]*")?\)/;
/** The most characters TARGET_OPENS matches. */
const OPENS_LENGTH = '](<file:///'.length;
/** A Markdown link's address: brackets in it come in pairs. */
const TARGETS = /\]\(<?((?:[^()\n<>"]|\([^()\n]*\))+?)>?(?:[ \t]{1,8}"[^"\n]*")?\)/g;
/** An address that's no path: a section of the page, or a scheme (but file:///D:/ and Program.cs:42 are paths). */
const NOT_LOCAL = /^(?:#|[a-z][a-z\d+.-]+:(?!\/\/\/[a-z]:|\d+(?::\d+)?$))/i;
/** The line a path ends with: a.js:12, a.js:12:5 or a.cs(12,5). */
export const LINE_AT_END = /(?::\d+(?::\d+)?|\(\d+(?:,\s*\d+)?\))$/;
/** What an address may have more than a name that says the same. */
const SAME_AGAIN = /^\/?(?:(?::\d+){1,2}|\(\d+(?:,\s*\d+)?\))?$/;
/** So many of a link's first letters stay on its icon's line. */
const TIED_LETTERS = 3;

/** @typedef {{ start: number, end: number }} Range */
/** @param {Range} a @param {Range} b */
const overlap = (a, b) => a.start < b.end && a.end > b.start;

/**
 * The local addresses of a line's Markdown links, for the host to look for: a bare file name, one with spaces or a
 * "#L12" isn't one the usual path patterns find.
 * @param {string} line
 * @returns {TextLink[]} by where the address is, text: the path to look for
 */
export function namedPaths(line) {
  return [...line.matchAll(TARGETS)].filter(m => !NOT_LOCAL.test(m[1])).map(m => {
    const start = m.index + m[0].indexOf(m[1]);
    return { start, end: start + m[1].length, text: pathOf(m[1]) };
  });
}

/**
 * The file names a line has as code (`MEMORY.md`), for the host to look for: the usual path patterns want a folder.
 * @param {string} line
 * @returns {TextLink[]}
 */
export const codeNames = line => [...line.matchAll(CODE_NAME)].map(m => ({ start: m.index + 1, end: m.index + 1 + m[1].length, text: m[1] }));

/** A Markdown link's address as a path: without file:///, its line as ":12". @param {string} target */
function pathOf(target) {
  const path = target.replace(/^file:\/\/\//i, '').replace(/#L(\d+).*$/i, ':$1').replace(/(\.\w{1,10})#.*$/, (_, extension) => extension);
  return decoded(path);
}

/** @param {string} text with %20 and the like */
function decoded(text) {
  try { return decodeURIComponent(text); } catch { return text; } // a "%" of its own
}

/**
 * Where the code blocks of a text are.
 * @param {string} text
 * @returns {Range[]}
 */
export function codeBlocks(text) {
  const blocks = [];
  let fence = '', from = 0, start = 0;
  for (const line of text.split('\n')) {
    const open = fence;
    fence = fenceAfter(line, fence);
    if (!open && fence) from = start;
    start += line.length + 1;
    if (open && !fence) blocks.push({ start: from, end: start });
  }
  return fence ? [...blocks, { start: from, end: text.length }] : blocks;
}

/**
 * Where the bracket opens that closes at a place in a text; -1 when it doesn't on that line.
 * @param {string} text
 * @param {number} close
 */
function openingOf(text, close) {
  let depth = 0;
  for (let i = close; i >= 0 && text[i] !== '\n'; i--) {
    if (text[i] === ']') depth++;
    else if (text[i] === '[' && --depth === 0) return i;
  }
  return -1;
}

/**
 * A link that is the address of a Markdown link, as that whole link; as it is when it isn't one.
 * @param {string} text
 * @param {TextLink} link
 * @returns {DrawnLink}
 */
function withName(text, link) {
  const near = Math.max(0, link.start - OPENS_LENGTH);
  const opens = TARGET_OPENS.exec(text.slice(near, link.start)), closes = TARGET_CLOSES.exec(text.slice(link.end));
  if (!opens || !closes) return link;
  const close = near + opens.index, from = openingOf(text, close);
  if (from < 0) return link;
  const picture = text[from - 1] === '!' ? 1 : 0;
  return { ...link, start: from - picture, end: link.end + closes[0].length, name: text.slice(from + 1, close).replace(MARKS, '').trim() };
}

/**
 * A text's links, in its order: its web addresses, its To do tasks, and the paths that don't overlap one. Markdown's
 * named links count when words has its marks drawn.
 * @param {string} text
 * @param {TextLink[]} paths
 * @param {boolean} words
 * @returns {DrawnLink[]}
 */
function linksIn(text, paths, words) {
  // Between a name and its address, and two links in a row, so [https://a.b](https://a.b) is no single address.
  const apart = text.replaceAll('](', '] ').replaceAll(')[', ') ');
  const found = [...findWebLinks(apart).map(w => ({ ...w, web: true, title: `${w.text}\n${WEB_TITLE}` })),
    ...mentionsIn(text).map(m => ({ start: m.start, end: m.end, text: text.slice(m.start, m.end), task: m.id, title: TASK_TITLE }))];
  /** @type {DrawnLink[]} */
  const all = [...found, ...paths.filter(p => !found.some(w => overlap(p, w)))];
  if (!all.length) return all;
  const blocks = codeBlocks(text);
  const drawn = all.map(l => (blocks.some(b => overlap(b, l)) ? { ...l, quiet: true } : l));
  if (!words) return drawn.sort((a, b) => a.start - b.start);
  const code = [...text.matchAll(CODE)].map(m => ({ start: m.index, end: m.index + m[0].length }));
  const named = drawn.map(l => {
    const whole = l.quiet ? l : withName(text, l);
    return code.some(c => c.start < whole.start && c.end > whole.start) ? l : whole;
  });
  // What a link's name holds is part of that link.
  return named.filter(l => !named.some(n => n !== l && n.name !== undefined && n.start <= l.start && n.end >= l.end)).sort((a, b) => a.start - b.start);
}

/** The last part of a path. @param {string} path */
const lastPart = path => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

/** A web address by its site and last part. @param {string} address */
function siteOf(address) {
  const { host, pathname } = new URL(address);
  const last = decoded(pathname.split('/').findLast(Boolean) ?? '');
  return last ? `${host} / ${last}` : host;
}

/**
 * A link's words: a Markdown link's own (unless they only say its address again), else short.
 * @param {DrawnLink} link
 */
function shownOf(link) {
  const { name, text } = link;
  if (name && !(text.startsWith(name) && SAME_AGAIN.test(text.slice(name.length)))) return name;
  if (link.web) return gitHubName(text) ?? siteOf(text);
  return link.task || link.folder || link.branch ? text : lastPart(text);
}

/** @param {DrawnLink} link */
function iconOf({ text, task, web, branch, folder }) {
  if (task) return '';
  if (web) return webIcon(text, ICONS.web);
  if (branch) return branch.onGitHub ? ICONS.github : ICONS.git;
  return folder ? folderIconHtml(false) : fileIconHtml(lastPart(text).replace(LINE_AT_END, ''));
}

/**
 * What a link to a file carries, for a click and the right-click menu.
 * @param {{ text: string, path?: string | null, folder?: boolean }} link
 */
export const fileLinkAttributes = ({ text, path, folder }) =>
  `data-link="${escapeHtml(text)}"${path ? ` ${PATH_ATTR}="${escapeHtml(path)}"${folder ? ` ${FOLDER_ATTR}` : ''}` : ''}`;

/** A link's opening tag, without its end. @param {DrawnLink} link */
const openTag = link => `<span class="${LINK_CLASS}" ${fileLinkAttributes(link)}${link.task ? ` ${TASK_ATTR}="${escapeHtml(link.task)}"` : ''}${link.web ? ` ${WEB_ATTR}` : ''}${link.branch ? ` ${BRANCH_ATTR}="${escapeHtml(link.branch.ref)}"` : ''} title="${escapeHtml(link.title ?? link.text)}"`;

/** @param {DrawnLink} link */
const branchPick = ({ branch }) => (branch?.onGitHub
  ? `<span class="${BRANCH_PICK_CLASS}" role="button" title="${BRANCH_PICK_TITLE}">${ICONS.chevronDown}</span>` : '');

/**
 * The links in a code block's line, each with the tag that opens it as written, its words staying the code's, and what stands after them.
 * @param {string} line
 * @param {TextLink[]} paths
 */
export const codeLinks = (line, paths) => linksIn(line, paths, false).map(link => ({ start: link.start, end: link.end, open: `${openTag(link)} ${QUIET_ATTR}>`, tail: branchPick(link) }));

/**
 * A link as HTML.
 * @param {string} written as the text has it
 * @param {DrawnLink} link
 */
function linkHtml(written, link) {
  const open = openTag(link);
  if (link.quiet) return `${open} ${QUIET_ATTR}>${escapeHtml(written)}${branchPick(link)}</span>`;
  const shown = shownOf(link), icon = iconOf(link), letters = [...shown];
  // The words without Markdown's marks, as a reply shows the rest.
  const plain = link.name === undefined ? written : written.replace(MARKS, '');
  const words = icon ? `<span class="cv-link-tie">${icon}${escapeHtml(letters.slice(0, TIED_LETTERS).join(''))}</span>${escapeHtml(letters.slice(TIED_LETTERS).join(''))}` : escapeHtml(shown);
  return `${open}${shown === written ? '' : ` ${WRITTEN_ATTR}="${escapeHtml(plain)}"`}>${words}${branchPick(link)}</span>`;
}

/**
 * A text as HTML with its links marked; a reply's with **bold**, `code` and [named](links) drawn as such too (the rest
 * of Markdown is left as written).
 * @param {string} text
 * @param {TextLink[]} paths
 * @param {{ words?: boolean, quiet?: boolean }} [how] quiet: every link stays as written
 */
export function linkedHtml(text, paths, how = {}) {
  const links = linksIn(text, paths, !!how.words);
  let held = '';
  let at = 0;
  links.forEach((l, i) => {
    held += `${text.slice(at, l.start)}${HOLDER}${i}${HOLDER}`;
    at = l.end;
  });
  let html = escapeHtml(held + text.slice(at));
  if (how.words) {
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(CODE_LINK, (whole, holder, i) => (links[Number(i)]?.quiet ? whole : holder));
    // A path in a command stays whole.
    for (const [code] of html.matchAll(CODE_HTML)) for (const [, i] of code.matchAll(HOLDERS)) if (links[Number(i)]) links[Number(i)].quiet = true;
  }
  return html.replace(HOLDERS, (whole, i) => {
    const l = links[Number(i)];
    return l ? linkHtml(text.slice(l.start, l.end), how.quiet ? { ...l, quiet: true } : l) : whole;
  });
}

/**
 * A reply's words, escaped, with **bold**, `code` and named links drawn as such and its web addresses linked.
 * @param {string} text
 * @param {TextLink[]} [paths]
 */
export const wordsHtml = (text, paths = []) => linkedHtml(text, paths, { words: true });

/**
 * An element's words as they were written, its short links whole (search and My prompts look for a line by them).
 * @param {HTMLElement} el
 */
export function writtenText(el) {
  if (!el.querySelector(`[${WRITTEN_ATTR}]`)) return el.textContent ?? '';
  const copy = /** @type {HTMLElement} */ (el.cloneNode(true));
  for (const link of copy.querySelectorAll(`[${WRITTEN_ATTR}]`)) link.textContent = link.getAttribute(WRITTEN_ATTR);
  return copy.textContent ?? '';
}
