// @ts-check
// The compact view card's box for an answer in the user's own words (js/compactcard.js draws it): Enter or its button
// sends it, and what's typed there survives the feed being drawn again. Typing it into the agent is the caller's.

/** The box, which holds the key of the agent's row for a typed answer, and its send button. */
const TYPED = '.cv-typed-input';
const TYPED_SEND = '.cv-typed-send';
/** The card the box is on: data-menu tells its menu from another. */
const CARD = '.cv-card';

/**
 * @typedef {{ menu: string, value: string, focused: boolean, start: number | null, end: number | null }} TypedDraft
 * @typedef {(key: string, text: string, menu: string) => void} SendTyped
 */

/**
 * Sends the box's words, once there are any.
 * @param {HTMLInputElement} input
 * @param {SendTyped} answer
 */
function sendFrom(input, answer) {
  const text = input.value.trim();
  if (!text) return;
  const card = /** @type {HTMLElement | null} */ (input.closest(CARD));
  answer(input.dataset.typed ?? '', text, card?.dataset.menu ?? '');
}

/**
 * Wires the view's typed-answer boxes (drawn later, so by their clicks and keys on the view).
 * @param {HTMLElement} el the view
 * @param {SendTyped} answer
 */
export function wireTypedAnswer(el, answer) {
  el.addEventListener('keydown', e => {
    if (!typedEnter(e)) return;
    e.preventDefault();
    sendFrom(/** @type {HTMLInputElement} */ (e.target), answer);
  });
  el.addEventListener('click', e => {
    const input = sendPressed(/** @type {Element} */ (e.target));
    if (input) sendFrom(input, answer);
  });
}

/**
 * Whether a key is Enter in a typed-answer box (not one that ends composing a character).
 * @param {KeyboardEvent} e
 */
export const typedEnter = e => e.key === 'Enter' && !e.isComposing && !!/** @type {Element} */ (e.target).closest?.(TYPED);

/**
 * Whether a key was typed in a typed-answer box, where a choice's number is a word, not a pick.
 * @param {KeyboardEvent} e
 */
export const inTypedBox = e => !!/** @type {Element} */ (e.target).closest?.(TYPED);

/**
 * The box whose send button was clicked; null for any other click.
 * @param {Element} target
 * @returns {HTMLInputElement | null}
 */
export function sendPressed(target) {
  const button = target.closest?.(TYPED_SEND);
  return /** @type {HTMLInputElement | null} */ (button?.parentElement?.querySelector(TYPED) ?? null);
}

/**
 * Puts the keyboard in the card's box (its key pressed from the prompt box): true when there is one with that key.
 * @param {HTMLElement} view
 * @param {string} key
 */
export function focusTyped(view, key) {
  const input = /** @type {HTMLInputElement | null} */ (view.querySelector(`${TYPED}[data-typed="${key}"]`));
  input?.focus();
  return !!input;
}

/**
 * What the feed's box holds before the feed is drawn again; null when it has none, or nothing typed nor the keyboard.
 * @param {HTMLElement} feed
 * @returns {TypedDraft | null}
 */
export function typedDraft(feed) {
  const input = /** @type {HTMLInputElement | null} */ (feed.querySelector(TYPED));
  if (!input) return null;
  const focused = input.ownerDocument.activeElement === input;
  if (!input.value && !focused) return null;
  const card = /** @type {HTMLElement | null} */ (input.closest(CARD));
  return { menu: card?.dataset.menu ?? '', value: input.value, focused, start: input.selectionStart, end: input.selectionEnd };
}

/**
 * Gives the box drawn again what it held, while its card asks the same question.
 * @param {HTMLElement} feed
 * @param {TypedDraft | null} draft
 */
export function keepTypedDraft(feed, draft) {
  const input = /** @type {HTMLInputElement | null} */ (feed.querySelector(TYPED));
  const card = /** @type {HTMLElement | null | undefined} */ (input?.closest(CARD));
  if (!draft || !input || card?.dataset.menu !== draft.menu) return;
  input.value = draft.value;
  if (!draft.focused) return;
  input.focus();
  input.setSelectionRange(draft.start, draft.end);
}
