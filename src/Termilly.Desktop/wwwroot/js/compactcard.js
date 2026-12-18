// @ts-check
// The question an agent waits on, read off its screen for the compact view's card (js/compact.js): Claude Code's
// permission prompts, its questions (AskUserQuestion) and plan approval, and Codex's approvals all draw a question
// and numbered choices, and a choice's number picks it. The card shows the question, what it's about (the command,
// the plan) and a button per choice that presses that number, and Preview shows all the prompt says. Pure: screen
// lines in, a menu out; a menu in, HTML out.

import { escapeHtml, ICONS } from './ui.js';

/**
 * A choice: "  2. Yes, and don't ask again", with the pointer on the one picked now ("> 1. Yes", "› 1. Yes"), or an
 * arrow where a long list scrolls ("↓ 2. Spaces").
 */
const CHOICE = /^\s*(?:[>❯›↑↓]\s*)*(\d)\.\s+(.+?)\s*$/;
/** The pointer on the choice picked now. */
const POINTER = /^\s*(?:[↑↓]\s*)?[>❯›]/;
/**
 * A rule across the screen: the top of the agent's prompt area, or a line around Claude Code's input. Claude Code
 * writes a named session's name into the rule over its input ("──────── my-session ─"): a rule still.
 */
const RULE = /^([─━]+)(?:\s+\S.*?\s+([─━]+))?$/;
/** The fewest rule characters a rule has, its name aside: fewer is a line of text. */
const RULE_MIN = 8;

/**
 * Whether a row of the screen is a rule (see RULE): a plain one wherever it starts, one with a name only from the
 * screen's left edge, as Claude Code draws it (an indented "──── section ────" is a command's text).
 * @param {string} row
 */
export function isRule(row) {
  const rule = RULE.exec(row.trim());
  if (!rule || rule[1].length + (rule[2]?.length ?? 0) < RULE_MIN) return false;
  return rule[2] === undefined || row.startsWith(rule[1]);
}
/** A dashed rule inside the prompt (around a command): left out of the card. */
const DASHES = /^[╌┄┈-]{8,}$/;
/** Lines that only say how to use the menu, after its choices. */
const HINT = /^(?:Esc to |Press enter|Enter to |\(?esc\)?|Tab to )/i;
/**
 * Box sides some prompts are drawn in (Claude Code puts one before each line of a command), indented or not. Not "|":
 * a command's line can end in one.
 */
const BOX = /^\s*[│┃]\s?|\s?[│┃]$/g;
/** This many blank lines in a row end the prompt's area. */
const GAP = 2;
/** At most this many lines say what the question is about (a long plan is cut; the terminal has it all). */
const MAX_CONTEXT = 12;
/** A menu's key is a 32-bit FNV-1a hash of what it says (and its length), written in base 36. */
/** The words before Claude Code's countdown to blocking a request by itself (auto mode), its time after them: "in 1:13". */
export const BLOCK_COUNTDOWN = 'Claude Code will automatically block this request in ';
/**
 * The countdown's time, which ticks each second: not part of which question it is. Read in the key's text, where the
 * terminal may have wrapped any of its words onto the next row (rows are kept apart there as ","). Only after all its
 * words: a command may say "request in 1:12" itself.
 */
const TICKING = new RegExp(`(?<=${BLOCK_COUNTDOWN.trim().split(' ').join('(?: |",")')}(?: |","))\\d+:\\d{2}`, 'g');
const HASH_SEED = 0x811c9dc5;
const HASH_PRIME = 0x01000193;
const HASH_BASE = 36;
/**
 * Claude Code's row under a question's choices where the user types an answer of their own ("Type something else";
 * "Type something." before 2.1.345), word for word: a choice that only starts so ("Type something manually") is one.
 * Its number moves there and the words typed take its place; Enter sends them.
 */
const TYPED_ROW = /^Type something(?: else)?\.?$/i;
/** What the card's box for a typed answer says while it's empty. */
const TYPED_PLACEHOLDER = 'Type something else';
/** Indented at least this much under a choice, a line belongs to it (a description, or its wrapped words). */
const UNDER_CHOICE = 3;
/** A box before a choice of a question with several picks ("[ ] Chat above", "[✔] Chat above"): a blank one is not ticked. */
const CHECKBOX = /^\[(.)\]\s+(.+)$/;
/**
 * The row under a question with several picks that goes on: to the next question ("Next"), or sends the answers of
 * the only one ("Submit"). The pointer may be on it.
 */
const STEP_ROW = /^\s*(?:[>❯›]\s*)?(Next|Submit)$/;

/**
 * @typedef {{ key: string, label: string, detail: string, picked: boolean, checked?: boolean }} MenuChoice
 *   checked: its box is ticked, in a question with several picks
 * @typedef {{ title: string, context: string[], choices: MenuChoice[], whole?: string | null, start?: number, prompt?: string[], cut?: boolean, shortened?: boolean, blocked?: boolean, asked?: number, typed?: string, typedText?: string, typedChecked?: boolean, multi?: boolean, step?: string, stepPointed?: boolean, form?: boolean, pointer?: string }} Menu
 *   whole: everything the prompt says, from where it starts (not cut for showing), which tells it from another; null
 *   when its start is off the lines read (keyedByWhatShows gives it one); start: the row of the screen the prompt
 *   starts on, -1 when that's off the screen; prompt: its lines above the choices as drawn, uncut, for its preview;
 *   cut: its start is lost, so prompt has only what shows; shortened: the agent drew it with lines left out; asked:
 *   which of the agent's questions it is, when known; typed: the key of its row where an answer is typed (TYPED_ROW);
 *   multi: a question with several picks, whose keys tick boxes; step: the words of its row that goes on (STEP_ROW);
 *   stepPointed: the pointer is on that row; typedText, typedChecked: the words in the row for a typed answer of a
 *   question with several picks, and its box ticked or not; form: Copilot's question with choices,
 *   which has no numbers; pointer: the key of the row its pointer is on
 */

/** What starts a prompt above its choices: Claude Code's rule, Codex's gap of blank lines, or either (a rule first). */
export const PROMPT_START = Object.freeze({ either: 'either', rule: 'rule', gap: 'gap' });

/**
 * A line as text, without the box it may be drawn in.
 * @param {string} line
 */
const clean = line => line.replace(BOX, '').trimEnd();

/**
 * What a choice says, to tell one menu from another: its key, words and description, and its box ticked or not where
 * it has one.
 * @param {MenuChoice} c
 */
const choiceSays = c => (c.checked === undefined ? [c.key, c.label, c.detail] : [c.key, c.label, c.detail, c.checked]);

/**
 * The menu at the bottom of a screen, or null when there's none: the last run of choices numbered from 1 with the
 * agent's pointer on one of them, what they say (a choice's own wrapped words and description under it), and the
 * question above them. The lines may start above the screen (the terminal's scrollback), so a prompt taller than
 * the screen is read whole; its choices must reach the screen (the first ones may have scrolled above it). Up there,
 * the agent's own kind of start is looked for (an earlier rule in the conversation isn't a Codex prompt's start).
 * @param {string[]} lines the lines, top to bottom: the screen's, or some above it and then the screen's
 * @param {{ screenTop?: number, startsAt?: string }} [where] screenTop: the first line that is on the screen;
 *   startsAt: a PROMPT_START
 * @returns {Menu | null}
 */
export function readMenu(lines, { screenTop = 0, startsAt = PROMPT_START.either } = {}) {
  const rows = lines.map(clean);
  const first = lastFirstChoice(rows);
  if (first < 0) return null;
  const { choices, end, step } = choicesFrom(rows, first);
  // A menu left in the scrollback isn't the one on the screen.
  if (end < screenTop) return null;
  // A menu the agent waits on has its pointer on one choice (or on the row that goes on); a numbered list in its words has none.
  if (choices.length < 2 || !(choices.some(c => c.picked) || step?.pointed)) return null;
  // A Codex approval is known by its title; without it (cut off, or one this doesn't know) its start isn't known.
  const codex = startsAt === PROMPT_START.gap ? codexHeader(rows, first) : null;
  const { title, context } = codex ? { title: codex.title, context: bodyAbove(rows, codex.end, first) } : questionAbove(rows, first);
  const start = codex ? codex.start : promptStart(rows, first, startsAt);
  const whole = start < 0 ? null : JSON.stringify([rows.slice(start, first).map(r => r.trim()), choices.map(choiceSays)]);
  const prompt = dedent(rows.slice(Math.max(start, 0), first));
  const multi = choices.every(c => CHECKBOX.test(c.label));
  const typed = multi ? undefined : choices.find(c => TYPED_ROW.test(c.label))?.key;
  const picks = multi ? multiParts(choices, step) : { choices: choices.filter(c => c.key !== typed), ...(typed ? { typed } : {}) };
  return { title, context, ...picks, whole, start: start < screenTop ? -1 : start - screenTop, prompt, shortened: prompt.some(line => SHORTENED.test(line.trim())) };
}

/**
 * A question with several picks: its choices without their boxes, each ticked or not, its row for a typed answer while
 * it has no words (with words it reads as a choice; the session file tells it apart, compactaskmenu.js), and its row
 * that goes on.
 * @param {MenuChoice[]} choices
 * @param {{ words: string, pointed: boolean } | null} step
 * @returns {{ choices: MenuChoice[], multi: true, typed?: string, typedChecked?: boolean, step?: string, stepPointed?: boolean }}
 */
function multiParts(choices, step) {
  const boxed = choices.map(c => {
    const [, mark, label] = /** @type {RegExpExecArray} */ (CHECKBOX.exec(c.label));
    return { ...c, label, checked: mark !== ' ' };
  });
  const typed = boxed.find(c => TYPED_ROW.test(c.label));
  return { choices: boxed.filter(c => c !== typed), multi: true, ...(typed ? { typed: typed.key, typedChecked: !!typed.checked } : {}),
    ...(step ? { step: step.words, stepPointed: step.pointed } : {}) };
}

/**
 * Whether the screen shows the agent's pointer on a question's row that goes on (Next, Submit): also where the rest of
 * its menu has scrolled out of sight, in a short terminal.
 * @param {string[]} rows
 */
export const stepPointedIn = rows => rows.some(row => POINTER.test(clean(row)) && STEP_ROW.test(clean(row)));

/**
 * Whether pressing a choice's key answers the menu's question: not in a question with several picks, where it ticks
 * a box and the question waits for its Next or Submit row.
 * @param {Menu} menu
 */
export const picksAnswer = menu => !menu.multi;

/**
 * The line the last menu's first choice ("1.") is on, without the box it may be drawn in; -1 when there's none.
 * @param {string[]} lines
 */
export const firstChoiceLine = lines => lastFirstChoice(lines.map(clean));

/** The line Codex draws for the rows it left out of a prompt too tall for its terminal ("[… 12 lines] ctrl+a view all"). */
const SHORTENED = /^\[… \d+ lines?\]/;

/**
 * Lines without the blank ones at either end, and without the indent they all share.
 * @param {string[]} lines
 */
export function dedent(lines) {
  const from = lines.findIndex(line => line.trim());
  if (from < 0) return [];
  const kept = lines.slice(from, lines.findLastIndex(line => line.trim()) + 1);
  const indent = Math.min(...kept.filter(line => line.trim()).map(line => line.length - line.trimStart().length));
  return kept.map(line => line.slice(indent));
}

/**
 * A menu whose start is off the lines read, keyed by what shows of it and by what the agent said it asks about (its
 * hook's tool and target), so a prompt taller than the screen still gets its buttons; which question it is (asked)
 * keeps a card left over from an earlier one off the next one that looks the same.
 * @param {Menu} menu
 * @param {Array<string | null | undefined>} about
 * @returns {Menu}
 */
export function keyedByWhatShows(menu, about) {
  if (menu.whole !== null) return menu;
  return { ...menu, cut: true, whole: JSON.stringify([about, menu.prompt ?? menu.context, menu.choices.map(choiceSays)]) };
}

/** The preview's first line for a prompt whose start wasn't found (further up, or no longer in the terminal). */
const CUT_NOTE = '(The start of this prompt could not be found.)';
/** The preview's first line for a prompt the agent drew with lines left out. */
const SHORTENED_NOTE = '(The agent left lines out of this prompt. Its terminal can show them all.)';

/**
 * All the menu says, for its preview: the prompt as drawn (the command, the diff), else its question and what it's
 * about (a plan, from its file); first, what it lacks.
 * @param {Menu} menu
 */
export function previewLines(menu) {
  const lines = menu.prompt?.length ? menu.prompt : [menu.title, ...(menu.context.length ? ['', ...menu.context] : [])];
  const notes = previewNotes(menu);
  return notes.length ? [...notes, '', ...lines] : lines;
}

/**
 * What the menu's prompt lacks, said first in its preview: its start, or lines the agent left out.
 * @param {Menu} menu
 */
export const previewNotes = menu => [...(menu.cut ? [CUT_NOTE] : []), ...(menu.shortened ? [SHORTENED_NOTE] : [])];

/**
 * Where the prompt above a menu starts: the line after its rule (Claude Code draws one; blank lines inside the
 * prompt, in a command, don't end it), or else after its gap of blank lines (Codex draws no rule), or only the kind
 * asked for (a Codex approval's is its title, codexHeader); -1 when there's none in the lines.
 * @param {string[]} rows
 * @param {number} first
 * @param {string} startsAt a PROMPT_START
 */
function promptStart(rows, first, startsAt) {
  for (let i = first - 1; i >= 0 && startsAt !== PROMPT_START.gap; i--) {
    if (isRule(rows[i])) return i + 1;
  }
  return startsAt === PROMPT_START.either ? nearestGap(rows, first) : -1;
}

/**
 * The line after the nearest gap of blank lines above the choices; -1 for none.
 * @param {string[]} rows
 * @param {number} first
 */
function nearestGap(rows, first) {
  let blanks = 0;
  for (let i = first - 1; i >= 0; i--) {
    blanks = rows[i].trim() ? 0 : blanks + 1;
    if (blanks === GAP) return i + 1;
  }
  return -1;
}

/**
 * The titles Codex (0.167: approval_overlay.rs, mcp_tool_call.rs) gives its approvals, word for word once a wrapped
 * one's rows are joined: running a command, typing into a terminal, permissions, edits, network access, an MCP tool,
 * an MCP server asking, an app's tool ("Allow Codex to use Termilly?", under a "Field 1/1" line).
 */
const CODEX_TITLE = new RegExp('^(?:Would you like to (?:run the following command|make the following edits|grant these permissions'
  + '|send input to the existing terminal|send input to terminal \\S+)\\?|Do you want to approve network access to ".+"\\?'
  + '|Allow the .+ MCP server to run tool ".+"\\?|Allow Codex to use .+\\?|.+ needs your approval\\.)$');

/** The "Field 1/1" line Codex draws over an app's question: which of its questions this is, not part of the title. */
const FIELD_STEP = /^Field \d+\/\d+$/;

/** A line that starts indented. */
const INDENTED = /^\s/;

/**
 * A Codex approval's title above its choices: where it starts, the line after it, and what it says; null when it
 * isn't there. Codex draws the title (wrapped over rows when long) and a blank line, then what it's about (a command
 * may have blank lines of its own). It indents all of an approval and starts its conversation at the margin ("• Ran",
 * "› a prompt"), where the search stops. Two titles there can't be told apart: none is taken.
 * @param {string[]} rows
 * @param {number} first
 * @returns {{ start: number, end: number, title: string } | null}
 */
function codexHeader(rows, first) {
  /** @type {Array<{ start: number, end: number, title: string }>} */
  const found = [];
  let bottom = first;
  for (let i = first - 1; i >= -1; i--) {
    const row = i < 0 ? '' : rows[i];
    const margin = !!row.trim() && !INDENTED.test(row);
    if (row.trim() && !margin) continue;
    // A blank line, the margin or the top: the paragraph below it is whole.
    const lines = rows.slice(i + 1, bottom).map(line => line.trim()).filter(line => !FIELD_STEP.test(line));
    const title = lines.join(' ');
    if (lines.length && CODEX_TITLE.test(title)) found.push({ start: i + 1, end: bottom, title });
    if (margin) break;
    bottom = i;
  }
  return found.length === 1 ? found[0] : null;
}

/**
 * What a Codex approval is about, under its title: its lines with words in them, the last ones the card has room for.
 * @param {string[]} rows
 * @param {number} from
 * @param {number} first
 */
const bodyAbove = (rows, from, first) => rows.slice(from, first).map(row => row.trim()).filter(text => text && !DASHES.test(text)).slice(-MAX_CONTEXT);

/** Where Codex shows the command an approval would run: "$ " and the command, wrapped over the rows under it. */
const COMMAND_MARK = '$ ';

/**
 * The Codex approval at the bottom of the screen, known by its title, and the command it would run when it fits on its
 * row; null when there's none. A wrapped command is null: where it broke (mid-word or at a space) can't be told, and
 * the command is shown as exactly what will run.
 * @param {string[]} lines the screen's lines, top to bottom
 * @returns {{ menu: Menu, command: string | null } | null}
 */
export function codexApproval(lines) {
  const menu = readMenu(lines, { startsAt: PROMPT_START.gap });
  if (!menu || !CODEX_TITLE.test(menu.title)) return null;
  const rows = (menu.prompt ?? []).map(row => row.trim());
  const at = rows.findIndex(row => row.startsWith(COMMAND_MARK));
  const whole = at >= 0 && !rows[at + 1];
  return { menu, command: whole ? rows[at].slice(COMMAND_MARK.length) : null };
}

/** Copilot's line under a dialog too tall to show whole: Enter does nothing until the rest was paged through. */
const COPILOT_UNSEEN = /more lines? below.*to view before approving/;

/**
 * Read Copilot's active selector independently of hook state or question
 * wording. Nested frames hold commands, paths or previews.
 * @param {string[]} lines
 * @returns {Menu | null}
 */
export function copilotMenu(lines) {
  const bottom = lines.findLastIndex(line => line.trim());
  if (bottom < 0 || !/^╰─+╯$/.test(lines[bottom].trim())) return null;
  const start = lines.findLastIndex(line => /^╭─+╮$/.test(line.trim()));
  if (start < 0) return null;
  const panel = lines.slice(start + 1, bottom).filter(line => line.trim());
  if (!panel.every(line => /^│.*│$/.test(line.trim()))) return null;
  const rows = panel.map(line => clean(line.trim())).filter(row => row.trim());
  const footer = rows.findLastIndex(row => /↑\/↓\s+to navigate/i.test(row));
  if (footer < 0 || !/enter to select\s+·\s+esc to cancel$/i.test(rows.slice(footer).join(' ').trim())) return null;
  const before = rows.slice(0, footer);
  const first = before.findLastIndex(row => CHOICE.exec(row)?.[1] === '1');
  if (first < 1) return null;
  const content = [...before.slice(0, first), ...wrappedJoined(before.slice(first))];
  const { choices, end } = choicesFrom(content, first);
  if (end !== content.length - 1 || choices.filter(choice => choice.picked).length !== 1 ||
      choices.some((choice, i) => Number(choice.key) !== i + 1)) return null;
  // A narrow terminal wraps the title: it's every row down to the rule Copilot draws under it.
  const rule = content.slice(0, first).findIndex(row => /^─+$/.test(row.trim()));
  const titleRows = rule > 0 ? rule : 1;
  const title = content.slice(0, titleRows).map(row => row.trim()).join(' ');
  const context = content.slice(titleRows, first).map(row => clean(row).trim())
    .filter(row => row && !/^[╭╮╰╯─]+$/.test(row));
  // Copilot takes no answer while part of what it asks is out of sight: it says so under what shows.
  const blocked = content.some(row => COPILOT_UNSEEN.test(row));
  return { title, context, prompt: context, choices, start, ...(blocked ? { blocked } : {}) };
}

/**
 * Copilot's choices with a label too long for its row joined back up: it wraps one at the choices' own indent
 * ("  (D:\Development\termilly)" under "  2. Yes, and don't ask again"), where a line under a choice would be indented
 * further (UNDER_CHOICE), so the row would end the list.
 * @param {string[]} rows the choices' rows, the first choice first
 */
function wrappedJoined(rows) {
  /** @type {string[]} */
  const joined = [];
  for (const row of rows) {
    const wraps = joined.length && !CHOICE.test(row) && row.length - row.trimStart().length < UNDER_CHOICE;
    if (wraps) joined[joined.length - 1] += ` ${row.trim()}`;
    else joined.push(row);
  }
  return joined;
}

/**
 * Where the last "1." that starts a menu is.
 * @param {string[]} rows
 */
function lastFirstChoice(rows) {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (CHOICE.exec(rows[i])?.[1] === '1') return i;
  }
  return -1;
}

/**
 * The choices from the first one down: each with a higher number (a long list scrolled out of sight leaves a gap),
 * and under each the lines indented beneath it. Blank lines and rules between choices are passed over (Claude Code
 * draws "Chat about this" under a rule); the menu ends at a hint, or at anything that isn't a choice after them.
 * @param {string[]} rows
 * @param {number} first
 * @returns {{ choices: MenuChoice[], end: number, step: { words: string, pointed: boolean } | null }} end: the last
 *   line they take; step: the row that goes on, under a question with several picks (STEP_ROW), which ends them
 */
function choicesFrom(rows, first) {
  /** @type {MenuChoice[]} */
  const choices = [];
  let end = first;
  for (let i = first; i < rows.length; i++) {
    const row = rows[i];
    const text = row.trim();
    const found = CHOICE.exec(row);
    const last = choices[choices.length - 1];
    const step = last && CHECKBOX.test(last.label) ? STEP_ROW.exec(row.trimEnd()) : null;
    if (step) return { choices, end: i, step: { words: step[1], pointed: POINTER.test(row) } };
    if (found && (!last || Number(found[1]) > Number(last.key))) {
      choices.push({ key: found[1], label: found[2], detail: '', picked: POINTER.test(row) });
      end = i;
    } else if (!text || isRule(text)) {
      if (!nextIsChoice(rows, i + 1, last)) break;
    } else if (HINT.test(text) || !last || row.length - row.trimStart().length < UNDER_CHOICE) {
      break;
    } else {
      last.detail = last.detail ? `${last.detail} ${text}` : text;
      end = i;
    }
  }
  return { choices, end, step: null };
}

/**
 * Whether the next line that isn't blank or a rule is a choice after this one.
 * @param {string[]} rows
 * @param {number} from
 * @param {MenuChoice | undefined} last
 */
function nextIsChoice(rows, from, last) {
  for (let i = from; i < rows.length; i++) {
    const text = rows[i].trim();
    if (!text || isRule(text)) continue;
    const found = CHOICE.exec(rows[i]);
    return !!found && !!last && Number(found[1]) > Number(last.key);
  }
  return false;
}

/**
 * The question above the choices, and what it's about: the prompt's paragraphs up to the rule or gap that starts
 * it. The question is the first that asks one ("Do you want to proceed?", "Would you like to run the following
 * command?"), else the one right above the choices; the rest, line by line, is what it's about.
 * @param {string[]} rows
 * @param {number} first
 */
function questionAbove(rows, first) {
  const near = paragraphsAbove(rows, first);
  // Nothing between the choices and the prompt's start (a prompt drawn in a way this doesn't know): the nearest
  // paragraph above that start, so a card never shows choices with nothing to say what they answer.
  const all = near.all.length ? near.all : paragraphsAbove(rows, skipBlank(rows, near.stop)).all.slice(-1);
  const question = all.find(p => p[p.length - 1].endsWith('?')) ?? all[all.length - 1] ?? [];
  return { title: question.join(' '), context: all.filter(p => p !== question).flat().slice(-MAX_CONTEXT) };
}

/**
 * The paragraphs above a row, up to the prompt's start: the rule (Claude Code) or gap of blank lines (Codex) that
 * starts it, where what's above is the conversation; and the row it stopped at.
 * @param {string[]} rows
 * @param {number} first
 */
function paragraphsAbove(rows, first) {
  /** @type {string[][]} */
  const paragraphs = [[]];
  let blanks = 0;
  let count = 0;
  let i = first - 1;
  for (; i >= 0 && count < MAX_CONTEXT + 1; i--) {
    const row = rows[i].trim();
    blanks = row ? 0 : blanks + 1;
    if (isRule(row) || blanks === GAP) break;
    // A blank line or a dashed rule (around a command) ends a paragraph.
    if (!row || DASHES.test(row)) {
      if (paragraphs[0].length) paragraphs.unshift([]);
    } else {
      paragraphs[0].unshift(row);
      count++;
    }
  }
  return { all: paragraphs.filter(p => p.length), stop: Math.max(0, i) };
}

/**
 * The row just below the first line above `from` with words in it (blank lines and rules skipped), for reading on.
 * @param {string[]} rows
 * @param {number} from
 */
function skipBlank(rows, from) {
  let i = from;
  while (i > 0 && (!rows[i - 1].trim() || isRule(rows[i - 1]))) i--;
  return i;
}

/**
 * The card for a question: the question, what it's about, a button per choice that carries its key and words (to
 * check them again before pressing it), Preview for all the prompt says, and the terminal for what the card can't show.
 * @param {Menu | null} menu
 * @param {string} name the agent's short name, escaped
 * @param {{ open: string, preview: string, allow?: string, deny?: string }} classes the classes of the buttons that show
 *   the terminal and the preview, and of Allow and Deny
 * @param {string} [allowAll] the "Allow all from now on" button, before Preview, for a permission prompt
 * @param {boolean} [permission] a permission prompt: with no menu read off the screen, the card answers it with Allow
 *   and Deny, as the notification center does (the hook knows what it asks)
 */
export function cardHtml(menu, name, classes, allowAll = '', permission = false) {
  if (menu) return menuCardHtml(menu, name, classes, allowAll);
  const answers = permission
    ? `<button class="cv-choice ${classes.allow}">Allow</button>${allowAll}<button class="cv-choice ${classes.deny}">Deny</button>` : allowAll;
  return `<div class="cv-card"><div class="cv-question">${name} needs you</div><div class="cv-choices">${answers}<button class="${classes.open}">Open terminal</button></div></div>`;
}

/**
 * A choice's button: its number and words, and what it says under them.
 * @param {MenuChoice} choice
 */
export const choiceHtml = choice => `<button class="cv-choice${choice.picked ? ' picked' : ''}${choice.checked ? ' checked' : ''}"`
  + `${choice.checked === undefined ? '' : ` aria-pressed="${choice.checked}"`} data-choice="${choice.key}" title="${escapeHtml(choice.detail || choice.label)}">`
  + `<kbd>${choice.key}</kbd>${escapeHtml(choice.label)}${choice.detail ? `<small>${escapeHtml(choice.detail)}</small>` : ''}</button>`;

/**
 * Whether the agent still asks what a Preview showed, so its choice there may be pressed: the very menu, or the same
 * question (the same count of questions asked, the same prompt) whose choice still says the same. A Preview opened while the agent
 * still drew its menu showed only some of its choices; the rest drawn since make it another menu by its key.
 * @param {Menu | null} now the menu the agent waits on now
 * @param {Menu} opened the menu the Preview showed
 * @param {string} key the choice picked there
 */
export function stillAsks(now, opened, key) {
  const is = now?.choices.find(c => c.key === key);
  const was = opened.choices.find(c => c.key === key);
  if (!now || !is || !was) return false;
  if (menuKey(now) === menuKey(opened)) return true;
  return opened.asked !== undefined && now.asked === opened.asked && asking(now) === asking(opened)
    && is.label === was.label && is.detail === was.detail && is.checked === was.checked;
}

/**
 * What a menu asks, without its choices: its question and prompt (one tool call may ask a few questions in a row).
 * @param {Menu} menu
 */
const asking = menu => JSON.stringify([menu.title, menu.prompt ?? menu.context]).replace(TICKING, '');

/**
 * What tells one menu from another: all its prompt says and its choices (not which one the pointer is on, which the
 * user moves with the keys, nor the time left on Claude Code's countdown, which ticks while a Preview is open); empty
 * for one whose start is off the screen. A card's buttons press only while the screen shows the menu with its key.
 * @param {Menu} menu
 */
export function menuKey(menu) {
  if (menu.whole === null) return '';
  // Words typed in a question's own row, and its box, are part of it: a card drawn before them shows other words.
  const typedNow = menu.typedText === undefined && menu.typedChecked === undefined ? [] : [menu.typedText ?? '', !!menu.typedChecked];
  const said = menu.whole ?? JSON.stringify([menu.title, menu.context, menu.choices.map(choiceSays), ...typedNow]);
  // Which question it is, where that's known: the next one may say the same, and a card left over mustn't answer it.
  const steady = said.replace(TICKING, '');
  const text = menu.asked === undefined ? steady : `${menu.asked}#${steady}`;
  let hash = HASH_SEED;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, HASH_PRIME) ^ text.charCodeAt(i)) >>> 0;
  return `${hash.toString(HASH_BASE)}:${text.length}`;
}

/**
 * @param {Menu} menu
 * @param {string} name the agent's short name, escaped
 * @param {{ open: string, preview: string }} classes
 * @param {string} allowAll
 */
function menuCardHtml(menu, name, classes, allowAll) {
  // A plan's blank lines keep its paragraphs apart.
  const context = menu.context.map(line => (line ? `<div>${escapeHtml(line)}</div>` : '<br>')).join('');
  // A menu that can't be told from another gets no buttons, nor a preview (it opens only on a card it can check):
  // the terminal answers it.
  const key = menuKey(menu);
  const choices = key ? menu.choices.map(choiceHtml).join('') : '';
  const typed = key && menu.typed ? typedHtml(menu.typed, { value: menu.typedText, checked: menu.typedChecked }) : '';
  const step = key && menu.step ? `<button class="cv-choice cv-step${menu.stepPointed ? ' picked' : ''}" data-step>${escapeHtml(menu.step)}</button>` : '';
  const preview = key ? `<button class="${classes.preview}" title="All the prompt says">Preview</button>` : '';
  const tools = `${allowAll}${preview}<button class="${classes.open}">Open terminal</button>`;
  return `<div class="cv-card" data-menu="${key}"><div class="cv-question">${menu.title ? escapeHtml(menu.title) : `${name} asks`}</div>`
    + `${context ? `<div class="cv-context">${context}</div>` : ''}<div class="cv-choices">${choices}${step}${tools}</div>${typed}</div>`;
}

/**
 * The box where the user types an answer of their own, like the agent's own row for it: its key, then the words. Also
 * in the Preview dialog (compactpreview.js), whose Enter would close it: Enter here is the box's (data-no-enter).
 * @param {string} key
 * @param {{ value?: string, checked?: boolean }} [now] the words already in the agent's row, and its box ticked (a
 *   question with several picks)
 */
export const typedHtml = (key, { value = '', checked = false } = {}) => `<div class="cv-typed${checked ? ' checked' : ''}" data-no-enter><kbd>${key}</kbd>`
  + `<input class="cv-typed-input" type="text" data-typed="${key}" placeholder="${TYPED_PLACEHOLDER}" spellcheck="false"${value ? ` value="${escapeHtml(value)}"` : ''}>`
  + `<button class="cv-typed-send" title="Send this answer">${ICONS.send}</button></div>`;
