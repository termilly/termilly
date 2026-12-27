// @ts-check
// The compact view's message line (js/compact.js): the box, and a row under it: four small buttons at the left
// (/ for commands, @ for files, saved prompts, copy the text); at the right the agent with its model and effort, where it works, its permission mode
// and one round button that sends, or stops the agent while it works and nothing is typed. Claude Code and Codex queue a message sent while
// they work, so one typed meanwhile says it waits.

import { ICONS } from './ui.js';
import { find } from './dom.js';
import { BOX_KEY } from './compactkeyrules.js';

const SEND_TITLE = 'Send (Enter). Shift+Enter adds a line';
const STOP_TITLE = 'Stop (Esc)';
/** The line's box and its button. */
export const INPUT = '.cv-input';
export const SEND_BUTTON = '.cv-send';
/** The small buttons beside the box: the two keys, the saved prompts, and a copy of the box's text (js/compacttools.js). */
export const KEY_BUTTONS = '.cv-key';
/** Claude Code's permission mode (js/compactmode.js). */
export const MODE_BUTTON = '[data-cv-tool="mode"]';
export const PROMPTS_BUTTON = '[data-cv-tool="prompts"]';
export const COPY_BUTTON = '[data-cv-tool="copy"]';
/** What runs here, and its picker (js/chatpicker.js). */
export const AGENT_BUTTON = '[data-cv-tool="agent"]';
const AGENT_TITLE = 'Agent, model and effort';
const COMMANDS_TITLE = 'Commands';
const FILES_TITLE = 'Files';
const PROMPTS_TITLE = 'Saved prompts';
const COPY_TITLE = 'Copy the text';
/** The button's class while it stops the agent: the stop square shows instead of the arrow. */
const STOPS = 'stops';

export const COMPOSER_HTML = `
  <div class="cv-composer">
    <div class="cv-goes" hidden></div>
    <div class="cv-pics" hidden></div>
    <textarea class="cv-input" rows="1" spellcheck="false"></textarea>
    <div class="cv-row">
      <span class="cv-tools">
        <button class="cv-tool-btn cv-key" data-cv-tool="command" data-key="${BOX_KEY.command}" title="${COMMANDS_TITLE}">${ICONS.commands}</button>
        <button class="cv-tool-btn cv-key" data-cv-tool="file" data-key="${BOX_KEY.file}" title="${FILES_TITLE}">${ICONS.mention}</button>
        <button class="cv-tool-btn" data-cv-tool="prompts" title="${PROMPTS_TITLE}">${ICONS.snippet}</button>
        <button class="cv-tool-btn" data-cv-tool="copy" title="${COPY_TITLE}">${ICONS.copy}</button>
      </span>
      <span class="cv-gap"></span>
      <span class="cv-agent-state">
        <button class="cv-tool-btn cv-where hb-pick" data-cv-tool="agent" title="${AGENT_TITLE}" hidden></button>
        <button class="cv-tool-btn cv-where" data-cv-tool="where" hidden></button>
        <button class="cv-tool-btn cv-mode" data-cv-tool="mode" hidden></button>
      </span>
      <button class="cv-send" title="${SEND_TITLE}">${ICONS.send}${ICONS.stopSquare}</button>
    </div>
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
 * @param {boolean} [away] whether the text goes to a new agent (js/nextprompt.js), which doesn't wait for this one
 */
export function showSendOrStop(el, name, working, pictures = 0, away = false) {
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  const button = find(el, SEND_BUTTON);
  const stops = stopsNow(input.value, working, pictures);
  button.classList.toggle(STOPS, stops);
  button.title = stops ? STOP_TITLE : SEND_TITLE;
  const queued = find(el, '.cv-queued');
  const text = `Sends when ${name} finishes`;
  if (queued.textContent !== text) queued.textContent = text; // written again, the page would be laid out again
  queued.hidden = !working || stops || away;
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

/**
 * Whether a click in the Chat gives the prompt box the keyboard: not one that ended a text selection, not one on
 * something that takes clicks or keys of its own, and not while the drawer shows the agent's own input line.
 * @param {{ selecting: boolean, onControl: boolean, drawerOpen: boolean }} now
 */
export const clickTakesBox = ({ selecting, onControl, drawerOpen }) => !selecting && !onControl && !drawerOpen;

/** What works a click (or the keys after it) itself. The feed's tabindex -1 only lets it scroll: a click there isn't its own. */
const OWN_CLICKS = 'button, a[href], input, textarea, select, summary, label, [contenteditable], [tabindex]:not([tabindex="-1"])';

/**
 * A plain left click in the Chat (the feed scrolls on focus, so the click would leave the box) hands the keyboard back
 * to the prompt box.
 * @param {HTMLElement} el the view
 * @param {() => boolean} drawerOpen
 */
export function wireClickToBox(el, drawerOpen) {
  el.addEventListener('mouseup', e => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return; // a Mac Ctrl+click opens the menu
    const selection = el.ownerDocument.getSelection();
    const target = /** @type {Element} */ (e.target);
    if (clickTakesBox({ selecting: !!selection && !selection.isCollapsed, onControl: !!target.closest?.(OWN_CLICKS), drawerOpen: drawerOpen() })) {
      /** @type {HTMLTextAreaElement} */ (find(el, INPUT)).focus({ preventScroll: true });
    }
  });
}
