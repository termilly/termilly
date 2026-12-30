// @ts-check
// The done cards that wait for the user to say where the work goes, for Waiting for you: one row each, also when several
// are in one chat, and until the work has a place (js/worktreedone.js unplacedWork), whatever was cleared in the
// notification center.

import { state } from './store.js';
import { unplacedWork, WORKER_CARD } from './worktreedone.js';
import { chatOf } from './worktreeasks.js';
import { focusTab } from './panes.js';
import { flashPickedTab } from './arrived.js';

const DONE_CARD = '.cv-done';

/** The terminals whose cards wait, and the chat each card is in. */
export const waitingCards = () => [...state.tabs.values()].flatMap(tab => {
  const says = unplacedWork(tab);
  return says === null ? [] : [{ tab, says, chat: chatOf(tab) }];
});

/**
 * Opens the chat a terminal's card is in, at the card.
 * @param {string} id the terminal's whose card it is
 */
export function openWaitingCard(id) {
  const tab = state.tabs.get(id);
  if (!tab) return;
  const chat = chatOf(tab);
  focusTab(chat);
  flashPickedTab(chat);
  const cards = [...(chat.view?.el.querySelectorAll?.(DONE_CARD) ?? [])];
  const owner = chat === tab ? undefined : id;
  cards.find(card => (card.closest(`[${WORKER_CARD}]`)?.getAttribute(WORKER_CARD) ?? undefined) === owner)?.scrollIntoView({ block: 'nearest' });
}
