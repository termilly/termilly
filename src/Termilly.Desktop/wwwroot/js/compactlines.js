// @ts-check
// The compact view's lines as HTML (js/compact.js shows them): the user's prompt at the top of each turn, the agent's
// words, its thinking as one dim line, a line per tool with what came of it, and a footer when the turn ends with how
// long it took and what it changed. Reads in a row fold into one line ("+2 files"). The minimal view keeps only the
// prompts and the final answers; the detailed one shows what's under each step too (compactsteps.js). The chapters style
// folds the steps beside the words they followed (compactchapters.js). A prompt and a reply show when they were written,
// and a prompt has buttons to the user's prompt before and after it (compact.js scrolls). Pure: lines in, HTML out.

import { escapeHtml, ICONS } from './ui.js';
import { findWebLinks } from './webaddress.js';
import { COMPACT_KIND, COMPACT_VERB, SETTING_VALUES } from './constants.js';
import { showsSteps } from './agentview.js';
import { underOf, resultOf, toggleAttrs, TOGGLE } from './compactsteps.js';
import { chaptersHtml } from './compactchapters.js';

/** @typedef {import('./protocol.js').Host_compactLines['lines'][number]} CompactLine */
/** @typedef {import('./compactsteps.js').How} How */

const { agentView, agentStyle } = SETTING_VALUES;
/** A patch's counts as the host writes them: "+9 -2", "+4", "-3". */
const CHANGES = /^(?:\+(\d+))?\s*(?:-(\d+))?$/;
/** A footer's button to the files its turn changed (compact.js opens them). */
export const CHANGES_BUTTON = '.cv-changes';
/** A prompt's buttons to the user's prompt before (-1) and after (1) it, which compact.js scrolls to. */
export const GOTO = Object.freeze({ selector: '.cv-goto', before: -1, after: 1 });
/** Which of the prompts a prompt is: the first has no prompt before it, the last none after. */
/** @typedef {{ first: boolean, last: boolean }} PromptPlace */

/** A tool line's state, its class. */
const STATE = Object.freeze({ running: 'running', failed: 'failed', worked: 'worked' });
/**
 * The feed's button that shows the terminal (compact.js handles it): while the agent waits on a question, and after
 * words too long to send whole.
 */
export const OPEN_TERMINAL = '.cv-open-terminal';
/** A count at the start of a result: "412 lines". */
const COUNT = /^(\d+)\s+(\S+)$/;

/**
 * The lines folded for showing: Reads in a row (finished, not failed) become one, with how many more files it covers.
 * @param {CompactLine[]} lines
 * @returns {(CompactLine & { more?: number })[]}
 */
export function foldLines(lines) {
  /** @type {(CompactLine & { more?: number })[]} */
  const out = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (isPlainRead(line) && last && isPlainRead(last)) {
      out[out.length - 1] = { ...last, more: (last.more ?? 0) + 1, detail: sumCounts(last.detail, line.detail) };
    } else {
      out.push(line);
    }
  }
  return out;
}

/** @param {CompactLine} line */
const isPlainRead = line => line.kind === COMPACT_KIND.tool && line.verb === COMPACT_VERB.read && line.done && !line.failed;

/**
 * Two results that count the same thing ("120 lines", "40 lines") summed; the first one when they don't.
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 */
function sumCounts(a, b) {
  const x = COUNT.exec(a ?? '');
  const y = COUNT.exec(b ?? '');
  if (!x || !y) return a;
  return `${Number(x[1]) + Number(y[1])} ${y[2]}`;
}

/**
 * What a turn changed, from its edit lines: how many files and the lines added and removed.
 * @param {CompactLine[]} turn
 * @returns {{ files: number, added: number, removed: number }}
 */
export function turnChanges(turn) {
  const files = new Set();
  let added = 0;
  let removed = 0;
  for (const line of turn) {
    if (line.kind !== COMPACT_KIND.tool || line.failed || (line.verb !== COMPACT_VERB.edit && line.verb !== COMPACT_VERB.write)) continue;
    files.add(line.text);
    const counts = CHANGES.exec(line.detail ?? '');
    if (counts) {
      added += Number(counts[1] ?? 0);
      removed += Number(counts[2] ?? 0);
    }
    const created = /(\d+) lines?$/.exec(line.detail ?? '');
    if (line.verb === COMPACT_VERB.write && created) added += Number(created[1]);
  }
  return { files: files.size, added, removed };
}

/**
 * A link in a line's text, by character offset: a web address, or a path that leads somewhere (js/compactlinks.js
 * finds those), with its tooltip.
 * @typedef {{ start: number, end: number, text: string, title?: string, web?: boolean }} TextLink
 */
/**
 * What the lines' links are: the paths found in a line so far, and how a web address is opened.
 * @typedef {{ paths: (line: CompactLine) => TextLink[], plainClick: boolean }} LineLinks
 */

export const LINK_CLASS = 'cv-link';
/** A link's attribute when it's a web address. */
export const WEB_ATTR = 'data-web';
/** Stands in a text for its link while the rest is escaped and marked up: a character no text holds. */
const HOLDER = '';
const HOLDERS = new RegExp(`${HOLDER}(\\d+)${HOLDER}`, 'g');
/** No links: the paths aren't known, and web addresses open on Ctrl+click. */
const NO_LINKS = Object.freeze({ paths: () => [], plainClick: false });

/**
 * A text's links: its web addresses, and the paths that don't overlap one, in the text's order.
 * @param {string} text
 * @param {TextLink[]} paths
 * @returns {TextLink[]}
 */
function linksIn(text, paths) {
  const web = findWebLinks(text).map(w => ({ ...w, web: true }));
  return [...web, ...paths.filter(p => !web.some(w => p.start < w.end && p.end > w.start))].sort((a, b) => a.start - b.start);
}

/**
 * A link as HTML: its text, what it opens, and whether a plain click opens it.
 * @param {string} shown
 * @param {TextLink} link
 * @param {boolean} plainClick
 */
function linkHtml(shown, link, plainClick) {
  const plain = link.web && plainClick;
  const title = link.title ?? `${link.text}\n${plain ? 'Click' : 'Ctrl+click'} to open in your browser`;
  return `<span class="${LINK_CLASS}" data-link="${escapeHtml(link.text)}"${link.web ? ` ${WEB_ATTR}` : ''}${plain ? ' data-plain' : ''}`
    + ` title="${escapeHtml(title)}">${escapeHtml(shown)}</span>`;
}

/**
 * A text as HTML with its links marked; a reply's with **bold** and `code` drawn as such too (the rest of Markdown is
 * left as written).
 * @param {string} text
 * @param {TextLink[]} paths
 * @param {{ words?: boolean, plainClick?: boolean }} [how]
 */
export function linkedHtml(text, paths, how = {}) {
  const links = linksIn(text, paths);
  let held = '';
  let at = 0;
  links.forEach((l, i) => {
    held += `${text.slice(at, l.start)}${HOLDER}${i}${HOLDER}`;
    at = l.end;
  });
  let html = escapeHtml(held + text.slice(at));
  if (how.words) html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  return html.replace(HOLDERS, (whole, i) => {
    const l = links[Number(i)];
    return l ? linkHtml(text.slice(l.start, l.end), l, !!how.plainClick) : whole;
  });
}

/**
 * A reply's words, escaped, with **bold** and `code` drawn as such and its web addresses linked.
 * @param {string} text
 * @param {TextLink[]} [paths]
 * @param {boolean} [plainClick]
 */
export const wordsHtml = (text, paths = [], plainClick = false) => linkedHtml(text, paths, { words: true, plainClick });

/**
 * A result, with a patch's counts coloured.
 * @param {string | null | undefined} detail
 */
function detailHtml(detail) {
  if (!detail) return '';
  const counts = CHANGES.exec(detail);
  if (counts && (counts[1] || counts[2])) {
    return [counts[1] && `<span class="cv-add">+${counts[1]}</span>`, counts[2] && `<span class="cv-del">-${counts[2]}</span>`].filter(Boolean).join(' ');
  }
  return escapeHtml(detail);
}

/**
 * A step's state, its class.
 * @param {CompactLine} line
 */
const stateOf = line => (!line.done ? STATE.running : line.failed ? STATE.failed : STATE.worked);

/**
 * That a step isn't over, with since when for the view to count on (js/compact.js) while the agent works on it.
 * @param {CompactLine} line
 * @param {How} how
 */
const runningHtml = (line, how) => (how.live && line.step?.startedAt ? `<span data-since="${line.step.startedAt}">${STATE.running}</span>` : STATE.running);

/**
 * What came of a step that's over, and how long it took.
 * @param {CompactLine} line
 * @param {boolean} open whether what's under it shows
 */
const overHtml = (line, open) => [detailHtml(resultOf(line, open)), line.step?.took ? `<span class="cv-took">${escapeHtml(line.step.took)}</span>` : ''].filter(Boolean).join(' ');

/**
 * A tool's line: its state (running, failed), verb, what it worked on and what came of it, and under it what it printed or
 * changed (compactsteps.js).
 * @param {CompactLine & { more?: number }} line
 * @param {LineLinks} links
 * @param {How} how
 */
function toolHtml(line, links, how) {
  const state = stateOf(line);
  const under = underOf(line, how);
  const more = line.more ? ` <i>+${line.more} file${line.more === 1 ? '' : 's'}</i>` : '';
  const detail = line.done ? overHtml(line, under.open) : runningHtml(line, how);
  const toggle = under.has ? toggleAttrs(TOGGLE.step, line.key, under.open) : '';
  const subject = linkedHtml(line.text, links.paths(line), { plainClick: links.plainClick });
  return `<div class="cv-step ${state}"><div class="cv-tool ${state}"${toggle} title="${escapeHtml(line.text)}"><span class="cv-dot"></span><span class="cv-verb">${escapeHtml(line.verb ?? '')}</span>`
    + `<span class="cv-subject">${subject}${more}</span><span class="cv-detail">${detail}</span></div>${under.html}</div>`;
}

/**
 * The footer of a turn that ended: how long it took and what it changed.
 * @param {CompactLine} end
 * @param {CompactLine[]} turn the turn's lines before it
 */
function endHtml(end, turn) {
  const { files, added, removed } = turnChanges(turn);
  const parts = [end.detail ? escapeHtml(end.detail) : ''];
  // Only the counts there are: "+11", not "+11 -0".
  const counts = [added && `+${added}`, removed && `-${removed}`].filter(Boolean).join(' ');
  if (files) parts.push(`<button class="${CHANGES_BUTTON.slice(1)}" title="See the files it changed">${files} file${files === 1 ? '' : 's'} ${detailHtml(counts)}</button>`);
  return `<div class="cv-end">${parts.filter(Boolean).join('<span class="cv-sep">·</span>')}</div>`;
}

/**
 * Under words too long to send whole: that this is only their start, and the way to the rest. Nothing for the rest.
 * @param {CompactLine} line
 */
const cutHtml = line => (line.cut
  ? `<div class="cv-note">Only the start is shown. <button class="link-btn ${OPEN_TERMINAL.slice(1)}">Open terminal</button> for the rest.</div>`
  : '');

/**
 * When a prompt or a reply was written, as its hour and minute, with the whole date on hover; nothing when the file
 * didn't say. The time is drawn from its attribute (css/agentview.css), so finding, copying and jumping to a line see
 * only its words.
 * @param {CompactLine} line
 */
function timeHtml(line) {
  if (line.at == null) return '';
  const when = new Date(line.at);
  const shown = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const whole = when.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'medium' });
  return `<time class="cv-time" datetime="${when.toISOString()}" data-time="${escapeHtml(shown)}" title="${escapeHtml(whole)}"></time>`;
}

/**
 * A prompt's buttons to the prompt before and after it, shown while the prompt is hovered.
 * @param {PromptPlace} place
 */
const gotoHtml = place => `<span class="cv-gotos">`
  + `<button class="cv-goto" data-goto="${GOTO.before}" title="Previous prompt"${place.first ? ' disabled' : ''}>${ICONS.chevronUp}</button>`
  + `<button class="cv-goto" data-goto="${GOTO.after}" title="Next prompt"${place.last ? ' disabled' : ''}>${ICONS.chevronDown}</button></span>`;

/**
 * One line as HTML.
 * @param {CompactLine & { more?: number }} line
 * @param {CompactLine[]} turn the lines of its turn before it, for a footer, which sums them up
 * @param {LineLinks} links
 * @param {How} how
 * @param {PromptPlace} place where a prompt is among the prompts
 */
function lineHtml(line, turn, links, how, place) {
  switch (line.kind) {
    case COMPACT_KIND.prompt: return `<div class="cv-prompt">${linkedHtml(line.text, links.paths(line), { plainClick: links.plainClick })}<span class="cv-meta">${timeHtml(line)}${gotoHtml(place)}</span></div>${cutHtml(line)}`;
    case COMPACT_KIND.reply: return `<div class="cv-reply">${wordsHtml(line.text, links.paths(line), links.plainClick)}${timeHtml(line)}</div>${cutHtml(line)}`;
    case COMPACT_KIND.thinking: return `<div class="cv-thinking" title="${escapeHtml(line.text)}">${escapeHtml(line.text.split('\n')[0])}</div>`;
    case COMPACT_KIND.tool: return toolHtml(line, links, how);
    case COMPACT_KIND.end: return endHtml(line, turn);
    case COMPACT_KIND.interrupted: return '<div class="cv-note">Stopped</div>';
    default: return '';
  }
}

/**
 * The lines split into turns, each starting at a prompt (lines before the first prompt are a turn of their own).
 * @template {CompactLine} T
 * @param {T[]} lines
 * @returns {T[][]}
 */
function turnsOf(lines) {
  /** @type {T[][]} */
  const turns = [];
  for (const line of lines) {
    if (line.kind === COMPACT_KIND.prompt || !turns.length) turns.push([]);
    turns[turns.length - 1].push(line);
  }
  return turns;
}

/** The kinds of line the messages view shows. */
const SAID = new Set([COMPACT_KIND.prompt, COMPACT_KIND.thinking, COMPACT_KIND.reply, COMPACT_KIND.end, COMPACT_KIND.interrupted].map(String));
/** What the messages view shows: prompts, thinking, replies, and how a turn ended. @param {CompactLine} line */
const said = line => SAID.has(line.kind);

/**
 * What the minimal view shows of a turn: its prompt and, once it's over, the agent's final answer and how it ended.
 * A turn is over when it ended or was stopped, when a newer one follows, or when the agent no longer works on it.
 * @template {CompactLine} T
 * @param {T[]} turn
 * @param {boolean} live whether the agent still works on this turn
 * @returns {T[]}
 */
function finalOf(turn, live) {
  const prompt = turn.filter(line => line.kind === COMPACT_KIND.prompt);
  const ending = turn.filter(line => line.kind === COMPACT_KIND.end || line.kind === COMPACT_KIND.interrupted);
  if (live && !ending.length) return prompt;
  return [...prompt, ...answerOf(turn, ending), ...ending];
}

/**
 * A turn's final answer. The agent marks its replies (final): the ones it marked its answer, and none when it marked
 * them all as words on the way (a turn stopped before its answer). A file that doesn't mark them (an older one): the
 * replies after the last tool, or the last reply when it ended on a tool (a last call after its summary), but nothing
 * of a stopped turn's words before its last tool.
 * @template {CompactLine} T
 * @param {T[]} turn
 * @param {T[]} ending its end or interrupted line
 * @returns {T[]}
 */
function answerOf(turn, ending) {
  const replies = turn.filter(line => line.kind === COMPACT_KIND.reply);
  if (replies.some(line => line.final != null)) return replies.filter(line => line.final === true);
  const lastTool = turn.findLastIndex(line => line.kind === COMPACT_KIND.tool);
  const after = turn.slice(lastTool + 1).filter(line => line.kind === COMPACT_KIND.reply);
  if (after.length || ending.some(line => line.kind === COMPACT_KIND.interrupted)) return after;
  return replies.slice(-1);
}

/**
 * Every line as HTML, oldest first. The minimal view shows only the prompts and the agents' final answers (finalOf), the
 * messages view the prompts and all the agents say and think (said); a turn's footer still sums up all it changed.
 * @param {CompactLine[]} lines
 * @param {LineLinks} [links] the paths found in them, and how web addresses open
 * @param {How} [how]
 */
export function linesHtml(lines, links = NO_LINKS, how = {}) {
  const turns = turnsOf(foldLines(lines));
  const minimal = how.amount === agentView.minimal;
  const quiet = !showsSteps(how.amount ?? '');
  const firstPrompt = turns.findIndex(turn => turn[0].kind === COMPACT_KIND.prompt);
  return turns.map((turn, i) => {
    const newest = i === turns.length - 1;
    const place = { first: i === firstPrompt, last: newest };
    const here = { ...how, live: !!how.live && newest };
    const shown = minimal ? new Set(finalOf(turn, here.live)) : quiet ? new Set(turn.filter(said)) : null;
    const drawn = turn.flatMap((line, at) => (!shown || shown.has(line)
      ? [{ line, state: stateOf(line), html: lineHtml(line, line.kind === COMPACT_KIND.end ? turn.slice(0, at) : [], links, here, place) }]
      : []));
    return how.style === agentStyle.chapters && !quiet ? chaptersHtml(drawn, here, newest) : drawn.map(d => d.html).join('');
  }).join('');
}
