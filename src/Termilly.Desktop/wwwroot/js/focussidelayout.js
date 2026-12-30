// @ts-check
// Where the user has what stands beside a chat. In Focus each terminal has its own arrangement, with nothing beside the
// chat until the user puts something there. Agentic has one for every chat, kept for each choice in Settings to start
// from. Both are saved with the rest of the page's state. The rules are js/focussiderules.js's.

import { state, persist, emit, wsById, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';
import { isAgenticView } from './workspaceview.js';
import { sidesFrom, startOf } from './focussiderules.js';

const choice = () => state.settings.interface.focusChatSides;

/** The terminal whose own arrangement it is; null for the one every chat in Agentic has. @param {Tab} [tab] */
const ownerOf = tab => (tab && !isAgenticView(wsById(tab.wsId)) ? tab : null);
/** What an arrangement starts with. @param {Tab | null} owner */
const startFor = owner => (owner ? SETTING_VALUES.focusChatSides.none : choice());

/** The sides as they are now: a terminal's, or with none given Agentic's. @param {Tab} [tab] */
export function chatSides(tab) {
  const owner = ownerOf(tab);
  return sidesFrom(owner ? owner.chatSides : state.chatSides[choice()], startFor(owner));
}

/** Whether the user changed anything from what they start with. @param {Tab} [tab] */
export const sidesChanged = tab => JSON.stringify(chatSides(tab)) !== JSON.stringify(startOf(startFor(ownerOf(tab))));

/** @param {ChatSides} next @param {Tab} [tab] */
export function setChatSides(next, tab) {
  const owner = ownerOf(tab);
  if (owner) owner.chatSides = next;
  else state.chatSides[choice()] = next;
  persist();
  emit(EVENTS.chatSides);
}

/** Back to what they start with. @param {Tab} [tab] */
export function resetChatSides(tab) {
  const owner = ownerOf(tab);
  if (owner) delete owner.chatSides;
  else delete state.chatSides[choice()];
  persist();
  emit(EVENTS.chatSides);
}
