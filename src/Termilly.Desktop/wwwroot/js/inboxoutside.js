// @ts-check
// A click outside the notification center, in any of Termilly's windows, which puts it away while it opens itself
// (js/inboxpanel.js). The click counts once the button is let go and what was clicked has had it: the terminals move
// into the center's room then, and nothing may move away under the mouse before.

import { inEachDocument } from './windows.js';

/** What stands over the page and may have been opened from the center: its Preview, a menu, a note. */
const OVER_PAGE = 'body > :is(.modal-layer, .popover, .toasts)';
const LEFT_BUTTON = 0;

/**
 * Runs `hide` after each click outside `el`.
 * @param {HTMLElement} el
 * @param {{ wanted: () => boolean, hide: () => void }} how wanted: whether clicks count now, asked as the button goes down
 * @returns {() => void} calls off the click going on or just made: it, or a key, opened or closed the center itself
 */
export function onClickOutside(el, { wanted, hide }) {
  let pressed = false;
  let timer = 0;
  const callOff = () => {
    pressed = false;
    clearTimeout(timer);
  };
  inEachDocument(doc => {
    doc.addEventListener('pointerdown', e => {
      const target = /** @type {Element} */ (e.target);
      pressed = e.button === LEFT_BUTTON && wanted() && !el.contains(target) && !target.closest(OVER_PAGE);
    }, true);
    doc.addEventListener('pointerup', () => {
      if (!pressed) return;
      callOff();
      timer = window.setTimeout(hide);
    }, true);
  });
  return callOff;
}
