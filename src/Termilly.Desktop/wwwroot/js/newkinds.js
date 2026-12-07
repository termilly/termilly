// @ts-check
// What can be opened in a workspace, by kind: one list the + menu (js/newmenu.js) and the empty workspace's page
// (js/emptyworkspace.js) both read, so they always offer the same shells, agents and hosts in the same order.

import { PROFILE_SOURCE } from './constants.js';
import { AGENTS, AGENT_PROGRAMS } from './agentkinds.js';

/** Where profiles come from, in menu order (the host lists them in this order too): [source, heading]. */
export const PROFILE_SOURCES = [[PROFILE_SOURCE.local, 'Shells'], [PROFILE_SOURCE.wsl, 'WSL'], [PROFILE_SOURCE.custom, 'Your profiles'], [PROFILE_SOURCE.ssh, 'SSH hosts'],
  [PROFILE_SOURCE.docker, 'Containers'], [PROFILE_SOURCE.kubernetes, 'Kubernetes pods'], [PROFILE_SOURCE.serial, 'Serial & consoles']];

/**
 * Where a profile comes from: the host says, and the shells it found say nothing.
 * @param {{ source?: string | null } | null | undefined} profile
 */
export const sourceOf = profile => profile?.source ?? PROFILE_SOURCE.local;

/** The kinds things are made by. */
export const KIND = Object.freeze({ terminals: 'terminals', agents: 'agents', hosts: 'hosts' });

/**
 * The profile sources each kind lists (agents list the agent profiles of every source, and fixed entries).
 * @type {Readonly<Record<string, string[]>>}
 */
export const KIND_SOURCES = Object.freeze({
  [KIND.terminals]: [PROFILE_SOURCE.local, PROFILE_SOURCE.wsl, PROFILE_SOURCE.custom],
  [KIND.agents]: [],
  [KIND.hosts]: [PROFILE_SOURCE.ssh, PROFILE_SOURCE.docker, PROFILE_SOURCE.kubernetes, PROFILE_SOURCE.serial],
});

/** How many profiles get a Ctrl+Shift+digit shortcut. */
export const NUMBERED_SHORTCUTS = 9;

/**
 * A profile as these lists need it: a shell here, or a place a paired computer offers.
 * @typedef {{ id: string, name: string, source?: string | null, icon?: string | null, startCommand?: string | null }} Openable
 */

const AGENT_ICONS = Object.values(AGENTS).map(a => a.icon);

/**
 * A profile that starts a coding agent (Claude Code, Codex): its command says so here, its badge on another computer.
 * @param {Openable} profile
 */
export const isAgentProfile = profile => AGENT_PROGRAMS.includes(profile.startCommand ?? '') || AGENT_ICONS.includes(profile.icon ?? '');

/**
 * Profiles from the given sources, under each source's heading, in PROFILE_SOURCES' order; sources with none left out.
 * @template {Openable} P
 * @param {P[]} profiles
 * @param {string[]} sources
 * @returns {{ label: string, profiles: P[] }[]}
 */
export const groupBySource = (profiles, sources) => PROFILE_SOURCES
  .filter(([source]) => sources.includes(source))
  .map(([source, label]) => ({ label, profiles: profiles.filter(p => sourceOf(p) === source) }))
  .filter(g => g.profiles.length);

/**
 * A profile's Ctrl+Shift+digit (1 to 9, by its place among all profiles), or null past the ninth.
 * @param {Openable[]} profiles all of them, in order
 * @param {Openable} profile
 */
export function shortcutDigit(profiles, profile) {
  const i = profiles.indexOf(profile);
  return i >= 0 && i < NUMBERED_SHORTCUTS ? i + 1 : null;
}

/**
 * A list with one profile moved to its front.
 * @template {Openable} P
 * @param {P[]} list
 * @param {string | null | undefined} id
 */
function withFirst(list, id) {
  const i = list.findIndex(p => p.id === id);
  return i > 0 ? [list[i], ...list.filter((_, j) => j !== i)] : list;
}

/**
 * The empty workspace page's rows: shells, agents and hosts, each in the + menu's order, with the default profile
 * moved to the front of its row.
 * @template {Openable} P
 * @param {P[]} profiles
 * @param {string | null | undefined} defaultId
 * @returns {{ terminals: P[], agents: P[], hosts: P[] }}
 */
export function launcherRows(profiles, defaultId) {
  /** @param {string} kind */
  const listed = kind => groupBySource(profiles, KIND_SOURCES[kind]).flatMap(g => g.profiles);
  const terminals = listed(KIND.terminals);
  const hosts = listed(KIND.hosts);
  return {
    terminals: withFirst(terminals.filter(p => !isAgentProfile(p)), defaultId),
    agents: withFirst([...terminals, ...hosts].filter(isAgentProfile), defaultId),
    hosts: withFirst(hosts.filter(p => !isAgentProfile(p)), defaultId),
  };
}

/**
 * The + menu's groups: the agents (of every source), this computer's shells, the SSH hosts, and the containers, pods and
 * serial ports, each in the host's order.
 * @template {Openable} P
 * @param {P[]} profiles
 * @returns {{ agents: P[], terminals: P[], ssh: P[], devices: P[] }}
 */
export function newMenuGroups(profiles) {
  const { agents, terminals, hosts } = launcherRows(profiles, null);
  const isSsh = (/** @type {P} */ p) => sourceOf(p) === PROFILE_SOURCE.ssh;
  return { agents, terminals, ssh: hosts.filter(isSsh), devices: hosts.filter(p => !isSsh(p)) };
}
