// @ts-check
// What a click, a right-click and a drag do with the prompts pinned beside a chat in Focus (js/pinnedprompts.js), and with
// the pins on their cards in the chat. js/focuschat.js wires them as it builds a chat's sides.

import { state } from './store.js';
import { targetOf } from './dom.js';
import { showMenu } from './popups.js';
import { SENT_ASKS, scrollToPrompt } from './compact.js';
import { SENT_ID, SENT_HEAD, openSent, onSentClick } from './sentlines.js';
import { inItsChat } from './besideowner.js';
import { wireDrag } from './focussidesdrag.js';
import { PIN_TOGGLE, PIN_FIND } from './pinnedpromptrules.js';
import { PIN, PIN_MORE, PIN_FLIP, PIN_OFF, openKey, pinAt, pinFromChat, unpin, flip, pinEntries } from './pinnedprompts.js';

/** What a drag of one carries, under a type of its own so nothing else takes it for text. */
const DRAG_TYPE = 'application/x-termilly-pinned-prompt';
/** How long one that was looked for is marked. */
const FOUND_MS = 1200;

/** @param {Tab} chat @param {string | null | undefined} at */
const sentAt = (chat, at) => (at ? chat.sentPrompts?.find(s => String(s.at) === at) : undefined);

/** Whether an element is in a prompt this chat pinned. @param {Tab} chat @param {Element} target */
export const hasPin = (chat, target) => !!pinOf(chat, target);

/** The pinned prompt an element is in. @param {Tab} chat @param {Element} target */
const pinOf = (chat, target) => sentAt(chat, target.closest(`[${PIN}]`)?.getAttribute(PIN));

/** Goes to where one was sent in the chat. @param {HTMLElement} feed @param {SentPrompt} sent */
function showInChat(feed, sent) {
  scrollToPrompt(feed, /** @type {HTMLElement | null} */ (feed.querySelector(`[${PIN_FIND}="${sent.at}"]`)) ?? undefined);
}

/**
 * A click on a pinned prompt; true when it was on one.
 * @param {Tab} chat
 * @param {Element} target
 * @param {(key: string) => void} fold opens or closes what's kept by that key
 */
export function clickPin(chat, target, fold) {
  const sent = pinOf(chat, target);
  if (!sent) return false;
  if (target.closest(`[${PIN_MORE}]`)) fold(openKey(sent));
  else if (target.closest(`[${PIN_FLIP}]`)) flip(chat, sent);
  else if (target.closest(`[${PIN_OFF}]`)) unpin(chat, sent);
  else onSentClick(chat, target, SENT_ASKS);
  return true;
}

/** A right-click on a pinned prompt; true when it was on one. @param {Tab} chat @param {Element} target @param {HTMLElement} feed @param {import('./popups.js').Anchor} at */
export function openPinMenu(chat, target, feed, at) {
  const sent = pinOf(chat, target);
  if (!sent) return false;
  void showMenu(pinEntries(chat, sent, { open: () => openSent(chat, sent, state.tabs.get(sent.id)), show: () => inItsChat(chat, () => showInChat(feed, sent)) }), at);
  return true;
}

/**
 * Wires the pins on the chat's cards, the lines pinned ones leave, and dragging: from the chat, and between the sides.
 * @param {Tab} chat
 * @param {HTMLElement} view the chat's view
 * @param {{ left: HTMLElement, right: HTMLElement }} sides
 * @param {() => Tab} beside the chat they stand beside now, whose pins are there too (js/besideowner.js)
 */
export function wirePins(chat, view, sides, beside) {
  view.addEventListener('click', e => {
    const target = targetOf(e), toggled = sentAt(chat, target.closest(`[${PIN_TOGGLE}]`)?.getAttribute(PIN_TOGGLE));
    if (toggled) return pinFromChat(chat, toggled);
    const at = target.closest(`[${PIN_FIND}]`)?.getAttribute(PIN_FIND);
    if (!at) return;
    // In the sides that stand here now.
    const pin = view.parentElement?.querySelector(`.focus-beside [${PIN}="${at}"]`);
    pin?.scrollIntoView({ block: 'nearest' });
    pin?.animate([{ backgroundColor: 'var(--accent-fill)' }, {}], FOUND_MS);
  });
  wireDrag(sides, {
    type: DRAG_TYPE, item: PIN, from: [view],
    // In the chat a card is dragged by its lower row: its prompt's words can be selected.
    dragged: target => target.closest(`[${PIN}]`)?.getAttribute(PIN)
      ?? (target.matches(`.${SENT_HEAD}`) ? String(chat.sentPrompts?.find(s => s.id === target.closest(`[${SENT_ID}]`)?.getAttribute(SENT_ID))?.at ?? '') : ''),
    place: (at, side, before) => {
      const whose = sentAt(chat, at) ? chat : beside(), sent = sentAt(whose, at);
      if (sent) pinAt(whose, sent, side, sentAt(whose, before) ?? null);
    },
  });
}
