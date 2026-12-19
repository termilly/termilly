// @ts-check
// macOS: the title bar's window buttons make room for the system's traffic lights, which the host lays over the start
// of the title bar (MacTitleBar). The buttons stay, unseen (platform.css, .mac-lights), and the ones main.js wires up
// (data-window): the red light clicks Close, so the window closes as it always did (asking first while something
// runs). Detached windows make the same room (windows.js). Nothing changes on Windows and Linux.

import { mac } from './host.js';
import { WINDOW_ACTION } from './constants.js';

/** The class the lights' room has (platform.css). */
export const MAC_LIGHTS = 'mac-lights';
/** The order macOS has them in, from the left. */
export const MAC_LIGHT_ORDER = [WINDOW_ACTION.close, WINDOW_ACTION.minimize, WINDOW_ACTION.maximize];

if (mac) makeLights();

/** The main window's buttons become the lights' room, at the start of the title bar. */
function makeLights() {
  const controls = /** @type {HTMLElement | null} */ (document.querySelector('#titlebar .window-controls'));
  const left = document.querySelector('#titlebar .tb-left');
  if (!controls || !left) return;
  controls.classList.add(MAC_LIGHTS);
  left.prepend(controls);
}
