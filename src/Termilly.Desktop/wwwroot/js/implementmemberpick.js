// @ts-check
// The menu Implement's window picks a builder or a reviewer from: the team members whose agent there is here, those
// doing that job first, then the others; a new member, and the members' page in Settings.

import { showMenu, SEPARATOR } from './popups.js';
import { badgeHtml } from './ui.js';
import { agentKind } from './agentkinds.js';
import { modelNameOf } from './agentpicker.js';
import { TEAM_ROLE } from './constants.js';
import { membersFor } from './implementmembers.js';
import { effortName } from './implementwords.js';
import { MENU_CLASS } from './implementmenus.js';

/** @typedef {import('./teamstate.js').TeamMember} TeamMember */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */

/** What each job's group is called. */
/** @type {Readonly<Record<string, string>>} */
const GROUP = Object.freeze({ [TEAM_ROLE.builder]: 'Builders', [TEAM_ROLE.reviewer]: 'Reviewers' });
const OTHERS = 'Other members';

/**
 * What the menu picks for, and what it does besides.
 * @typedef {object} MemberPick
 * @property {readonly TeamMember[]} members
 * @property {readonly string[]} agents those there are where the work goes
 * @property {string} role TEAM_ROLE.builder or TEAM_ROLE.reviewer
 * @property {readonly string[]} picked the members' ids already picked: ticked
 * @property {(member: TeamMember) => void} take
 * @property {(id: string | null) => void} edit opens Settings on a member; null: a new one
 * @property {MenuEntry[]} [first] entries over the members, such as Same builder
 */

/** A member's row. @param {TeamMember} m @param {MemberPick} pick @returns {MenuEntry} */
const row = (m, { picked, take }) => ({
  label: m.name, icon: badgeHtml({ icon: agentKind(m.agent).icon }), picked: picked.includes(m.id),
  hint: [modelNameOf(m), m.effort && effortName(m.effort)].filter(Boolean).join(' · '), action: () => take(m),
});

/**
 * Opens the menu under a field.
 * @param {HTMLElement} button
 * @param {MemberPick} pick
 */
export function pickMember(button, pick) {
  const there = membersFor(pick.members, pick.agents, pick.role);
  const doing = there.filter(m => m.role === pick.role);
  const others = there.filter(m => m.role !== pick.role);
  /** @type {MenuEntry[]} */
  const items = [
    ...(pick.first ?? []),
    ...(doing.length ? [{ label: GROUP[pick.role] ?? OTHERS, heading: true }, ...doing.map(m => row(m, pick))] : []),
    ...(others.length ? [{ label: OTHERS, heading: true }, ...others.map(m => row(m, pick))] : []),
    SEPARATOR,
    { label: 'New member', action: () => pick.edit(null) },
    { label: 'Manage members in Settings', action: () => pick.edit(there[0]?.id ?? '') },
  ];
  showMenu(items, button, { className: MENU_CLASS });
}
