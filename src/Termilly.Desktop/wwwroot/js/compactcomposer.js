// @ts-check
// The compact view's message line (js/compact.js): the box, hints at its right while it's empty, two small buttons (saved prompts,
// copy the text) and one round button
// that sends, or stops the agent while it works and nothing is typed. Claude Code and Codex queue a message sent while
// they work, so one typed meanwhile says it waits.

import { ICONS } from './ui.js';
import { find } from './dom.js';

const SEND_TITLE = 'Send (Enter). Shift+Enter adds a line';
const STOP_TITLE = 'Stop (Esc)';
/** The line's box and its button. */
export const INPUT = '.cv-input';
export const SEND_BUTTON = '.cv-send';
/** The small buttons beside the box: the saved prompts, and a copy of the box's text (js/compacttools.js). */
export const PROMPTS_BUTTON = '[data-cv-tool="prompts"]';
export const COPY_BUTTON = '[data-cv-tool="copy"]';
const PROMPTS_TITLE = 'Saved prompts';
const COPY_TITLE = 'Copy the text';
/** The button's class while it stops the agent: the stop square shows instead of the arrow. */
const STOPS = 'stops';

export const COMPOSER_HTML = `
  <div class="cv-composer">
    <div class="cv-pics" hidden></div>
    <textarea class="cv-input" rows="1" spellcheck="false"></textarea>
    <span class="cv-gap"></span>
    <span class="cv-hints" aria-hidden="true"><kbd>/</kbd><kbd>@</kbd></span>
    <button class="cv-tool-btn" data-cv-tool="prompts" title="${PROMPTS_TITLE}">${ICONS.snippet}</button>
    <button class="cv-tool-btn" data-cv-tool="copy" title="${COPY_TITLE}">${ICONS.copy}</button>
    <button class="cv-send" title="${SEND_TITLE}">${ICONS.send}${ICONS.stopSquare}</button>
    <div class="cv-queued" hidden></div>
  </div>`;

/**
 * Whether the button stops the agent now: it works, and nothing is typed nor any picture waits to go.
 * @param {string} text
 * @param {boolean} working
 * @param {number} [pictures]
 */
export const stopsNow = (text, working, pictures = 0) => working && !text.trim() && !pictures;

/**
 * Shows what the button does now, and that a message typed while the agent works waits for it.
 * @param {HTMLElement} el the view
 * @param {string} name the agent's short name
 * @param {boolean} working
 * @param {number} [pictures] how many pictures wait to go with the text
 */
export function showSendOrStop(el, name, working, pictures = 0) {
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  const button = find(el, SEND_BUTTON);
  const stops = stopsNow(input.value, working, pictures);
  button.classList.toggle(STOPS, stops);
  button.title = stops ? STOP_TITLE : SEND_TITLE;
  const queued = find(el, '.cv-queued');
  queued.textContent = `Sends when ${name} finishes`;
  queued.hidden = !working || stops;
}

/**
 * Whether the button shows Stop: a click does what it shows, even if the agent's state changed since it was drawn.
 * @param {HTMLElement} el the view
 */
export const stopsShown = el => find(el, SEND_BUTTON).classList.contains(STOPS);

/**
 * Whether the prompt box takes the keyboard as the view comes on (a terminal starting an agent): only when its own
 * pane has it, so typing in another pane stays there, and not while the drawer shows the agent's own input line.
 * @param {{ appearing: boolean, paneHasKeyboard: boolean, drawerOpen: boolean }} now
 */
export const takesKeyboardOnShow = ({ appearing, paneHasKeyboard, drawerOpen }) => appearing && paneHasKeyboard && !drawerOpen;
