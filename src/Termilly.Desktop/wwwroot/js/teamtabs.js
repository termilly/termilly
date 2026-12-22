// @ts-check
// Settings › Teams' two tabs, Teams and Team members, with a count each and the tab's New button at the row's end. Which
// one is open is kept here, so Settings opens where you left it, or where another window asks (js/teammembersopen.js).

import { ICONS } from './ui.js';
import { teams } from './teamstate.js';

export const TEAMS_TAB = Object.freeze({ teams: 'teams', members: 'members' });
/** Each tab's name and its New button's words. @type {Readonly<Record<string, { word: string, make: string, count: () => number }>>} */
const TAB_LOOK = Object.freeze({
  [TEAMS_TAB.teams]: { word: 'Teams', make: 'New team', count: () => teams.list.length },
  [TEAMS_TAB.members]: { word: 'Team members', make: 'New member', count: () => teams.members.length },
});

/** @type {string} */
let open = TEAMS_TAB.teams;

export const openTab = () => open;
/** @param {string} tab one of TEAMS_TAB */
export const setTab = tab => { open = tab; };

/** The row of tabs, the open one marked, and its New button. */
export function tabsHtml() {
  const tabs = Object.entries(TAB_LOOK).map(([id, look]) => `<button class="set-tab tm-tab${id === open ? ' on' : ''}" role="tab" aria-selected="${id === open}"
    data-tm-tab="${id}">${look.word}<span class="tm-tab-count">${look.count()}</span></button>`).join('');
  return `<div class="tm-tabs"><span class="set-tabs" role="tablist" aria-label="Teams">${tabs}</span>
    <button class="btn primary" data-tm-make aria-haspopup="${open === TEAMS_TAB.members ? 'menu' : 'dialog'}">${ICONS.plus}${TAB_LOOK[open].make}</button></div>`;
}
