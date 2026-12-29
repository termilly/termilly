// @ts-check
// The compact view's lines as HTML (js/compact.js shows them): the user's prompt at the top of each turn, the agent's
// words, its thinking in dim words, a line per tool with what came of it, and a footer when the turn ends with how
// long it took and what it changed. Reads in a row fold into one line ("+2 files"). Which lines a view shows is
// compactshown.js's; Full shows what's under each step too (compactsteps.js). The steps shown are drawn in groups
// (compactgroups.js), and the chapters style folds them beside the words they followed (compactchapters.js). A prompt and a reply show when they were written,
// and a prompt has buttons to the user's prompt before and after it (compact.js scrolls). Pure: lines in, HTML out.

import { withoutSettingTurns } from './settingturns.js';
import { escapeHtml, ICONS } from './ui.js';
import { findWebLinks } from './webaddress.js';
import { mentionsIn, withoutTasksNote } from './todomention.js';
import { withoutMergedNote } from './nextpromptrules.js';
import { COMPACT_KIND, COMPACT_VERB, SETTING_VALUES } from './constants.js';
import { showsSteps } from './agentview.js';
import { shownLines } from './compactshown.js';
import { underOf, resultOf, toggleAttrs, isOpen, clicked, TOGGLE } from './compactsteps.js';
import { chapterParts } from './compactchapters.js';
import { groupParts, isGrouped, stepIcon } from './compactgroups.js';
import { turnChanges, countsHtml, detailHtml } from './compactchanges.js';
import { replyHtml } from './replytables.js';
import { picturesOf } from './pictureline.js';
import { workersSaid, saidHtml } from './workersaid.js';

/** @typedef {import('./protocol.js').Host_compactLines['lines'][number]} CompactLine */
/** @typedef {import('./compactsteps.js').How} How */

const { agentView, agentStyle } = SETTING_VALUES;
export { turnChanges };
/** A footer's button to the files its turn changed (compact.js opens them). */
export const CHANGES_BUTTON = '.cv-changes';
/**
 * Whether a footer's changed files open the Git window on the agent's own changes: when a list of them is kept, and
 * outside a repository (where the window has nothing else); else on the repository's changes.
 * @param {{ kept: boolean, inRepo: boolean }} where
 */
export const showsAgentChanges = ({ kept, inRepo }) => kept || !inRepo;
/** The button under each turn's last reply that copies it (compact.js copies it). */
export const COPY_REPLY = '.cv-copy-reply';
/**
 * The button's line under a reply; it names the reply by its key.
 * @param {CompactLine} line
 */
const copyReplyHtml = line => `<div class="cv-reply-tools"><button class="cv-tool-btn ${COPY_REPLY.slice(1)}" data-reply="${escapeHtml(line.key)}" title="Copy the reply">${ICONS.copy}</button></div>`;
/** A prompt's buttons to the user's prompt before (-1) and after (1) it, which compact.js scrolls to. */
export const GOTO = Object.freeze({ selector: '.cv-goto', before: -1, after: 1 });
/** Which of the prompts a prompt is: the first has no prompt before it, the last none after. */
/** @typedef {{ first: boolean, last: boolean, reply?: CompactLine, order?: number }} PromptPlace reply: the turn's last reply */

/** A sent picture under its prompt (js/chatpictures.js brings it), and one that isn't here yet. */
export const SHOT = 'cv-shot';
export const SHOT_WAITS = 'cv-shot-waits';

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
 * A link in a line's text, by character offset: a web address, a To do task (task: its id), or a path that leads
 * somewhere (js/compactlinks.js finds those), with its tooltip. plain: a plain click opens it, whatever Settings say.
 * @typedef {{ start: number, end: number, text: string, title?: string, folder?: boolean, web?: boolean, task?: string, plain?: boolean }} TextLink
 */
/**
 * What the lines' links are: the paths found in a line so far, and how a web address is opened.
 * @typedef {{ paths: (line: CompactLine) => TextLink[], plainClick: boolean }} LineLinks
 */

export const LINK_CLASS = 'cv-link';
/** A link's attribute when it's a web address. */
export const WEB_ATTR = 'data-web';
/** A link's attribute when it's a To do task: its id. */
export const TASK_ATTR = 'data-task';
/** A link's attribute when a plain click opens it. */
export const PLAIN_ATTR = 'data-plain';
const TASK_TITLE = 'Click to open it in To do';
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
  const tasks = mentionsIn(text).map(m => ({ start: m.start, end: m.end, text: text.slice(m.start, m.end), task: m.id, title: TASK_TITLE }));
  const found = [...web, ...tasks];
  return [...found, ...paths.filter(p => !found.some(w => p.start < w.end && p.end > w.start))].sort((a, b) => a.start - b.start);
}

/**
 * A link as HTML: its text, what it opens, and whether a plain click opens it.
 * @param {string} shown
 * @param {TextLink} link
 * @param {boolean} plainClick
 */
function linkHtml(shown, link, plainClick) {
  const plain = link.plain || (link.web && plainClick);
  const title = link.title ?? `${link.text}\n${plain ? 'Click' : 'Ctrl+click'} to open in your browser`;
  return `<span class="${LINK_CLASS}" data-link="${escapeHtml(link.text)}"${link.task ? ` ${TASK_ATTR}="${escapeHtml(link.task)}"` : ''}${link.web ? ` ${WEB_ATTR}` : ''}${plain ? ` ${PLAIN_ATTR}` : ''}`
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
 * changed (compactsteps.js). In groups an icon stands for the verb, which is still there to copy and to be read out.
 * @param {CompactLine & { more?: number }} line
 * @param {LineLinks} links
 * @param {How} how
 */
function toolHtml(line, links, how, order = 0) {
  const state = stateOf(line);
  const under = underOf(line, how);
  const more = line.more ? ` <i>+${line.more} file${line.more === 1 ? '' : 's'}</i>` : '';
  const detail = line.done ? overHtml(line, under.open) : runningHtml(line, how);
  const toggle = under.has ? toggleAttrs(TOGGLE.step, line.key, under.open) : '';
  const subject = linkedHtml(line.text, links.paths(line), { plainClick: links.plainClick });
  const number = order ? ` data-order="${order}"` : '';
  if (isGrouped(how)) {
    return `<div class="cv-act ${state}"><div class="cv-act-row"${toggle} title="${escapeHtml(line.text)}"><span class="cv-act-icon"${number}>${stepIcon(line)}</span><span class="cv-act-verb">${escapeHtml(line.verb ?? '')}</span>`
      + `<span class="cv-act-what">${subject}</span><span class="cv-detail">${detail}</span></div>${under.html}</div>`;
  }
  return `<div class="cv-step ${state}"><div class="cv-tool ${state}"${toggle} title="${escapeHtml(line.text)}"><span class="cv-dot"${number}></span><span class="cv-verb">${escapeHtml(line.verb ?? '')}</span>`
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
  if (files) parts.push(`<button class="${CHANGES_BUTTON.slice(1)}" title="See the files it changed">${files} file${files === 1 ? '' : 's'} ${countsHtml({ added, removed })}</button>`);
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
 * The computer's time zone at a time, as its offset and name: what follows the clock in "10:00:00 GMT-0500 (…)".
 * @param {Date} when
 */
const zoneOf = when => when.toTimeString().slice('00:00:00 '.length);

/** @type {Map<string, { short: Intl.DateTimeFormat, long: Intl.DateTimeFormat }>} */
const formatsMade = new Map();
/**
 * How times are written, made once per time zone: making one takes a few milliseconds, and it keeps the zone it was made
 * in, which may change while Termilly runs.
 * @param {string} zone
 */
function timeFormats(zone) {
  const made = formatsMade.get(zone) ?? {
    short: new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }),
    long: new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'medium' }),
  };
  formatsMade.set(zone, made);
  return made;
}

/** A time as the feed's lines show it: its hour and minute. @param {number} at */
export const clockOf = at => timeFormats(zoneOf(new Date(at))).short.format(at);

/**
 * When a prompt or a reply was written, as its hour and minute, with the whole date on hover; nothing when the file
 * didn't say, or the Custom view leaves times out. The time is drawn from its attribute (css/agentview.css), so finding,
 * copying and jumping to a line see only its words.
 * @param {{ at?: number | null }} line
 * @param {How} how
 */
export function timeHtml(line, how) {
  if (line.at == null || (how.amount === agentView.custom && how.picks?.time === false)) return '';
  const when = new Date(line.at);
  const { short, long } = timeFormats(zoneOf(when));
  const shown = short.format(when);
  const whole = long.format(when);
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
 * A prompt as the user wrote it: without the notes sent after it, on the To do tasks it names (js/todomention.js) and
 * on what was merged (js/nextpromptrules.js).
 * @param {CompactLine} line
 * @param {LineLinks} links
 */
function promptWords(line, links) {
  const text = withoutMergedNote(withoutTasksNote(line.text));
  return linkedHtml(text, links.paths(line).filter(p => p.end <= text.length), { plainClick: links.plainClick });
}

/** @param {CompactLine} line @param {How} how @returns {(string | null | undefined)[]} the line's small pictures, as far as they're here */
const shotsOf = (line, how) => Array.from({ length: line.pictures ?? 0 }, (_, i) => how.pictures?.(line.key, i));

/** The names of the pictures sent with a prompt, as its words name them. @param {CompactLine} line */
export function pictureNames(line) {
  const count = line.pictures ?? 0, numbers = picturesOf(line.text);
  return Array.from({ length: count }, (_, i) => `Image #${numbers.length === count ? numbers[i] : i + 1}`);
}

/**
 * The pictures sent with a prompt.
 * @param {CompactLine} line
 * @param {How} how
 */
function shotsHtml(line, how) {
  const shots = shotsOf(line, how);
  if (!shots.length) return '';
  const names = pictureNames(line);
  const html = shots.map((url, i) => {
    const name = names[i];
    return `<button class="${SHOT}${url === undefined ? ` ${SHOT_WAITS}` : ''}" data-line="${escapeHtml(line.key)}" data-shot="${i}" title="${name}">${url ? `<img src="${url}" alt="${name}">` : ICONS.picture}</button>`;
  });
  return `<div class="cv-shots">${html.join('')}</div>`;
}

/**
 * A prompt: the user's, or what the agent's workers told it (js/workersaid.js).
 * @param {CompactLine} line
 * @param {LineLinks} links
 * @param {How} how
 * @param {PromptPlace} place
 */
function promptHtml(line, links, how, place) {
  const meta = `<span class="cv-meta">${timeHtml(line, how)}${gotoHtml(place)}</span>`;
  const said = workersSaid(withoutMergedNote(withoutTasksNote(line.text)));
  if (!said) return `<div class="cv-prompt">${promptWords(line, links)}${shotsHtml(line, how)}${meta}</div>${cutHtml(line)}`;
  const paths = links.paths(line);
  // A path is known by where it is in the whole line.
  const wordsOf = (/** @type {string} */ words, /** @type {number} */ at) => wordsHtml(words,
    paths.filter(p => p.start >= at && p.end <= at + words.length).map(p => ({ ...p, start: p.start - at, end: p.end - at })), links.plainClick);
  return saidHtml({ line, said, meta, open: isOpen(how, TOGGLE.said, line.key, false), wordsOf }) + cutHtml(line);
}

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
    case COMPACT_KIND.prompt: return promptHtml(line, links, how, place);
    case COMPACT_KIND.reply: return `<div class="cv-reply">${replyHtml(line.text, links.paths(line), (text, paths) => wordsHtml(text, paths, links.plainClick))}${timeHtml(line, how)}</div>${line === place.reply ? copyReplyHtml(line) : ''}${cutHtml(line)}`;
    case COMPACT_KIND.thinking: return `<div class="cv-thinking">${escapeHtml(line.text)}</div>`;
    case COMPACT_KIND.tool: return toolHtml(line, links, how, place.order);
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

/**
 * What a line's HTML is made from besides the line itself: while these stay the same, so does its HTML. Keep it in step
 * with lineHtml.
 * @param {CompactLine} line
 * @param {LineLinks} links
 * @param {How} how
 * @param {PromptPlace} place
 * @returns {unknown[]}
 */
function madeFrom(line, links, how, place) {
  const prompt = line.kind === COMPACT_KIND.prompt;
  return [
    links.paths(line), links.plainClick, how.amount, how.picks?.under, how.picks?.time, !line.done && !!how.live, isGrouped(how),
    prompt && place.first, prompt && place.last, line === place.reply, place.order ?? 0,
    line.at == null ? '' : zoneOf(new Date(line.at)),
    ...Object.values(TOGGLE).map(what => clicked(how, what, line.key)), ...shotsOf(line, how),
  ];
}

/**
 * Every line as HTML, oldest first: the ones the view shows (compactshown.js). A turn's footer still sums up all it
 * changed.
 * @param {CompactLine[]} lines
 * @param {LineLinks} [links] the paths found in them, and how web addresses open
 * @param {How} [how]
 */
export const linesHtml = (lines, links, how) => linesParts(lines, links, how).map(part => part.html).join('');

/**
 * The same, each line (or chapter, or group's row) apart with its key, for js/feedparts.js to draw only those that changed.
 * @param {CompactLine[]} lines
 * @param {LineLinks} [links]
 * @param {How} [how]
 * @param {import('./linecache.js').LineCache} [cache] the feed's, so a line that stays the same isn't made again
 * @returns {import('./feedparts.js').Part[]}
 */
export function linesParts(lines, links = NO_LINKS, how = {}, cache) {
  const grouped = isGrouped(how);
  const said = withoutSettingTurns(lines);
  // A group counts its files and lists each.
  const turns = turnsOf(grouped ? said : foldLines(said));
  const quiet = !showsSteps(how);
  const firstPrompt = turns.findIndex(turn => turn[0].kind === COMPACT_KIND.prompt);
  const heres = turns.map((_, i) => ({ ...how, live: !!how.live && i === turns.length - 1 }));
  const shownTurns = turns.map((turn, i) => {
    const shown = shownLines(turn, heres[i]);
    return shown ? turn.filter(line => shown.has(line)) : turn;
  });
  const parts = shownTurns.flatMap((turn, i) => {
    const newest = i === turns.length - 1;
    // Each turn's copy button goes under its last reply the view shows.
    const reply = turn.findLast(line => line.kind === COMPACT_KIND.reply);
    const place = { first: i === firstPrompt, last: newest, reply, order: 0 };
    const here = heres[i];
    // A footer sums up all its turn changed, shown or not.
    const drawn = turn.map(line => {
      // Virtualized lines are isolated CSS scopes. Number only visible workflow steps, per turn.
      if (here.style === agentStyle.workflow && line.kind === COMPACT_KIND.tool) place.order++;
      const make = () => lineHtml(line, line.kind === COMPACT_KIND.end ? turns[i].slice(0, turns[i].indexOf(line)) : [], links, here, place);
      // A footer is always made: it sums up lines that may have changed.
      const html = cache && line.kind !== COMPACT_KIND.end ? cache.html(line, madeFrom(line, links, here, place), make) : make();
      return { line, state: stateOf(line), html };
    });
    if (grouped) return groupParts(drawn, here);
    return how.style === agentStyle.chapters && !quiet ? chapterParts(drawn, here, newest) : drawn.map(d => ({ key: d.line.key, html: d.html }));
  });
  cache?.drawn();
  return parts.filter(part => part.html);
}
