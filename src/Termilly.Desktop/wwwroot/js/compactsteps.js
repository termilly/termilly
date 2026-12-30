// @ts-check
// What's under a step's line in the Chat view (js/compactlines.js): the end of what a command printed, an edit's changes,
// and the rest of a command longer than its line. Full shows them, Custom what its picks say (as it starts, only a failed
// command's output), and a click on the line shows or hides them. Pure: a line in, HTML out.

import { escapeHtml } from './ui.js';
import { SETTING_VALUES, COMPACT_VERB } from './constants.js';

/** @typedef {import('./protocol.js').Host_compactLines['lines'][number]} CompactLine */
/**
 * What draws a reply's code blocks: what those of a line are made from besides the line, and one of them as HTML.
 * @typedef {{ madeFrom: (line: CompactLine) => string, html: (line: CompactLine, index: number, links: import('./chatlinktext.js').TextLink[]) => string }} ReplyCode
 */
/**
 * How the lines are drawn: how much of them (one of SETTING_VALUES.agentView) and in which style (agentStyle) and
 * groups (stepGroups; none: each step on its own), whether the agent works on the newest turn, what the user opened or closed (by data-toggle's value), the Custom view's picks, and
 * whether every group is open whatever was clicked, the small pictures sent with a prompt (js/chatpictures.js), and what draws a reply's code blocks (js/chatcode.js; none: as written).
 * @typedef {{ amount?: string, style?: string, live?: boolean, toggled?: Map<string, boolean>, picks?: Readonly<ViewPicks>, groups?: string, openAll?: boolean, pictures?: (key: string, index: number) => string | null | undefined, code?: ReplyCode }} How
 */

const { agentView, viewUnder } = SETTING_VALUES;

/**
 * What a view shows under its steps before any click (one of SETTING_VALUES.viewUnder): Full everything, Custom what
 * its picks say, and else only why a command failed.
 * @param {How} how
 */
export const underShown = how => (how.amount === agentView.detailed ? viewUnder.everything : how.amount === agentView.custom ? how.picks?.under ?? viewUnder.default : viewUnder.failed);
/** How many lines show before a click on the rest: an output's last, an edit's and a command's first. */
const SHOWN = Object.freeze({ output: 4, diff: 14, command: 3 });
/** A hunk's header: the lines it starts at, before and after (Codex leaves them out at times). */
const HUNK = /^@@(?: -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@)?/;
const ADDED = '+';
const REMOVED = '-';
/** How a diff starts what it says of a file's end, which is no line of it. */
const NO_NEWLINE = '\\';

/** What a click shows or hides (data-toggle): a step's own part, the rest of one of its parts, a chapter's or a group's steps, or a worker's whole message. */
export const TOGGLE = Object.freeze({ step: 'step', output: 'output', diff: 'diff', command: 'command', chapter: 'chapter', group: 'group', said: 'said' });

/**
 * The attributes of what a click shows or hides, and how it is now.
 * @param {string} what one of TOGGLE
 * @param {string} key
 * @param {boolean} open
 */
export const toggleAttrs = (what, key, open) => ` data-toggle="${what}:${escapeHtml(key)}" aria-expanded="${open}"`;

/**
 * Whether the user opened or closed what a click shows or hides; undefined when not clicked.
 * @param {How} how
 * @param {string} what one of TOGGLE
 * @param {string} key
 */
export const clicked = (how, what, key) => how.toggled?.get(`${what}:${key}`);

/**
 * Whether what a click shows or hides is open: as clicked, or else as it starts.
 * @param {How} how
 * @param {string} what one of TOGGLE
 * @param {string} key
 * @param {boolean} byDefault
 */
export const isOpen = (how, what, key, byDefault) => clicked(how, what, key) ?? byDefault;

/**
 * Lines of which only some show: a button for the rest, or for fewer again. One line more than shows is shown: a button
 * would take its place.
 * @param {{ lines: string[], what: string, key: string, shown: number, fromEnd?: boolean, how: How }} part
 * @returns {{ lines: string[], button: string, open: boolean }}
 */
function someOf({ lines, what, key, shown, fromEnd = false, how }) {
  const rest = lines.length - shown;
  if (rest <= 1) return { lines, button: '', open: true };
  const open = isOpen(how, what, key, false);
  const label = open ? 'Show less' : `${rest} ${fromEnd ? 'earlier' : 'more'} lines`;
  return {
    lines: open ? lines : fromEnd ? lines.slice(-shown) : lines.slice(0, shown),
    button: `<button class="cv-more"${toggleAttrs(what, key, open)}>${label}</button>`,
    open,
  };
}

/**
 * That a part wasn't sent whole, once all that was sent shows.
 * @param {boolean} said
 * @param {string} text
 */
const shortHtml = (said, text) => (said ? `<div class="cv-short">${text}</div>` : '');

/**
 * @param {string} output
 * @param {CompactLine} line
 * @param {How} how
 */
function outputHtml(output, line, how) {
  const part = someOf({ lines: output.split('\n'), what: TOGGLE.output, key: line.key, shown: SHOWN.output, fromEnd: true, how });
  return `${part.button}${shortHtml(part.open && !!line.step?.short, 'Only the end is shown.')}<div class="cv-out">${escapeHtml(part.lines.join('\n'))}</div>`;
}

/**
 * A unified diff's lines with their numbers: a removed one's before the change, the others' after it.
 * @param {string} diff
 * @returns {{ sign: string, number: string, text: string }[]}
 */
export function diffLines(diff) {
  /** @type {{ sign: string, number: string, text: string }[]} */
  const out = [];
  let [before, after, numbered] = [0, 0, false];
  for (const line of diff.split('\n')) {
    const hunk = HUNK.exec(line);
    if (hunk) {
      if (out.length) out.push({ sign: '', number: '', text: '⋯' });
      [before, after, numbered] = [Number(hunk[1] ?? 0), Number(hunk[2] ?? 0), hunk[2] !== undefined];
    } else if (!line.startsWith(NO_NEWLINE)) {
      const sign = line[0] === ADDED || line[0] === REMOVED ? line[0] : ' ';
      out.push({ sign, number: numbered ? String(sign === REMOVED ? before : after) : '', text: line.slice(1) });
      if (sign !== ADDED) before++;
      if (sign !== REMOVED) after++;
    }
  }
  return out;
}

/**
 * @param {string} diff
 * @param {CompactLine} line
 * @param {How} how
 */
function diffHtml(diff, line, how) {
  const rows = diffLines(diff).map(({ sign, number, text }) =>
    `<div${sign === ADDED ? ' class="add"' : sign === REMOVED ? ' class="del"' : ''}><i>${number}</i><b>${sign}</b>${escapeHtml(text)}</div>`);
  const part = someOf({ lines: rows, what: TOGGLE.diff, key: line.key, shown: SHOWN.diff, how });
  return `<div class="cv-diff">${part.lines.join('')}</div>${part.button}${shortHtml(part.open && !!line.step?.short, 'Only the start is shown.')}`;
}

/**
 * @param {string} command
 * @param {CompactLine} line
 * @param {How} how
 */
function commandHtml(command, line, how) {
  const part = someOf({ lines: command.split('\n'), what: TOGGLE.command, key: line.key, shown: SHOWN.command, how });
  return `<div class="cv-command">${escapeHtml(part.lines.join('\n'))}</div>${part.button}`;
}

/**
 * What's under a step's line: whether there is anything, whether it shows, and its HTML.
 * @param {CompactLine} line
 * @param {How} how
 */
export function underOf(line, how) {
  const { output, diff, command } = line.step ?? {};
  if (!output && !diff && !command) return { has: false, open: false, html: '' };
  const shown = underShown(how);
  const open = isOpen(how, TOGGLE.step, line.key, shown === viewUnder.everything || (shown === viewUnder.failed && !!line.failed && !!output));
  if (!open) return { has: true, open, html: '' };
  const html = (command ? commandHtml(command, line, how) : '') + (output ? outputHtml(output, line, how) : '') + (diff ? diffHtml(diff, line, how) : '');
  return { has: true, open, html: `<div class="cv-under">${html}</div>` };
}

const SECOND_MS = 1000;
const SECONDS_PER_MINUTE = 60;

/**
 * How long a step has run so far, as the host says how long one took: "5s", "2m 14s".
 * @param {number} ms
 */
export function elapsedText(ms) {
  const seconds = Math.max(0, Math.floor(ms / SECOND_MS));
  return seconds < SECONDS_PER_MINUTE ? `${seconds}s` : `${Math.floor(seconds / SECONDS_PER_MINUTE)}m ${seconds % SECONDS_PER_MINUTE}s`;
}

/**
 * What came of a step, for its line. A command whose output shows under it needs no count of its lines.
 * @param {CompactLine} line
 * @param {boolean} open whether what's under it shows
 */
export const resultOf = (line, open) => (open && line.verb === COMPACT_VERB.run && !line.failed && line.step?.output && line.step.took ? '' : line.detail);
