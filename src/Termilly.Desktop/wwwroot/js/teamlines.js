// @ts-check
// A team's lines and the saved team members they link (js/teamstate.js): a line is a member, by its id, and when it
// starts in that team; everything else is the member's. The host fills each line from its member when it sends the
// teams (Teams/LinkedTeams.cs); these say the same in the page while a team is being changed.

import { teams, memberById } from './teamstate.js';
import { roleWord } from './teamroles.js';

/** @typedef {import('./teamstate.js').TeamMember} TeamMember */
/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */
/** @typedef {{ member: TeamMember, takenBy: string | null }} Addable takenBy: the role a team has already, so this one can't join */

/**
 * A member as a team's line: its details, and when it starts in that team.
 * @param {TeamMember} m
 * @param {string} [starts]
 * @returns {TeamMemberSpec}
 */
export const lineOf = (m, starts = m.starts) => ({
  role: m.role, agent: m.agent, model: m.model, effort: m.effort, starts, instructions: m.instructions ?? null,
  defaultVersion: m.defaultVersion ?? null, specialist: m.specialist ?? null, member: m.id,
});

/** A line as its member is now; a line linking none (an older team's) as it is. @param {TeamMemberSpec} line */
export function shownLine(line) {
  const m = memberById(line.member);
  return m ? lineOf(m, line.starts) : line;
}

/** What a line is called: its member's name, else the specialist's or its role's. @param {TeamMemberSpec} line */
export const lineName = line => memberById(line.member)?.name ?? (line.specialist?.name || roleWord(line.role));

/** The role a line holds in its team: a team has one member of each of our roles; a specialist holds none. @param {TeamMemberSpec} line */
const heldRole = line => (line.specialist ? null : line.role);

/**
 * The saved members that can join a team: not in it yet, each with the role that keeps it out, when the team (or a
 * member picked with it) holds that role already, as the host refuses a second.
 * @param {TeamMemberSpec[]} lines the team's lines
 * @param {TeamMember[]} members the saved members
 * @param {string[]} [picked] the ids picked to join with it
 * @returns {Addable[]}
 */
export function addable(lines, members, picked = []) {
  const inTeam = new Set(lines.map(l => l.member));
  const out = members.filter(m => !inTeam.has(m.id));
  const held = new Map(lines.map(l => [heldRole(l), l.member ?? '']));
  for (const m of out) if (picked.includes(m.id) && !held.has(heldRole(m))) held.set(heldRole(m), m.id);
  held.delete(null);
  return out.map(member => {
    const holder = held.get(heldRole(member));
    return { member, takenBy: holder !== undefined && holder !== member.id ? member.role : null };
  });
}

/** The teams a member is in. @param {string} id @param {TeamDefinition[]} [list] */
export const teamsUsing = (id, list = teams.list) => list.filter(t => t.members.some(l => l.member === id));
