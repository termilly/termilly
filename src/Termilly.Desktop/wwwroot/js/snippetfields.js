// @ts-check
// The parts of a snippet's editor that come with values (js/snippetswindow.js): the Add value menu's rows (the values
// Termilly fills in, then one to ask for), the line saying which values the text uses, and putting {{name}} at the caret.

import { escapeHtml } from './ui.js';
import { KNOWN, knownIn, isKnown } from './snippetknown.js';

/** The name Add value's "A value to ask for" puts in, selected so typing replaces it. */
export const ASKED_NAME = 'value';

/**
 * The values a kind of snippet can have filled in, for the Add value menu: every one for a prompt, the safe ones for a
 * command.
 * @param {boolean} prompt
 * @returns {{ name: string, about: string }[]}
 */
export const knownFor = prompt => KNOWN.filter(k => prompt || k.command).map(k => ({ name: k.name, about: k.about }));

/**
 * The line under a snippet's text: the values it uses (with their defaults), then which of them Termilly fills in.
 * Empty when it uses none.
 * @param {{ name: string, def: string }[]} vars
 * @param {{ fills: boolean, prompt: boolean }} snippet
 */
export function usedLine(vars, snippet) {
  if (!vars.length) return '';
  const filled = knownIn(vars.map(v => v.name), snippet);
  const marked = new Set(filled);
  const used = vars.map(v => `<code class="sn-var${marked.has(v.name) ? ' known' : ''}">${escapeHtml(v.name)}</code>${v.def ? ` (${escapeHtml(v.def)} if left empty)` : ''}`);
  return `Uses ${used.join(', ')}.${filled.length ? ` Termilly fills in ${filled.map(escapeHtml).join(', ')}.` : ''}`;
}

/**
 * The names a text uses that Termilly could fill in, for the Fill row: none hides it.
 * @param {{ name: string }[]} vars
 * @param {boolean} prompt
 */
export const fillableIn = (vars, prompt) => knownIn(vars.map(v => v.name), { fills: true, prompt });

/**
 * Puts text at a text box's caret, in place of what's selected, then selects `select` characters of it from `from`.
 * @param {HTMLTextAreaElement} box
 * @param {string} text
 * @param {{ from: number, length: number }} select
 */
function put(box, text, select) {
  const start = box.selectionStart ?? box.value.length, end = box.selectionEnd ?? start;
  box.value = box.value.slice(0, start) + text + box.value.slice(end);
  box.setSelectionRange(start + select.from, start + select.from + select.length);
  box.focus();
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Puts {{name}} at a text box's caret, for a value Termilly knows.
 * @param {HTMLTextAreaElement} box
 * @param {string} name
 */
export function insertName(box, name) {
  if (!isKnown(name)) return;
  const text = `{{${name}}}`;
  put(box, text, { from: text.length, length: 0 });
}

/**
 * Puts {{value}} at a text box's caret with its name selected, for a value to ask for: typing names it.
 * @param {HTMLTextAreaElement} box
 */
export const insertAsked = box => put(box, `{{${ASKED_NAME}}}`, { from: 2, length: ASKED_NAME.length });
