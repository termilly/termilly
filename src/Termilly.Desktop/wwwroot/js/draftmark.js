// @ts-check
// The pen after a terminal's name in Focus while its Chat's prompt box has text or a picture not sent yet: in the
// sidebar, in the strip over the terminal (js/focuslayer.js) and beside a chat (js/focussides.js). Off until it's turned on in Settings › Layout.

import { state, wsById, emit, EVENTS } from './store.js';
import { ICONS } from './ui.js';
import { isFocusView } from './workspaceview.js';

/** The terminals whose prompt box has text or a picture. @type {WeakSet<Tab>} */
const drafts = new WeakSet();
/** Something other than spaces and line breaks. */
const WORDS = /\S/;
const MARK_HTML = `<span class="draft-mark" title="Text not sent yet">${ICONS.draftMark}</span>`;

/**
 * Notes what a terminal's prompt box holds now (js/compact.js says so at each change); only one that got its first
 * words or picture, or lost its last, is news.
 * @param {Tab} tab
 * @param {string} text
 * @param {number} [pictures] how many pictures wait to go with the text
 */
export function noteDraft(tab, text, pictures = 0) {
  const has = pictures > 0 || WORDS.test(text);
  if (has === drafts.has(tab)) return;
  if (has) drafts.add(tab);
  else drafts.delete(tab);
  if (hasPlace(tab)) emit(EVENTS.draft, tab);
}

/** Whether its pen can show at all; if not, nothing needs drawing again. @param {Tab} tab */
const hasPlace = tab => state.settings.interface.draftMark && isFocusView(wsById(tab.wsId));

/** The pen, or nothing. @param {Tab} tab */
export const draftMarkHtml = tab => (hasPlace(tab) && drafts.has(tab) ? MARK_HTML : '');
