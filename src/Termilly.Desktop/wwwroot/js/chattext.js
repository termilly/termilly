// @ts-check
// The text in a Chat view's prompt box, taken for something else than sending it here (a hand-over) and put back.

import { INPUT } from './compactcomposer.js';

/** The box; null in a terminal without a Chat view. @param {Tab} tab */
const boxOf = tab => /** @type {HTMLTextAreaElement | null} */ (tab.view?.el.querySelector(INPUT) ?? null);

/** @param {Tab} tab */
export const chatText = tab => boxOf(tab)?.value.trim() ?? '';

/** @param {HTMLTextAreaElement} box @param {string} text */
function fill(box, text) {
  box.value = text;
  box.dispatchEvent(new Event('input')); // the box fits its text, and Send shows
}

/** Takes the text out of the box. @param {Tab} tab */
export function takeChatText(tab) {
  const box = boxOf(tab);
  const text = chatText(tab);
  if (box && text) fill(box, '');
  return text;
}

/** Puts it back, before anything typed meanwhile. @param {Tab} tab @param {string} text */
export function putBackChatText(tab, text) {
  const box = boxOf(tab);
  if (box && text) fill(box, [text, box.value].filter(Boolean).join('\n'));
}
