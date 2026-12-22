// @ts-check
// How a team member's role is shown in Settings › Teams (both tabs and the Add members list): its icon in a tinted
// square, and its name. A specialist is said by what it works as.

import { ICONS } from './ui.js';
import { TEAM_ROLE } from './constants.js';

/** @typedef {{ role: string, specialist?: import('./teamstate.js').Specialist | null }} HasRole */

/** Drawn for 16px at a 1px stroke: straight lines on .5, so they stay sharp. */
const ORCHESTRATOR_ICON = '<svg viewBox="0 0 16 16"><path d="M5.5 2.5h4v3h-4zM1.5 10.5h4v3h-4zM9.5 10.5h4v3h-4zM7.5 5.5v3M3.5 10.5v-2h8v2"/></svg>';
const BUILDER_ICON = '<svg viewBox="0 0 16 16"><path d="M5.5 4.5l-3.5 3.5 3.5 3.5M10.5 4.5l3.5 3.5-3.5 3.5"/></svg>';

/** Each role's name and icon. @type {Readonly<Record<string, { word: string, icon: string }>>} */
const ROLE_LOOK = Object.freeze({
  [TEAM_ROLE.orchestrator]: { word: 'Orchestrator', icon: ORCHESTRATOR_ICON },
  [TEAM_ROLE.builder]: { word: 'Builder', icon: BUILDER_ICON },
  [TEAM_ROLE.reviewer]: { word: 'Reviewer', icon: ICONS.search },
  [TEAM_ROLE.designer]: { word: 'Designer', icon: ICONS.rename },
});
/** What a specialist's role line says after what it works as. */
const SPECIALIST_WORD = 'specialist';

/** A role's name ("Builder"); one Termilly doesn't know is said as saved. @param {string} role */
export const roleWord = role => ROLE_LOOK[role]?.word ?? role;

/** Every role a member can have, by its name, for a picker. */
export const roleChoices = () => Object.fromEntries(Object.values(TEAM_ROLE).map(r => [r, roleWord(r)]));

/** What a member is, under its name: its role, or "Builder specialist". @param {HasRole} m */
export const roleLine = m => (m.specialist ? `${roleWord(m.role)} ${SPECIALIST_WORD}` : roleWord(m.role));

/** The member's icon in its square. @param {HasRole} m */
export const roleIconHtml = m => `<span class="tm-role-ic">${m.specialist ? ICONS.star : ROLE_LOOK[m.role]?.icon ?? ICONS.star}</span>`;
