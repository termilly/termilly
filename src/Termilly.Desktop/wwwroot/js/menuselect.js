// @ts-check
// Select All in the menu bar (macOS, Cmd+A): the text of the field with the keys, else all of the terminal's, as Cmd+A
// pressed in a terminal selects it. Over a terminal's Compact or Minimal view, what its own Select all takes (compact.js).

import { selectAllShown } from './compact.js';
import { terminalOfKey, PANE_WITH_TAB } from './keycommands.js';

/** @typedef {import('./keycommands.js').KeysIn} KeysIn */

/** A field with text of its own: not the hidden one a terminal's keys go to, nor a checkbox and the like. */
const TEXT_FIELD = 'textarea:not(.xterm-helper-textarea), input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"]), [contenteditable]:not([contenteditable="false"])';

/**
 * The text field Select All is for. An agent view's prompt box with nothing in it stands in for its terminal.
 * @param {KeysIn} keysIn
 */
function fieldOf(keysIn) {
  const at = /** @type {any} */ (keysIn);
  const field = at?.closest?.(TEXT_FIELD) ?? null;
  return field && field.value === '' && field.closest(PANE_WITH_TAB) ? null : field;
}

/** Whether there's text to select. @param {KeysIn} keysIn */
export const canSelectFrom = keysIn => !!fieldOf(keysIn) || !!terminalOfKey(keysIn);

/** Selects it. @param {KeysIn} keysIn */
export function selectAllFrom(keysIn) {
  const field = fieldOf(keysIn);
  if (field) field.ownerDocument.execCommand('selectAll');
  else selectAllShown(terminalOfKey(keysIn), term => term?.selectAll());
}
