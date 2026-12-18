// @ts-check
// The compact view's drawer (js/compact.js): when the agent is between turns but its own screen wants keys the view
// doesn't draw (a /model or /resume list, words in its input line put there with Up), the bottom of the view opens on
// the real terminal's rows from where that starts, and the terminal takes the keys. It closes when the agent is back
// at its plain empty prompt, or working.

import { readMenu, isRule } from './compactcard.js';
import { AGENT_STATE } from './constants.js';
import { runningAgent } from './store.js';
import { agentKind } from './agentkinds.js';
import { onlyPictures, picturesOf } from './pictureline.js';
import { commandListRow } from './commandlist.js';
import { bottomFrame } from './framedpanel.js';

/** A picture at the start of the input line, as both agents show one. */
const PICTURE_START = /^\[Image #\d+\]/;

/** What starts an agent's input line (Claude Code's ">", Codex's "›"), and what may stand before it. */
const INPUT_MARK = /^\s*[>›❯]\s*/;

/**
 * A menu's pointer on a numbered choice ("› 1. Review hooks"), or as much of one as is drawn yet ("›", "› 1."): starts
 * with the input line's mark, but isn't it. Codex's empty input line shows a hint after its mark, so a bare mark isn't it.
 */
const MENU_POINTER = /^\s*[>›❯]\s*(\d+(\.(\s|$)|$)|$)/;

/**
 * Whether a row is, or may be becoming, a menu's pointer on one of its choices. Codex draws a menu a row at a time, so
 * its first choice may show alone, or cut off, before there's enough of it to read as a menu.
 * @param {string} row
 */
export const isMenuPointer = row => MENU_POINTER.test(row);

/**
 * The screen's rows as they show now (not the lines scrolled above them), as text, row by row.
 * @param {any} term xterm's Terminal
 */
export const screenRows = term => rowsFrom(term, term.buffer.active.baseY);

/**
 * The screen's rows with up to this many of the scrollback's above them (a prompt taller than the screen), and which
 * of them is the screen's first.
 * @param {any} term xterm's Terminal
 * @param {number} above
 * @returns {{ rows: string[], screenTop: number }}
 */
export function rowsWithScrollback(term, above) {
  const base = term.buffer.active.baseY;
  const from = Math.max(0, base - above);
  return { rows: rowsFrom(term, from), screenTop: base - from };
}

/**
 * The buffer's rows from one down to its end, as text.
 * @param {any} term xterm's Terminal
 * @param {number} from
 */
function rowsFrom(term, from) {
  const buffer = term.buffer.active;
  const rows = [];
  for (let y = from; y < buffer.length; y++) rows.push(buffer.getLine(y)?.translateToString(true) ?? '');
  return rows;
}

/** The drawer's row when the view needs none. */
export const NO_DRAWER = Object.freeze(/** @type {{ row: number, menu: boolean, commands?: boolean }} */ ({ row: -1, menu: false }));

/**
 * The screen row the drawer opens from (-1 when the view needs none: the agent is working or waits on a question,
 * which the feed and its card show, or it's at its plain empty prompt), whether a list of its own opened it, and
 * whether that's its "/" commands' (printedcommands.js reads what the one picked prints).
 * @param {Tab} tab
 * @param {boolean} [starting] the agent hasn't shown its input line yet since it started
 * @returns {{ row: number, menu: boolean, commands?: boolean }}
 */
export function liveRow(tab, starting = false) {
  const term = tab.view?.term;
  const state = tab.agent?.state;
  if (!term || state === AGENT_STATE.working || state === AGENT_STATE.needsInput) return NO_DRAWER;
  // A list of its own (/model, /resume): from the line above its start.
  const menu = readMenu(screenRows(term));
  // A list whose top is off a short screen: the whole screen.
  if (menu) return { row: Math.max(0, (menu.start ?? 0) - 1), menu: true };
  // A panel of its own without numbers (/config, /mcp, /resume): from its rule. Only an agent that draws them so: Codex
  // draws rules from the left edge between its turns ("─ Worked for 12s ───").
  const panel = agentKind(runningAgent(tab)).panelsUnderRule ? panelOnScreen(term) : -1;
  if (panel >= 0) return { row: panel, menu: true };
  // A panel with no rule above it (Codex's /status, Copilot's /mcp): from the blank row above its title.
  const keyed = keyedPanelRow(screenRows(term));
  if (keyed >= 0) return { row: keyed, menu: true };
  // Its "/" commands listed by its input line (Copilot's): from the row above the list.
  const buffer = term.buffer.active;
  const commands = agentKind(runningAgent(tab)).listsCommands ? commandListRow(screenRows(term), buffer.cursorY) : -1;
  if (commands >= 0) return { row: commands, menu: true, commands: true };
  // Words in its input line, as the user typed them (not the hint an empty one shows): from the line above. Not for
  // pictures alone: the prompt box shows those (compactpictures.js). Nor, as the agent starts, for a menu's pointer
  // drawn before the rest of its menu (Codex's hooks review): open for that, the drawer would stay over the menu's card.
  if (starting && isMenuPointer(buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) ?? '')) return NO_DRAWER;
  return typedAt(buffer) && !picturesAlone(term) ? { row: Math.max(0, buffer.cursorY - 1), menu: false } : NO_DRAWER;
}

/**
 * Whether the input line holds pictures and nothing more: read whole only when the cursor's row shows one.
 * @param {any} term xterm's Terminal
 */
function picturesAlone(term) {
  const buffer = term.buffer.active;
  const row = buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) ?? '';
  return picturesOf(row).length > 0 && onlyPictures(inputLine(term) ?? '');
}

/**
 * Whether a drawer open from a row still shows what the user works in: the cursor's row is in it, and it isn't all
 * blank. A prompt of the agent's own that closed (a rating it asked for, answered) moves its input line up out of the
 * drawer and leaves blank rows behind. Nor does it once the input line is empty again: a command of the agent's own
 * run there (/model fable) ends with no turn that would close the drawer, and the prompt box would stay hidden.
 * @param {any} term xterm's Terminal
 * @param {number} row
 */
export function drawerHolds(term, row) {
  if (row < 0 || term.buffer.active.cursorY < row || inputEmpty(term)) return false;
  return screenRows(term).slice(row).some(line => line.trim());
}

/**
 * Whether the agent shows its input line with nothing typed in it (at most its own hint or suggestion, drawn dim),
 * wherever the cursor is (Claude Code may park it on the footer below). Not known, so not empty, while its end
 * doesn't show (the agent is half way through drawing it).
 * @param {any} term xterm's Terminal
 */
function inputEmpty(term) {
  const area = inputArea(term);
  return !!area && area.end >= area.top && (area.dim || !area.lines.some(line => line));
}

/**
 * Whether the agent's input line, the cursor's row, holds words the user typed: the cursor stands past its mark. Its
 * hint on an empty line ('Try "how does it work?"') is drawn as plain text, with the cursor before it.
 * @param {any} buffer xterm's IBuffer
 */
function typedAt(buffer) {
  const line = buffer.getLine(buffer.baseY + buffer.cursorY);
  const from = line ? INPUT_MARK.exec(line.translateToString(false))?.[0].length ?? 0 : 0;
  return from > 0 && buffer.cursorX > from;
}

/** How far up the scrollback a panel taller than the screen is followed to its rule. */
const PANEL_SCROLLBACK_ROWS = 200;

/**
 * The screen row a panel of the agent's own starts at, its rule (the screen's top when that scrolled above it); -1
 * when it shows none.
 * @param {any} term xterm's Terminal
 */
function panelOnScreen(term) {
  const { rows, screenTop } = rowsWithScrollback(term, PANEL_SCROLLBACK_ROWS);
  const rule = panelRow(rows, screenTop + term.buffer.active.cursorY);
  return rule < 0 ? -1 : Math.max(0, rule - screenTop);
}

/**
 * The rule a panel of the agent's own starts at (Claude Code draws one in place of its input box for /config, /mcp,
 * /resume), or -1: the last rule from the screen's left edge above the cursor, with no input line under it, nor one
 * above it in a box (the rule under the input, with the cursor parked on the footer below).
 * @param {string[]} rows
 * @param {number} cursor
 */
function panelRow(rows, cursor) {
  const rule = rows.slice(0, Math.min(cursor, rows.length)).findLastIndex(isInputRule);
  if (rule < 0 || MARK_AND_SPACE.test(rows[rule + 1] ?? '')) return -1;
  const above = rows.slice(0, rule).findLastIndex(isInputRule);
  return above >= 0 && MARK_AND_SPACE.test(rows[above + 1] ?? '') ? -1 : rule;
}

/**
 * A panel's footer of keys that says Esc leaves it: Codex's "esc close" and "esc back", Copilot's "esc close",
 * Claude Code's "Esc to go back". Not "esc to interrupt", which a working agent shows.
 */
const LEAVE_KEY = /\besc\s+(to\s+)?(close|back|go back|exit|cancel|skip)\b/i;
/** Blank rows in a row that part a panel from what the agent printed above it (one blank row parts its own sections). */
const PANEL_GAP_ROWS = 2;
/** What parts one key from the next in a panel's footer, in all three agents: not in words typed at a prompt. */
const KEY_PARTING = ' · ';
/** A list's pointer on a numbered choice ("› 1. Ask for approval"): unlike an empty input line, part of a panel. */
const NUMBERED_POINTER = /^[>›❯]\s*\d+\./;

/**
 * The row a panel of the agent's own starts at when no rule marks it, read from its footer up: the blank row above
 * its title (the screen's top when it fills the screen), or -1. A panel's footer, the last row with words, names Esc as
 * the key that leaves it; the panel runs up to where two blank rows part it from what came before. Not with an input
 * line in it: that's the agent's prompt, under whatever the footer belongs to.
 * @param {string[]} rows the screen's rows
 */
export function keyedPanelRow(rows) {
  // In a frame of its own (Copilot's /tasks, the screens its menus open): from the row above the frame's top.
  const frame = bottomFrame(rows);
  if (frame) {
    const keys = frame.inner.findLast(row => row.trim()) ?? '';
    return LEAVE_KEY.test(keys) && keys.includes(KEY_PARTING) ? Math.max(0, frame.top - 1) : -1;
  }
  let footer = rows.length - 1;
  // Under a rule that closes it, as Copilot draws its /agent panel.
  while (footer >= 0 && (!rows[footer].trim() || isRule(rows[footer]))) footer--;
  if (footer < 0 || !LEAVE_KEY.test(rows[footer]) || !rows[footer].includes(KEY_PARTING)) return -1;
  // The footer may wrap onto more rows; the blank rows between it and the panel's body don't part them.
  let keys = footer;
  while (keys > 0 && rows[keys - 1].trim()) keys--;
  let top = keys;
  let blanks = 0;
  for (let y = keys - 1; y >= 0 && blanks < PANEL_GAP_ROWS; y--) {
    if (rows[y].trim()) {
      top = y;
      blanks = 0;
    } else if (top < keys) blanks++;
  }
  if (rows.slice(top, footer + 1).some(row => MARK_AND_SPACE.test(row) && !NUMBERED_POINTER.test(row))) return -1;
  return Math.max(0, top - 1);
}

/** What Claude Code's rules start with. */
const RULE_START = '─';

/**
 * Whether a row is the rule Claude Code draws above and below its input: from the screen's left edge (a typed line is
 * indented), with a named session's name in the one above.
 * @param {string} row
 */
const isInputRule = row => row.startsWith(RULE_START) && isRule(row);
/**
 * The input line's mark at the screen's left edge (its later rows are indented), and the one space after it (Claude
 * Code draws a no-break space there).
 */
const MARK_AND_SPACE = /^[>›❯][ \u00a0]?/;
/** What an agent shows in its input line for something it holds folded up (a long paste, a picture): not its text. */
const FOLDED = /\[(Pasted|Image)/i;
/** The keys that delete a character after the caret and before it. */
const DELETE = '\x1b[3~';
const BACKSPACE = '\x7f';

/**
 * What the user typed in the agent's input line and hasn't sent, read off the screen, and the keys that clear it
 * there; null when there's none (its empty line shows a hint, drawn dim), when the agent shows a list of its own, or
 * when it can't be read whole (its top is off the screen, it holds a paste or a picture folded up).
 * @param {any} term xterm's Terminal
 * @param {(screen: string) => string} exact the text for what the screen shows, where it's known exactly (the
 *   screen can't tell a line break from a wrap, nor show spaces at a row's end)
 * @returns {{ text: string, clear: string } | null}
 */
export function typedPrompt(term, exact = screen => screen) {
  const typed = readInput(term);
  if (!typed) return null;
  const { screen, lines, blankAfter } = typed;
  const text = exact(screen);
  // A folded paste is known only from the keys that typed it.
  if (text === screen && FOLDED.test(screen)) return null;
  // Backspace as many as there are, so nothing before them goes, wherever the caret is; Delete a few more, for
  // spaces at the ends of rows the screen doesn't show (past the input's end, the rule or footer, it does nothing).
  // The longer of the text and what shows: a fold can be longer than what it holds.
  const keys = text === screen ? text.length + blankAfter : Math.max(text.length, screen.length);
  return { text, clear: DELETE.repeat(keys + lines.length) + BACKSPACE.repeat(keys) };
}

/**
 * What the agent's input line holds, as the screen shows it (a picture as "[Image #1]"); null when there's nothing
 * typed in it, it can't be read whole, or the agent shows a list of its own.
 * @param {any} term xterm's Terminal
 */
export const inputLine = term => readInput(term)?.screen ?? null;

/**
 * Whether the agent shows its input line now, empty or not (inputLine is null for an empty one too).
 * @param {any} term xterm's Terminal
 */
export function inputShown(term) {
  const area = inputArea(term);
  return !!area && area.end >= term.buffer.active.cursorY;
}

/**
 * The input line as inputLine reads it, when it fits on one row: only then are its steps known for keys that delete or
 * move in it (pictureline.js), as where a wrapped one breaks (a space, a new line or none) is a guess.
 * @param {any} term xterm's Terminal
 */
export function inputRow(term) {
  const typed = readInput(term);
  return typed?.lines.length === 1 ? typed.screen : null;
}

/**
 * The input line's text as the screen shows it, its rows (blank ones at its end left out) and how many those were;
 * null as for inputLine.
 * @param {any} term xterm's Terminal
 * @returns {{ screen: string, lines: string[], blankAfter: number } | null}
 */
function readInput(term) {
  const area = inputArea(term);
  if (!area || area.end < term.buffer.active.cursorY || area.dim) return null;
  const { mark, lines } = area;
  let blankAfter = 0;
  while (lines.length && !lines[lines.length - 1]) {
    lines.pop();
    blankAfter++;
  }
  const screen = joinRows(lines, term.cols - mark);
  return screen.trim() ? { screen, lines, blankAfter } : null;
}

/** Claude Code's hint in an empty input line, which Right arrow doesn't take: not a prompt it suggests. */
const TRY_HINT = /^Try ".*"$/;
/** A run of whitespace, one space in a suggestion. */
const SPACES = /\s+/g;

/**
 * The prompt the agent suggests in its empty input line (Claude Code's guess at what's next, drawn dim, which Right
 * arrow takes); null when there's none, when the line holds what the user typed, or when it shows a list of its own.
 * @param {any} term xterm's Terminal
 */
export function suggestedPrompt(term) {
  const area = inputArea(term);
  if (!area || area.end < term.buffer.active.cursorY || !area.dim) return null;
  // One line: a row that looks short (wide characters take two columns) still runs on into the next.
  const text = area.lines.filter(line => line).join(' ').replace(SPACES, ' ').trim();
  return text && !TRY_HINT.test(text) ? text : null;
}

/**
 * The agent's input line on the screen: its rows (from its top row to its end, -1 if that doesn't show), how many
 * columns its mark takes, its rows' text without the mark or the indent under it, and whether it shows dim text (the
 * hint or suggestion of an empty one); null when there's none or the agent shows a list of its own.
 * @param {any} term xterm's Terminal
 * @returns {{ top: number, end: number, mark: number, lines: string[], dim: boolean } | null}
 */
function inputArea(term) {
  const rows = screenRows(term);
  if (readMenu(rows)) return null;
  const top = inputTop(rows, term.buffer.active.cursorY);
  if (top < 0) return null;
  const mark = /** @type {RegExpExecArray} */ (MARK_AND_SPACE.exec(rows[top]))[0].length;
  const end = inputEnd(rows, top);
  const lines = rows.slice(top, end + 1).map((row, i) => (i ? row.replace(new RegExp(`^ {0,${mark}}`), '') : row.slice(mark)).trimEnd());
  return { top, end, mark, lines, dim: showsHint(term, rows[top], top, mark) };
}

/**
 * Whether the input's first row shows the hint of an empty one ('Try "how does it work?"'): both agents draw it dim,
 * and what's typed plain, wherever the caret is. A picture pasted in ("[Image #1]"), which Claude Code may draw dim
 * too, is never a hint.
 * @param {any} term xterm's Terminal
 * @param {string} row the input's first row
 * @param {number} top its row on the screen
 * @param {number} mark how many columns its mark takes
 */
function showsHint(term, row, top, mark) {
  const x = row.slice(mark).search(/\S/);
  if (x < 0 || PICTURE_START.test(row.slice(mark + x))) return false;
  const buffer = term.buffer.active;
  return !!buffer.getLine(buffer.baseY + top)?.getCell(mark + x)?.isDim();
}

/**
 * The row the input line starts on, at or above the cursor: its mark, with a rule or a blank row above it; -1 if none.
 * @param {string[]} rows
 * @param {number} cursor
 */
function inputTop(rows, cursor) {
  for (let y = Math.min(cursor, rows.length - 1); y >= 0; y--) {
    if (MARK_AND_SPACE.test(rows[y]) && (y === 0 || !rows[y - 1].trim() || isInputRule(rows[y - 1]))) return y;
  }
  return -1;
}

/**
 * The input's last row: the one above the rule under it (Claude Code), or else above the blank row over the footer at
 * the screen's bottom (Codex); -1 if neither shows.
 * @param {string[]} rows
 * @param {number} top
 */
function inputEnd(rows, top) {
  for (let y = top + 1; y < rows.length; y++) if (isInputRule(rows[y])) return y - 1;
  let last = rows.length - 1;
  while (last > top && !rows[last].trim()) last--;
  for (let y = last - 1; y > top; y--) if (!rows[y].trim()) return y - 1;
  return -1;
}

/**
 * The input's rows as its text: a row the agent wrapped (the next one's first word wouldn't have fitted on it) runs
 * on into the next, any other ends a line.
 * @param {string[]} lines
 * @param {number} width the columns the input's text has
 */
function joinRows(lines, width) {
  return lines.reduce((text, line, i) => {
    if (!i) return line;
    const before = lines[i - 1];
    const word = line.split(' ')[0].length;
    if (before.length + 1 + word <= width) return `${text}\n${line}`;
    return `${text}${before.length >= width ? '' : ' '}${line}`;
  }, '');
}

/** The terminal's clip while the view covers all of it. */
const COVERED = 'inset(100% 0 0 0)';

/**
 * Hides the terminal's rows the view covers: over a picture or a see-through window the view draws no colour of its
 * own, and the terminal's text would show through it.
 * @param {HTMLElement | undefined} terminal xterm's element
 * @param {HTMLElement} body the pane's body
 * @param {number | null} covers how much of the body, from its top, the view covers (above the drawer, in pixels;
 *   Infinity for all of it), or null while the view is hidden
 */
export function coverTerminal(terminal, body, covers) {
  if (!terminal) return;
  if (covers === null) {
    terminal.style.clipPath = '';
    return;
  }
  const top = covers - (terminal.getBoundingClientRect().top - body.getBoundingClientRect().top);
  terminal.style.clipPath = covers === Infinity ? COVERED : `inset(${Math.max(0, top)}px 0 0 0)`;
}
