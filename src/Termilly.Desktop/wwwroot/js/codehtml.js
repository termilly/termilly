// @ts-check
// A code block of a reply as HTML: its title bar with the steps it can be at (collapsed, a card, beside the chat), and
// its code, or what changed since the version before. js/chatcode.js says how each is shown. Pure: a block in, HTML out.

import { escapeHtml, ICONS } from './ui.js';
import { SETTING_VALUES } from './constants.js';
import { highlightLines } from './highlight.js';
import { codeLinks, WRITTEN_ATTR } from './chatlinktext.js';
import { codeText, isLong, isOneLine, titleOf } from './codeblocks.js';
import { SIGN } from './codeversions.js';

/** @typedef {import('./codeblocks.js').CodeBlock} CodeBlock */
/** @typedef {import('./codeversions.js').Change} Change */
/** @typedef {import('./chatlinktext.js').TextLink} TextLink */
/**
 * A block and how it shows: its step, whether a long one shows whole in its card, the version before it with what changed
 * and whether that shows, how its run stands (RUN; null: none), whether it can be run, its links and those of the
 * version before by their place in their replies, and all its versions, oldest first.
 * @typedef {{ id: string, block: CodeBlock, step: string, whole: boolean, before: CodeBlock | null, changes: Change[], added: number, removed: number, comparing: boolean, run: string | null, runs: boolean, links: TextLink[], linksBefore: TextLink[], versions: string[] }} CodeView
 */

const { codeStep: STEP } = SETTING_VALUES;
export const CODE_BLOCK = '.cv-code';
/** The block an element belongs to, and what a click on a button does (DO, a step or a version after the colon). */
export const CODE_ID = 'data-code';
export const CODE_DO = 'data-code-do';
export const DO = Object.freeze({ step: 'step', whole: 'whole', compare: 'compare', version: 'version', run: 'run', stop: 'stop', show: 'show', copy: 'copy', menu: 'menu' });
/** How a run in a new terminal stands. */
export const RUN = Object.freeze({ opened: 'opened', running: 'running', finished: 'finished', failed: 'failed', stopped: 'stopped' });
/** @type {Readonly<Record<string, string>>} */
const RUN_LABEL = Object.freeze({ [RUN.opened]: 'Opened in a new terminal', [RUN.running]: 'Running in a new terminal', [RUN.finished]: 'Finished', [RUN.failed]: 'Failed', [RUN.stopped]: 'Stopped' });
/** The same, in the title bar of a collapsed one. @type {Readonly<Record<string, string>>} */
const RUN_SHORT = Object.freeze({ ...RUN_LABEL, [RUN.opened]: 'Opened', [RUN.running]: 'Running' });

/** How many of a long block's lines its card shows at first. */
const FOLDED_LINES = 10;
/** How many unchanged lines stand around a change. */
const CONTEXT_LINES = 3;
const BESIDE_LABEL = 'Beside the chat';

const drawn = (/** @type {string} */ path) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
/** Each step's button: its icon and what a click on it does. @type {Readonly<Record<string, { icon: string, title: string }>>} */
const STEP_BUTTON = Object.freeze({
  [STEP.bar]: { icon: drawn('M2.5 6.5h11v3h-11z'), title: 'Collapse' },
  [STEP.card]: { icon: drawn('M2.5 3.5h11v9h-11zM2.5 6.5h11'), title: 'Show as a card' },
  [STEP.beside]: { icon: drawn('M2.5 3.5h11v9h-11zM8.5 3.5v9'), title: 'Open beside the chat' },
});

/** The steps a block can be at. @param {CodeBlock} block @returns {readonly string[]} */
export const stepsOf = block => (isOneLine(block) ? [] : isLong(block) ? STEP.all : [STEP.bar, STEP.card]);

/** @param {string} what one of DO, with what it's for @param {string} title @param {string} icon @param {string} [more] */
const iconButton = (what, title, icon, more = '') => `<button class="cv-code-btn" ${CODE_DO}="${escapeHtml(what)}" title="${title}" aria-label="${title}"${more}>${icon}</button>`;

/**
 * Puts links into a line's HTML by where their words are in its text. The colours around a link's ends are closed and
 * opened again, so each tag ends inside the one it began in.
 * @param {string} html text and spans, as highlightLines makes them
 * @param {{ start: number, end: number, open: string, tail?: string }[]} links in order, none over another; tail: HTML at a link's end
 */
export function withLinks(html, links) {
  if (!links.length) return html;
  /** @type {string[]} */
  const open = [];
  let out = '', at = 0, next = 0, inside = false;
  const close = () => '</span>'.repeat(open.length);
  for (const [piece] of html.matchAll(/<[^>]*>|&[^;]+;|[^<&]/g)) {
    if (piece.startsWith('<')) {
      if (piece.startsWith('</')) open.pop();
      else open.push(piece);
      out += piece;
      continue;
    }
    if (!inside && links[next]?.start === at) {
      out += close() + links[next].open + open.join('');
      inside = true;
    }
    out += piece;
    at += piece.startsWith('&') ? 1 : piece.length;
    if (inside && links[next].end <= at) {
      out += `${close()}${links[next].tail ?? ''}</span>${open.join('')}`;
      inside = false;
      next++;
    }
  }
  return inside ? `${out}${close()}</span>${open.join('')}` : out;
}

/** A line of the code, its number drawn by the stylesheet: it's no text to copy. @param {string} html @param {number | null} number @param {string} [cls] */
const lineHtml = (html, number, cls = '') => `<div class="cv-code-line${cls}"${number === null ? '' : ` data-line="${number + 1}"`}>${html || '<br>'}</div>`;

/** A block's lines in colour. @param {CodeBlock} block */
const coloured = block => highlightLines(`${codeText(block)}\n`, block.language).lines;

/** One of a block's lines, its files and web addresses as links. @param {string} html @param {CodeBlock} block @param {number} i @param {TextLink[]} links */
function linked(html, block, i, links) {
  const text = block.lines[i], from = block.at[i];
  const own = links.filter(l => l.start >= from && l.end <= from + text.length).map(l => ({ ...l, start: l.start - from, end: l.end - from }));
  return withLinks(html, codeLinks(text, own));
}

/** @param {CodeView} view @param {number} count how many lines, from the first */
const codeLines = ({ block, links }, count) => coloured(block).slice(0, count).map((html, i) => lineHtml(linked(html, block, i, links), i));

/** What changed since the version before, with the lines around it. @param {CodeView} view */
function changedLines({ block, before, changes, links, linksBefore }) {
  const was = before ?? block, [old, now] = [was, block].map(coloured);
  const near = new Set(changes.flatMap((c, i) => (c.sign === SIGN.same ? [] : Array.from({ length: 2 * CONTEXT_LINES + 1 }, (_, k) => i - CONTEXT_LINES + k))));
  return changes.flatMap((change, i) => {
    if (!near.has(i)) return near.has(i - 1) || i === 0 ? [lineHtml('⋯', null, ' skipped')] : [];
    const { sign } = change, from = Number(change.before), to = Number(change.after);
    if (sign === SIGN.removed) return [lineHtml(linked(old[from], was, from, linksBefore), from, ' removed')];
    return [lineHtml(linked(now[to], block, to, links), to, sign === SIGN.added ? ' added' : '')];
  });
}

/** @param {CodeView} view */
const countsHtml = view => (view.before ? `<i class="cv-code-added">+${view.added}</i><i class="cv-code-removed">-${view.removed}</i>` : '');

/** The title, a button that collapses the block, or shows it as a card again. @param {CodeView} view @param {boolean} away whether its code is beside the chat, not here */
function nameHtml(view, away) {
  const { block, step, run } = view, to = step === STEP.card ? STEP.bar : STEP.card;
  const details = away ? `<small>${BESIDE_LABEL}</small>` : `<small>${block.lines.length} lines</small>${countsHtml(view)}`;
  return `<button class="cv-code-name" ${CODE_DO}="${DO.step}:${to}" aria-expanded="${step !== STEP.bar}" title="${STEP_BUTTON[to].title}">${ICONS.rowChevron}<b>${escapeHtml(titleOf(block))}</b>${details}${run && step === STEP.bar ? `<small>${RUN_SHORT[run]}</small>` : ''}</button>`;
}

/** @param {CodeView} view @param {boolean} shows whether its code is under them */
function toolsHtml({ block, before, comparing, runs, step }, shows) {
  const compare = before && shows ? `<button class="cv-code-compare" ${CODE_DO}="${DO.compare}" aria-pressed="${comparing}">What changed</button>` : '';
  const steps = stepsOf(block).map(to => iconButton(`${DO.step}:${to}`, STEP_BUTTON[to].title, STEP_BUTTON[to].icon, ` aria-pressed="${to === step}"`)).join('');
  return `<span class="cv-code-tools">${compare}${runs ? iconButton(DO.run, 'Run in a new terminal', ICONS.play) : ''}${iconButton(DO.copy, 'Copy', ICONS.copy)}${iconButton(DO.menu, 'More', ICONS.more, ' aria-haspopup="menu"')}${steps ? `<span class="cv-code-steps">${steps}</span>` : ''}</span>`;
}

/** How its run stands, under the code. @param {CodeView} view */
function runHtml({ run }) {
  if (!run) return '';
  const link = (/** @type {string} */ what, /** @type {string} */ label) => `<button class="cv-code-link" ${CODE_DO}="${what}">${label}</button>`;
  return `<div class="cv-code-run ${run}"><span>${RUN_LABEL[run]}</span>${link(DO.show, 'Show the terminal')}${run === RUN.running ? link(DO.stop, 'Stop') : ''}</div>`;
}

/** @param {CodeView} view */
function cardBody(view) {
  const { block, whole, comparing } = view, count = block.lines.length, folds = isLong(block) && !comparing;
  const lines = comparing ? changedLines(view) : codeLines(view, folds && !whole ? FOLDED_LINES : count);
  const fold = folds ? `<button class="cv-code-fold" ${CODE_DO}="${DO.whole}" aria-expanded="${whole}">${whole ? 'Show less' : `Show all ${count} lines`}</button>` : '';
  return `<div class="cv-code-text">${lines.join('')}</div>${fold}`;
}

/**
 * A code block where it is in its reply. What it says as written goes with it, for what looks for words in the chat:
 * they're found in a collapsed one too.
 * @param {CodeView} view
 * @param {string} written the block as the reply has it, with its marks
 */
export function codeHtml(view, written) {
  const { id, block, step } = view;
  const one = isOneLine(block);
  const inside = one
    ? `<div class="cv-code-head"><div class="cv-code-text${block.shell ? ' command' : ''}">${codeLines(view, 1)[0]}</div>${toolsHtml(view, false)}</div>${runHtml(view)}`
    : `<div class="cv-code-head">${nameHtml(view, step === STEP.beside)}${toolsHtml(view, step === STEP.card)}</div>${step === STEP.card ? cardBody(view) + runHtml(view) : ''}`;
  return `<div class="cv-code" ${CODE_ID}="${escapeHtml(id)}" data-step="${one ? 'line' : step}" ${WRITTEN_ATTR}="${escapeHtml(written)}">${inside}</div>`;
}

/** The panel beside the chat, with the whole code of one block. @param {CodeView} view */
export function besideHtml(view) {
  const { id, versions, comparing, block } = view;
  const tabs = versions.length > 1 ? `<span class="cv-code-versions">${versions.map((version, i) => `<button ${CODE_DO}="${escapeHtml(`${DO.version}:${version}`)}" aria-pressed="${version === id}">Version ${i + 1}</button>`).join('')}</span>` : '';
  const lines = comparing ? changedLines(view) : codeLines(view, block.lines.length);
  return `<div class="cv-code-head" ${CODE_ID}="${escapeHtml(id)}">${nameHtml(view, false)}${tabs}${toolsHtml(view, true)}</div><div class="cv-code-text" tabindex="0" ${CODE_ID}="${escapeHtml(id)}">${lines.join('')}</div><div ${CODE_ID}="${escapeHtml(id)}">${runHtml(view)}</div>`;
}
