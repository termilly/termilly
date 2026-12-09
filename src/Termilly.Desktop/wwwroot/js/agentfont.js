// @ts-check
// The font and text size of the Termilly view (js/compact.js: Minimal, Compact and Detailed). Until the user picks one
// (Settings › Appearance › Text, Agents) each is the terminals'. Full is the terminal itself, so it's always in theirs.

import { state, GROUPS } from './store.js';
import { updateSettings, MIN_FONT_SIZE, MAX_FONT_SIZE } from './preferences.js';

export const agentFont = () => state.settings.agents.font ?? state.settings.terminal.fontFamily;

export const agentFontSize = () => state.settings.agents.fontSize ?? state.settings.terminal.fontSize;

/** Whether the view has a text size of its own, so the terminals' leaves it as it is. */
export const hasOwnSize = () => state.settings.agents.fontSize != null;

/** @param {number} px */
export const setAgentFontSize = px => updateSettings(GROUPS.agents, { fontSize: Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(px))) });

/** The view in the terminals' size again. */
export const followTerminalSize = () => updateSettings(GROUPS.agents, { fontSize: null });

/** The view in the terminals' font and size again. */
export const followTerminalFont = () => updateSettings(GROUPS.agents, { font: null, fontSize: null });
