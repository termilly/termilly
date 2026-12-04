// @ts-check
// A finished agent's row in the notification center (js/inboxpanel.js): a click shows what it said as it finished (its
// last reply) in a dialog (js/inboxpreview.js showFinished), with a way to its terminal while that's still open. A
// run's finish opens its Summary instead (js/teaminbox.js).

import { escapeHtml } from './ui.js';
import { markdownHtml } from './markdown.js';

/** The dialog's class (inbox.css styles it). */
export const FINISHED_DIALOG = 'inbox-finished';
/** The button that goes to the terminal. */
const GO = 'Go to terminal';

/**
 * The dialog's insides: who finished, what it said, and Go to terminal when there's one to go to.
 * @param {string} name
 * @param {string} text
 * @param {boolean} canGo
 */
export function finishedHtml(name, text, canGo) {
  // Go to terminal has the focus when there's one, so Enter takes the user there; on Close, Enter closes.
  const go = canGo ? `<button class="btn primary" data-ok autofocus>${GO}</button>` : '';
  return `<h3>${escapeHtml(name)} finished</h3>
    <div class="gh-md inbox-finished-text">${markdownHtml(text)}</div>
    <div class="dialog-actions"><button class="btn" data-cancel${canGo ? '' : ' autofocus'}>Close</button>${go}</div>`;
}
