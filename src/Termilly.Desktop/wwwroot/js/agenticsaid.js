// @ts-check
// What an agent said last, under its row in Agentic (js/agenticpane.js): its first sentence, as the notification center
// shows a message (.inbox-detail), and the whole of it on a click.

import { AGENT_STATE } from './constants.js';
import { inOneSentence } from './childsummary.js';
import { markdownHtml, plainWordsHtml, LINK_HREF } from './markdown.js';
import { isOpen, chevron, foldAttributes } from './agenticparts.js';

/** @typedef {import('./agenticparts.js').Shown} Shown */

const saidKey = (/** @type {string} */ id) => `said:${id}`;

/** A worker's report, else its agent's last answer, whole; nothing while it works on the next. @param {Tab} tab */
const saidBy = tab => (tab.agent?.state === AGENT_STATE.working ? null : tab.worker?.report ?? tab.agent?.reply ?? tab.agent?.message)?.trim() ?? '';

/** @param {Shown} shown @param {Tab} tab */
export function saidHtml(shown, tab) {
  const said = saidBy(tab);
  if (!said) return '';
  // An answer that is all code or headings has no sentence: the start of it then.
  const sentence = inOneSentence(said), words = plainWordsHtml(sentence || said);
  // Nothing more to open, unless it has a link: the words alone can't be clicked.
  if (sentence && words === plainWordsHtml(said) && !markdownHtml(said).includes(LINK_HREF)) return `<div class="ag-said whole"><span class="inbox-detail">${words}</span></div>`;
  const key = saidKey(tab.id), open = isOpen(shown, key);
  if (!open) return `<button class="ag-said" ${foldAttributes(key, false)} title="Show the whole reply"><span class="inbox-detail">${words}</span>${chevron(false)}</button>`;
  return `<div class="ag-said"><div class="inbox-said">${markdownHtml(said)}</div><button class="ag-said-fold" ${foldAttributes(key, true)} title="Fold" aria-label="Fold">${chevron(true)}</button></div>`;
}
