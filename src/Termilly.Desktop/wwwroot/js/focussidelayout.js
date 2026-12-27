// @ts-check
// Where the user has what stands beside a chat in Focus: one arrangement for every chat, kept for each choice in Settings
// to start from and saved with the rest of the page's state. The rules are js/focussiderules.js's.

import { state, persist, emit, EVENTS } from './store.js';
import { sidesFrom, startOf } from './focussiderules.js';

const choice = () => state.settings.interface.focusChatSides;

/** The sides as they are now. */
export const chatSides = () => sidesFrom(state.chatSides[choice()], choice());

/** Whether the user changed anything from what the choice starts with. */
export const sidesChanged = () => JSON.stringify(chatSides()) !== JSON.stringify(startOf(choice()));

/** @param {ChatSides} next */
export function setChatSides(next) {
  state.chatSides[choice()] = next;
  persist();
  emit(EVENTS.chatSides);
}

/** Back to what the choice in Settings starts with. */
export function resetChatSides() {
  delete state.chatSides[choice()];
  persist();
  emit(EVENTS.chatSides);
}
