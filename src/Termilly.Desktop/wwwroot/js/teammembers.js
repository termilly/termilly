// @ts-check
// A team's members in words, for picking a team (Implement from an issue): counted by what they do, the largest group
// first; where room is short, as many groups as fit and the rest counted ("15 members: 4 build, 4 review, +7 more").

import { TEAM_ROLE } from './constants.js';

/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */

/** What a member of each role does. A specialist, like a role not named here, is said by its own name. */
const ROLE_DOES = Object.freeze({
  [TEAM_ROLE.orchestrator]: 'plan',
  [TEAM_ROLE.builder]: 'build',
  [TEAM_ROLE.reviewer]: 'review',
  [TEAM_ROLE.designer]: 'design UI',
});

/**
 * How many members do each thing, in the team's order. A builder in the list stands for as many as build at once, as a
 * run makes them (TeamEngine.MembersOf); any other role is one member each time it's listed.
 * @param {TeamDefinition} team
 */
function groupsOf(team) {
  // By role, and each specialist by itself: one named "build" isn't one of the builders.
  /** @type {Map<unknown, { does: string, count: number }>} */
  const groups = new Map();
  for (const { role, specialist } of team.members) {
    const does = specialist?.name ?? ROLE_DOES[/** @type {keyof typeof ROLE_DOES} */ (role)] ?? role;
    const count = role === TEAM_ROLE.builder && !specialist ? Math.max(1, team.buildersAtOnce) : 1;
    const key = specialist ?? does;
    groups.set(key, { does, count: (groups.get(key)?.count ?? 0) + count });
  }
  // A stable sort: equal groups keep the team's order.
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

/**
 * A team's members in words: `all` names every group; `short` is all of it when it's at most `room` characters, else
 * as many groups as fit with the rest counted as more (the largest group always named).
 * @param {TeamDefinition} team
 * @param {number} [room] the most characters `short` takes
 * @returns {{ short: string, all: string }}
 */
export function membersInWords(team, room = Infinity) {
  const groups = groupsOf(team);
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  if (!total) return { short: 'No members', all: 'No members' };
  const head = `${total} ${total === 1 ? 'member' : 'members'}: `;
  /** @param {number} named how many groups are named; the rest are counted */
  const say = named => {
    const rest = groups.slice(named).reduce((sum, g) => sum + g.count, 0);
    return head + groups.slice(0, named).map(g => `${g.count} ${g.does}`).join(', ') + (rest ? `, +${rest} more` : '');
  };
  const all = say(groups.length);
  let named = groups.length;
  while (named > 1 && say(named).length > room) named--;
  return { short: say(named), all };
}
