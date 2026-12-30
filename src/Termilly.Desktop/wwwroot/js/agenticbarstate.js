// @ts-check
// The workspaces' bar and the small bars in Agentic as the user has them: one arrangement for every workspace, saved with
// the page's state. The rules are js/agenticbarrules.js's.

import { state, persist, emit, EVENTS } from './store.js';
import { barFrom } from './agenticbarrules.js';

export const agenticBar = () => barFrom(state.agenticBar);

/** @param {Partial<AgenticBar>} change */
export function setAgenticBar(change) {
  state.agenticBar = { ...agenticBar(), ...change };
  persist();
  emit(EVENTS.chatSides);
}
