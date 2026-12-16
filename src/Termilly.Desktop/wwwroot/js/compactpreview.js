// @ts-check
// A compact view card's preview (js/compact.js), also the notification center's (js/inboxpreview.js): all the
// question the agent waits on says, in a dialog with its choices. A command is shown whole again, or read out as steps
// (the Command / Steps switch, which is Settings › Agents › "Show a command as"); Claude Code's warning comes
// first and makes refusing the default; its countdown runs on. Other prompts show their lines.

import { modal } from './dialogs.js';
import { targetOf } from './dom.js';
import { state } from './store.js';
import { updateSettings } from './preferences.js';
import { SETTING_VALUES } from './constants.js';
import { menuKey, typedHtml } from './compactcard.js';
import { typedEnter, inTypedBox, sendPressed } from './compactanswer.js';
import { readAsk } from './askprompt.js';
import { headHtml, bodyHtml, choicesHtml, defaultChoice, clockText } from './askhtml.js';

/** The dialog's class (askdialog.css styles it). */
const DIALOG_CLASS = 'cv-preview';
/** Its box for an answer in the user's own words (compactcard.js typedHtml). */
const TYPED_INPUT = '.cv-typed-input';
/** Its choice buttons: data-choice holds the key that picks it. */
const CHOICE = '[data-choice]';
const SETTINGS_GROUP = 'agents';
const TICK_MS = 1000;

/** How commands show now: as written, or as steps. */
const askView = () => (SETTING_VALUES.askView.all.includes(state.settings.agents.askView) ? state.settings.agents.askView : SETTING_VALUES.askView.default);

/**
 * Shows the preview; a choice picked in it (a click, Enter on the lit one, or its key) closes it and is passed on
 * (the caller checks the agent still waits on this question).
 * @param {import('./compactcard.js').Menu} menu
 * @param {string} name the agent's short name
 * @param {(key: string) => void} pick
 * @param {string | null} [asked] the command the agent's hook says it asks to run, exactly
 * @param {((key: string, text: string) => void) | null} [answer] answers in the user's own words, in the question's row
 *   for that (its key); without it, or a row, there's no box for them
 */
export function showPreview(menu, name, pick, asked = null, answer = null) {
  const ask = readAsk(menu, asked);
  const choices = menuKey(menu) ? menu.choices : [];
  const typedKey = choices.length > 0 && answer ? menu.typed ?? '' : '';
  const html = `${headHtml(ask, name)}<div class="ask-body" data-no-enter>${bodyHtml(ask)}</div>`
    + (choices.length ? choicesHtml(menu.title, choices, defaultChoice(ask, choices)) : '') + (typedKey ? typedHtml(typedKey, { value: menu.typedText, checked: menu.typedChecked }) : '');
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;
  /** @type {Document | undefined} */
  let doc;
  /** The key pressed last in the dialog: the one that closed it, when a key did. */
  let pressed = '';
  /** @param {KeyboardEvent} e */
  const notePressed = e => { pressed = e.key; };
  const shown = modal(DIALOG_CLASS, html, (dialog, close) => {
    doc = dialog.ownerDocument;
    doc.addEventListener('keydown', notePressed, true);
    dialog.classList.toggle('warned', !!ask.warning);
    showView(dialog, askView());
    timer = countdown(dialog, ask.blockIn);
    dialog.addEventListener('click', e => {
      const view = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-view]'));
      if (view) {
        updateSettings(SETTINGS_GROUP, { askView: view.dataset.view });
        showView(dialog, askView());
        return;
      }
      const typed = sendPressed(targetOf(e));
      if (typed) sendTyped(typed);
      const choice = /** @type {HTMLElement | null} */ (targetOf(e).closest(CHOICE));
      if (!choice) return;
      close(null);
      pick(choice.dataset.choice ?? '');
    });
    const sendTyped = typedSender(typedKey, answer, () => close(null));
    /** @param {KeyboardEvent} e */
    const key = e => typedBoxKey(e, dialog, typedKey, sendTyped) || (!inTypedBox(e) && pickByKey(e, choices, k => { close(null); pick(k); }));
    return { submit: () => close(null), key };
  });
  shown.finally(() => {
    clearInterval(timer);
    doc?.removeEventListener('keydown', notePressed, true);
    if (doc && pressed) holdBackRepeats(doc, pressed);
  });
  return shown;
}

/**
 * Sends the typed-answer box's words, once there are any, and closes the dialog.
 * @param {string} key the question's row for them
 * @param {((key: string, text: string) => void) | null} answer
 * @param {() => void} close
 * @returns {(input: HTMLInputElement) => void}
 */
const typedSender = (key, answer, close) => input => {
  const text = input.value.trim();
  if (!text || !answer) return;
  close();
  answer(key, text);
};

/**
 * The typed-answer box's keys: its words are its own, digits too, and Enter sends them; the box's key pressed
 * elsewhere in the dialog goes to it. True when the key was the box's.
 * @param {KeyboardEvent} e
 * @param {HTMLElement} dialog
 * @param {string} key the box's key; empty without a box
 * @param {(input: HTMLInputElement) => void} send
 */
function typedBoxKey(e, dialog, key, send) {
  if (typedEnter(e)) send(/** @type {HTMLInputElement} */ (e.target));
  if (inTypedBox(e)) return typedEnter(e);
  if (!key || e.key !== key) return false;
  /** @type {HTMLInputElement | null} */ (dialog.querySelector(TYPED_INPUT))?.focus();
  return true;
}

/**
 * The key that closed the dialog, held down, repeats into what has the focus next (the terminal, where Enter would
 * answer the agent): its repeats are held back until it is let go or pressed anew; other keys go on as ever.
 * @param {Document} doc
 * @param {string} key
 */
function holdBackRepeats(doc, key) {
  /** @param {KeyboardEvent} e */
  const onKey = e => {
    if (e.key !== key) return;
    if (e.type === 'keydown' && e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('keyup', onKey, true);
  };
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('keyup', onKey, true);
}

/**
 * A choice's key pressed in the dialog picks it.
 * @param {KeyboardEvent} e
 * @param {import('./compactcard.js').MenuChoice[]} choices
 * @param {(key: string) => void} picked
 */
function pickByKey(e, choices, picked) {
  if (e.ctrlKey || e.altKey || e.metaKey || !choices.some(c => c.key === e.key)) return false;
  picked(e.key);
  return true;
}

/**
 * Shows the command as written or as steps, and lights that one on the switch.
 * @param {HTMLElement} dialog
 * @param {string} view
 */
function showView(dialog, view) {
  for (const part of dialog.querySelectorAll('[data-shows]')) /** @type {HTMLElement} */ (part).hidden = /** @type {HTMLElement} */ (part).dataset.shows !== view;
  for (const button of dialog.querySelectorAll('[data-view]')) button.classList.toggle('on', /** @type {HTMLElement} */ (button).dataset.view === view);
}

/**
 * Counts the time left down, from what the prompt said when it was read.
 * @param {HTMLElement} dialog
 * @param {number | null} blockIn
 */
function countdown(dialog, blockIn) {
  if (blockIn === null) return undefined;
  const ends = Date.now() + blockIn * TICK_MS;
  return setInterval(() => {
    const left = Math.max(0, Math.round((ends - Date.now()) / TICK_MS));
    for (const el of dialog.querySelectorAll('[data-left]')) el.textContent = clockText(left);
  }, TICK_MS);
}
