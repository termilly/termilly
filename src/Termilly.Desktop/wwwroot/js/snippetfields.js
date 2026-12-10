// @ts-check
// The parts of a snippet's editor that come with prompts (js/snippetswindow.js): the values Termilly fills in, as chips
// that put {{name}} at the caret; "Fill in what Termilly knows", shown once the text uses one of them; and the
// variables used, the filled-in ones marked.

import { escapeHtml } from './ui.js';
import { KNOWN, knownIn, isKnown } from './snippetknown.js';
import { SNIPPET_FIELD } from './snippets.js';

/** The chips' attribute, with the name a click adds. */
export const CHIP = 'data-known';
/** Where the chips go; filled in by the editor. */
export const CHIPS_SLOT = 'sw-known';

/**
 * The chips for the names a kind of snippet can have filled in: every one for a prompt, the safe ones for a command.
 * @param {boolean} prompt
 */
export function chipsHtml(prompt) {
  const names = KNOWN.filter(k => prompt || k.command);
  return `<span class="sw-known-head">Filled in by Termilly, click to add:</span>${names
    .map(k => `<button type="button" class="sw-chip" ${CHIP}="${escapeHtml(k.name)}" title="${escapeHtml(k.about)}">{{${escapeHtml(k.name)}}}</button>`).join('')}`;
}

/**
 * "Fill in what Termilly knows": on for a new snippet; for an old command that asks for its own {{repo}}, off, so it
 * keeps asking.
 * @param {boolean} checked
 */
export const fillHtml = checked =>
  `<label class="note-pin" data-fill-row hidden><input type="checkbox" name="${SNIPPET_FIELD.fill}" ${checked ? 'checked' : ''}> Fill in what Termilly knows (<span data-fill-names></span>)</label>`;

/**
 * The variables a text uses, the ones Termilly fills in marked as such.
 * @param {{ name: string, def: string }[]} vars
 * @param {{ fills: boolean, prompt: boolean }} snippet
 */
export function usedHtml(vars, snippet) {
  if (!vars.length) return '';
  const filled = new Set(knownIn(vars.map(v => v.name), snippet));
  return `<span class="sw-vars-head">Variables used</span>${vars.map(v => `<code class="sw-var${filled.has(v.name) ? ' known' : ''}">${escapeHtml(v.name)}${v.def ? ` = ${escapeHtml(v.def)}` : ''}${filled.has(v.name) ? '<small>filled in</small>' : ''}</code>`).join('')}`;
}

/**
 * The names a text uses that Termilly could fill in, for the Fill row: none hides it.
 * @param {{ name: string }[]} vars
 * @param {boolean} prompt
 */
export const fillableIn = (vars, prompt) => knownIn(vars.map(v => v.name), { fills: true, prompt });

/**
 * Puts {{name}} at a text box's caret, in place of what's selected.
 * @param {HTMLTextAreaElement} box
 * @param {string} name
 */
export function insertName(box, name) {
  if (!isKnown(name)) return;
  const text = `{{${name}}}`;
  const start = box.selectionStart ?? box.value.length, end = box.selectionEnd ?? start;
  box.value = box.value.slice(0, start) + text + box.value.slice(end);
  box.setSelectionRange(start + text.length, start + text.length);
  box.focus();
  box.dispatchEvent(new Event('input', { bubbles: true }));
}
