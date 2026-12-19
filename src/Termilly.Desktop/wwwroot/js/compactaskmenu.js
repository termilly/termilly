// @ts-check
// One of Claude Code's questions (AskUserQuestion) as the compact view's card shows it (js/compactcard.js draws it):
// what it asks and its choices from the session file, as the agent asked them, so a short terminal that scrolls its
// list, or a label drawn in a way the screen reader doesn't know, can't change them; and from the screen, when it shows
// this question, only how it stands now: which boxes are ticked, what was typed in its own row, where the pointer is.
// Pure: a question and a menu read off the screen in, a menu out.

/** The row under a question with several picks that sends the answers when it's the only question; else Next. */
const STEP_WORDS = Object.freeze({ submit: 'Submit', next: 'Next' });

/**
 * @typedef {import('./compactcard.js').Menu} Menu
 * @typedef {import('./compactcard.js').MenuChoice} MenuChoice
 */

/**
 * The question as a menu: its choices numbered from 1 in the order it asked them, as its screen numbers them, then its
 * row for a typed answer. With several picks, its boxes and row that goes on, as the screen shows them where it does.
 * @param {import('./protocol.js').CompactQuestion} question
 * @param {{ screen?: Menu | null, only?: boolean }} [now] screen: the menu read off the screen, when it shows this
 *   question; only: it's the call's only question
 * @returns {Menu}
 */
export function questionMenu(question, { screen = null, only = true } = {}) {
  const typed = String(question.options.length + 1);
  /** @type {MenuChoice[]} */
  const choices = question.options.map((o, i) => ({ key: String(i + 1), label: o.label, detail: o.description ?? '', picked: false }));
  const base = { title: question.question, context: [], typed };
  if (!question.multi) return { ...base, choices: choices.map(c => withState(c, screen?.multi ? null : screen)) };
  const shown = screen?.multi ? screen : null;
  return { ...base, ...typedNow(shown, typed), choices: choices.map(c => withState(c, shown)), multi: true,
    step: shown?.step ?? (only ? STEP_WORDS.submit : STEP_WORDS.next), stepPointed: !!shown?.stepPointed };
}

/**
 * A choice with its box and the pointer as the screen shows them; its box unknown (undefined) when it doesn't.
 * @param {MenuChoice} choice
 * @param {Menu | null} shown
 * @returns {MenuChoice}
 */
function withState(choice, shown) {
  const on = shown?.choices.find(c => c.key === choice.key);
  return on ? { ...choice, picked: on.picked, checked: on.checked } : choice;
}

/**
 * The row for a typed answer as the screen shows it: the words in it (the screen reads it as a choice once it has
 * any), and whether its box is ticked.
 * @param {Menu | null} shown
 * @param {string} typed its key
 * @returns {{ typedText?: string, typedChecked?: boolean }}
 */
function typedNow(shown, typed) {
  if (!shown) return {};
  const words = shown.choices.find(c => c.key === typed);
  if (words) return { typedText: words.label, typedChecked: !!words.checked };
  return shown.typed === typed ? { typedChecked: !!shown.typedChecked } : {};
}
