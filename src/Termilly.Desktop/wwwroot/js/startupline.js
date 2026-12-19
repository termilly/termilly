// @ts-check
// The page's own start-up screen (Linux and macOS; js/loader.js shows it): its line filled a step further as the
// start gets on (STARTUP_LINE_PERCENT), and the screen taken away once the first terminal is up. On Windows the
// window draws that screen itself and the page has none.

import { STARTUP_LINE_PERCENT } from './constants.js';

/** The start-up screen's element (index.html, js/loader.js). */
const LOADER_ID = 'loader';
/** The line's filled part. */
const FILL = '.loader-fill';
/** The screen's class while it fades away, and how long that takes in milliseconds (css/platform.css). */
const LEAVING = 'leaving';
const LEAVE_MS = 160;

/** The screen, with the timer js/loader.js keeps on it; null where the window draws its own. */
const loader = () => /** @type {(HTMLElement & { timer?: number }) | null} */ (document.getElementById(LOADER_ID));

/**
 * Fills the line to a step of the start. It never goes back.
 * @param {number} percent
 */
export function showStartupLine(percent) {
  const fill = /** @type {HTMLElement | null | undefined} */ (loader()?.querySelector(FILL));
  if (fill && percent > parseFloat(fill.style.width || '0')) fill.style.width = `${percent}%`;
}

/**
 * The first terminal is up: the line fills to its end while the screen fades over the page (css/platform.css's
 * .leaving), as the Windows window's does, and then it's taken away.
 */
export function endStartupScreen() {
  const screen = loader();
  if (!screen) return;
  clearTimeout(screen.timer);
  showStartupLine(STARTUP_LINE_PERCENT.firstTerminal);
  screen.classList.add(LEAVING);
  setTimeout(() => screen.remove(), LEAVE_MS);
}
