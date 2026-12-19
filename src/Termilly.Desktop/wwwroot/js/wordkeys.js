// @ts-check
// Ctrl+Left/Right in a text box on macOS: a word at a time, with Shift selecting it, as on Windows and Linux and as
// in a terminal (keyselect.js). macOS has Option for it and gives Ctrl+arrows to the line's ends. Rules only, no page.

const KEY = Object.freeze({ left: 'ArrowLeft', right: 'ArrowRight' });
const BACKWARD = 'backward';
const FORWARD = 'forward';
const SPACE = /\s/;
const WORD_CHAR = /[\p{L}\p{N}_]/u;
/** What a character is, for where a word ends: a run of one kind is a word, spaces are between them. */
const KIND = Object.freeze({ space: 0, word: 1, mark: 2 });

/**
 * @typedef {{ key: string, ctrlKey: boolean, shiftKey: boolean, altKey: boolean, metaKey?: boolean }} KeyLike
 * @typedef {{ dir: -1 | 1, select: boolean }} WordStep
 * @typedef {{ start: number, end: number, direction: string }} Selection a text box's: its ends, and which one moves
 */

/**
 * The word step a key asks for, or null when the key isn't Ctrl+Left/Right (with or without Shift).
 * @param {KeyLike} e
 * @returns {WordStep | null}
 */
export function wordStep(e) {
  if (!e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.key !== KEY.left && e.key !== KEY.right) return null;
  return { dir: e.key === KEY.left ? -1 : 1, select: e.shiftKey };
}

/** @param {string} ch */
const kindOf = ch => (SPACE.test(ch) ? KIND.space : WORD_CHAR.test(ch) ? KIND.word : KIND.mark);

/**
 * Where the caret goes from `pos`: right to the next word's start, left to the start of the word it's in or after.
 * @param {string} text
 * @param {number} pos
 * @param {-1 | 1} dir
 */
export function wordEdge(text, pos, dir) {
  const chars = Array.from(text); // by character: a pair of surrogates is one
  let i = Array.from(text.slice(0, pos)).length;
  if (dir > 0) {
    const kind = i < chars.length ? kindOf(chars[i]) : KIND.space;
    while (kind !== KIND.space && i < chars.length && kindOf(chars[i]) === kind) i++;
    while (i < chars.length && kindOf(chars[i]) === KIND.space) i++;
  } else {
    while (i > 0 && kindOf(chars[i - 1]) === KIND.space) i--;
    const kind = i > 0 ? kindOf(chars[i - 1]) : KIND.space;
    while (i > 0 && kindOf(chars[i - 1]) === kind) i--;
  }
  return chars.slice(0, i).join('').length;
}

/**
 * A text box's selection after a word step: the caret a word on, or the selection's moving end with Shift.
 * @param {string} text
 * @param {Selection} selection
 * @param {WordStep} step
 * @returns {Selection}
 */
export function wordMove(text, { start, end, direction }, { dir, select }) {
  const backward = direction === BACKWARD;
  const focus = wordEdge(text, backward ? start : end, dir);
  if (!select) return { start: focus, end: focus, direction: FORWARD };
  const anchor = backward ? end : start;
  return { start: Math.min(anchor, focus), end: Math.max(anchor, focus), direction: focus < anchor ? BACKWARD : FORWARD };
}
