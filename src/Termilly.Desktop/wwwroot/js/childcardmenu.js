// @ts-check
// The menu on a child terminal's done card (js/worktreedone.js): whose chat such cards are in, and so which terminal
// asks the user. The same setting as Settings › Agents (js/settings/agents.js), which takes its names from here.

import { state, GROUPS } from './store.js';
import { updateSettings } from './preferences.js';
import { SETTING_VALUES } from './constants.js';
import { ICONS, escapeHtml } from './ui.js';
import { HINT_CHECK, SIDE, showMenu } from './popups.js';

const { childCard } = SETTING_VALUES;

/** The card's button that opens the menu. */
export const CARD_MENU = 'data-child-card';
const MENU_TITLE = 'Where this card shows';

/** Each choice as Settings and the menu name it, and what its notification opens. */
const CHOICES = Object.freeze([
  { value: childCard.both, label: 'Both chats', detail: 'The notification opens the child' },
  { value: childCard.parent, label: 'Parent’s chat', detail: 'The notification opens the parent' },
  { value: childCard.child, label: 'Its own chat', detail: 'The notification opens the child' },
]);
/** The choices for a Settings control. @type {[string, string][]} */
export const CHILD_CARD_CHOICES = CHOICES.map(({ value, label }) => [value, label]);

/** The menu's entries, the choice in use picked. @returns {import('./popups.js').MenuEntry[]} */
export const childCardItems = () => [
  { label: 'Show child terminals’ cards in', heading: true },
  ...CHOICES.map(({ value, label, detail }) => ({ label, detail, picked: state.settings.agents.childCard === value, pickHint: HINT_CHECK,
    action: () => updateSettings(GROUPS.agents, { childCard: value }) })),
];

/** A card with the menu's button in its corner. @param {string} html */
export const withCardMenu = html => `<div class="cv-done-box">${html}<button class="cv-done-menu" ${CARD_MENU} title="${escapeHtml(MENU_TITLE)}" aria-label="${escapeHtml(MENU_TITLE)}" aria-haspopup="menu">${ICONS.more}</button></div>`;

/** @param {HTMLElement} button */
export const openCardMenu = button => showMenu(childCardItems(), button, { side: SIDE.below });
