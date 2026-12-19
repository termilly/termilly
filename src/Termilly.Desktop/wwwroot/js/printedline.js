// @ts-check
// Search's jump from a line a terminal printed to the same line in an agent's view (js/palette.js, js/compact.js): the
// agent's screen puts marks before its lines (● for a step, ⎿ for its result, list dashes, … where it cut a path short)
// and wraps them at the terminal's width, the view doesn't, so a line is matched by its words alone. A line the view
// doesn't have (a step in the Messages view, one older than it keeps) matches nothing, so the terminal is shown instead
// of a line that only shares a word.

/** The marks an agent's screen puts before a line, and a list's dash or number. */
const LEADING_MARKS = /^[\s●○◦•·⎿│└├─>*…–-]+/;
const LIST_NUMBER = /^\d+[.)]\s+/;
/** A step's line, Name(argument): the view shows the argument alone. A name and its bracket touch, words don't. */
const STEP = /^[\w.-]+\((.+)\)$/;
/** A cut-short end. */
const TRAILING_MARKS = /[\s…]+$/;
/** A letter or digit: a line's words end where these do, so "build" isn't found in "rebuild". */
const WORD_CHAR = /^[\p{L}\p{N}_]$/u;
/** Fewer characters than this tell no line apart. */
const MIN_CHARS = 3;

/** A path's slashes, either way (the view may show one the terminal printed with the other). */
const SLASHES = /\\/g;

/** @param {string} s */
const flat = s => s.replace(/\s+/g, ' ').trim().toLowerCase().replace(SLASHES, '/');

/**
 * What a printed line says, as compared: without the screen's marks, its spaces as one, in lower case.
 * @param {string} line
 */
export function printedText(line) {
  const text = flat(line).replace(LEADING_MARKS, '').replace(LIST_NUMBER, '').replace(TRAILING_MARKS, '');
  return STEP.exec(text)?.[1] ?? text;
}

/**
 * Whether a view's line has a printed line's words (printedText) in it, as whole words.
 * @param {string} shown the view line's text
 * @param {string} printed printedText of the terminal's line
 */
export function sameLine(shown, printed) {
  if (printed.length < MIN_CHARS) return false;
  const text = flat(shown);
  for (let at = text.indexOf(printed); at >= 0; at = text.indexOf(printed, at + 1)) {
    if (!WORD_CHAR.test(text[at - 1] ?? '') && !WORD_CHAR.test(text[at + printed.length] ?? '')) return true;
  }
  return false;
}

/**
 * Whether a terminal's line is another copy of a printed one (an agent drawing its screen again prints its lines once
 * more): it says the same, no more.
 * @param {string} other printedText of the other line
 * @param {string} printed
 */
export const isCopy = (other, printed) => other === printed;

/**
 * The view's line for a printed one: of those that say just that, or else of those with its words (a step's path is in
 * later commands too), the one as far from the newest as the terminal printed
 * copies after it, or the oldest when the terminal has more (an agent draws its screen again, printing its lines once
 * more). Undefined when the view has none.
 * @template T
 * @param {T[]} lines the view's, oldest first
 * @param {string} printed printedText of the terminal's line
 * @param {number} newer how many copies of it the terminal printed after it (isCopy)
 * @param {(line: T) => string} [textOf]
 * @returns {T | undefined}
 */
export function pickSame(lines, printed, newer, textOf = line => String(line)) {
  const exact = lines.filter(line => flat(textOf(line)) === printed);
  const hits = exact.length ? exact : lines.filter(line => sameLine(textOf(line), printed));
  return hits[Math.max(0, hits.length - 1 - newer)];
}
