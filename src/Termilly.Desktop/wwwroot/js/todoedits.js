// @ts-check
// Whether a To do task's page has something to save: its title and description as typed, against the task as it was when
// editing began. js/todopage.js enables its Save button by it.

/**
 * A task's words as they're saved.
 * @typedef {{ text: string, details: string }} TaskWords
 */

/** A title as it's saved: on one line. @param {string} text */
export const oneLine = text => text.replace(/\s*\n\s*/g, ' ').trim();

/**
 * A task's words as they're saved, so spaces around them are no change.
 * @param {string} text
 * @param {string | undefined} details
 * @returns {TaskWords}
 */
export const wordsOf = (text, details) => ({ text: oneLine(text), details: (details ?? '').trim() });

/**
 * Whether Save has something to save: a task just made always, an existing one when what's typed differs from what it was.
 * @param {{ isNew: boolean, from: TaskWords, typed: TaskWords }} edit
 */
export const canSave = ({ isNew, from, typed }) => isNew || from.text !== typed.text || from.details !== typed.details;
