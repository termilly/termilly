// @ts-check
// The text in a Chat view's prompt box, taken for something else than sending it here (a hand-over) and put back.

import { INPUT } from './compactcomposer.js';
import { boxText, takeBoxText, putBackBoxText } from './boxfileview.js';

/** The box; null in a terminal without a Chat view. @param {Tab} tab */
const boxOf = tab => /** @type {HTMLTextAreaElement | null} */ (tab.view?.el.querySelector(INPUT) ?? null);

/** Its text, dropped files by their whole paths. @param {Tab} tab */
export function chatText(tab) {
  const box = boxOf(tab);
  return box ? boxText(box).trim() : '';
}

/** The box fits its text, and Send shows. @param {HTMLTextAreaElement} box */
const changed = box => box.dispatchEvent(new Event('input'));

/** Takes the text out of the box. @param {Tab} tab */
export function takeChatText(tab) {
  const box = boxOf(tab);
  const text = chatText(tab);
  if (box && text) {
    takeBoxText(box);
    changed(box);
  }
  return text;
}

/** Puts it back, before anything typed meanwhile. @param {Tab} tab @param {string} text */
export function putBackChatText(tab, text) {
  const box = boxOf(tab);
  if (!box || !text) return;
  putBackBoxText(box, text);
  changed(box);
}
