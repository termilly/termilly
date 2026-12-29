// @ts-check
// The Notepad's pages of files (js/notepad.js): which page has a file, what is saved of it, and reading it again. Rules
// only: no page.

import { sameFolder } from './worktreeplacerules.js';

/** @typedef {import('./store.js').NotepadPage} NotepadPage */

export const LF = '\n';
export const CRLF = '\r\n';

/** The page that has a file, however its path is written. @param {NotepadPage[]} pages @param {string} path */
export const pageOfFile = (pages, path) => pages.find(page => sameFolder(page.path, path)) ?? null;

/** Whether a page opened from or saved to a file differs from it. @param {NotepadPage} page */
export const unsaved = page => !!page.path && page.text !== page.saved;

/** What a page has of a file's text. @param {string} text */
export const asSaved = text => {
  const saved = text.replaceAll(CRLF, LF);
  return { text: saved, saved, crlf: text.includes(CRLF) };
};

/**
 * Gives a page what its file has now: an agent may have written it since. One with changes that aren't saved keeps them.
 * @param {NotepadPage} page
 * @param {string} text the file's
 * @returns {boolean} whether its text changed
 */
export function readAgain(page, text) {
  const now = asSaved(text);
  if (unsaved(page)) return false;
  const changed = page.text !== now.text;
  Object.assign(page, now);
  return changed;
}

/** The caret to the start of a line, counted from 1; the last one's when there are fewer. @param {NotepadPage} page @param {number} line */
export function putCaretOn(page, line) {
  const before = page.text.split(LF).slice(0, -1).slice(0, Math.max(0, line - 1));
  page.caret = page.caretEnd = before.reduce((at, text) => at + text.length + LF.length, 0);
}
