// @ts-check
// Bigger and smaller text (Ctrl + and -, Ctrl+wheel, the palette, the menu bar): the terminals', or the Termilly view's
// where that shows and has a size of its own (js/agentfont.js).

import { state, GROUPS } from './store.js';
import { updateSettings, DEFAULT_FONT_SIZE } from './preferences.js';
import { terminalOfKey } from './keycommands.js';
import { isCompact } from './compact.js';
import { agentFontSize, hasOwnSize, setAgentFontSize, followTerminalSize } from './agentfont.js';
import { layer as settingsLayer } from './settings/page.js';

/** @typedef {import('./keycommands.js').KeysIn} KeysIn */

/** A terminal's own screen: under the Termilly view, in sight while its drawer is open. */
const TERMINAL_SCREEN = '.xterm';

/**
 * Whether the size to change is the Termilly view's own. Not from the terminal's screen in its drawer, nor from the
 * Settings page: the terminal behind it is out of sight.
 * @param {KeysIn} keysIn
 */
function isForAgents(keysIn) {
  if (!hasOwnSize() || /** @type {Element | null} */ (keysIn)?.closest?.(TERMINAL_SCREEN)) return false;
  const doc = /** @type {Node | null} */ (keysIn)?.ownerDocument ?? keysIn;
  if (doc === document && !settingsLayer.hidden) return false;
  const tab = terminalOfKey(keysIn);
  return !!tab && isCompact(tab);
}

/**
 * @param {number} by in pixels
 * @param {KeysIn} keysIn where the keys were pressed, or the wheel turned
 */
export function stepTextSize(by, keysIn) {
  if (isForAgents(keysIn)) setAgentFontSize(agentFontSize() + by);
  else updateSettings(GROUPS.terminal, { fontSize: state.settings.terminal.fontSize + by });
}

/**
 * The default size again: the view's is the terminals'.
 * @param {KeysIn} keysIn
 */
export function resetTextSize(keysIn) {
  if (isForAgents(keysIn)) followTerminalSize();
  else updateSettings(GROUPS.terminal, { fontSize: DEFAULT_FONT_SIZE });
}
