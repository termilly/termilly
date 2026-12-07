// @ts-check
// Agent team members' terminals, which the host asks the page to open, type into and close (Features/Teams.cs). Each run
// has two workspaces of its own, never in the sidebar and never saved: the terminals you show on the run's page, and
// the hidden ones, which run all the same. Members start hidden unless the run was started with them shown.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, on, emit, newId, defaultProfile, runningAgent, sourceOf, EVENTS } from './store.js';
import { newTab, closeTab, moveTab, lendLayer, rehomeTab } from './panes.js';
import { commandLine } from './quoting.js';
import { beforeEnter } from './enterwait.js';
import { AGENT_STATE, PROFILE_ICON, PROFILE_SOURCE, TEAM_ACTION } from './constants.js';
import { agentWords } from './teamagentwords.js';
import { teamAction, TEAM_ID } from './teamstate.js';
import { showToast, TOAST } from './toasts.js';

/** What a member's terminal has in its environment: its MCP server offers the team tools (Shared/HookMessage.cs). */
const TEAM_ENV = 'TERMILLY_TEAM';
const PASTE = Object.freeze({ start: '\x1b[200~', end: '\x1b[201~' });
const SPACE_COLOR = '#5ec4b6';

/**
 * A run's workspace: its shown terminals, or its hidden ones; made when first needed.
 * @param {string} run
 * @param {boolean} shown
 * @returns {Workspace}
 */
export function teamSpace(run, shown) {
  const found = state.teamSpaces.find(w => w.team?.run === run && w.team.shown === shown);
  if (found) return found;
  const ws = /** @type {Workspace} */ ({ id: newId(TEAM_ID), name: shown ? 'Team' : 'Team (hidden)', color: SPACE_COLOR, cwd: null, focusId: null, root: null, team: { run, shown } });
  state.teamSpaces.push(ws);
  return ws;
}

/**
 * A member's terminal, when it's open.
 * @param {string} run
 * @param {string} member
 */
export const memberTab = (run, member) => [...state.tabs.values()].find(t => t.team?.run === run && t.team.member === member) ?? null;

/**
 * The shell a member starts in: the default one when it's a shell on this computer, else the first that is. Its worktree
 * is here, and so is Termilly's pipe: an SSH host's or a container's shell wouldn't reach either.
 */
function localProfile() {
  const id = defaultProfile();
  const isLocal = (/** @type {SessionProfile | undefined} */ p) => !!p && sourceOf(p) === PROFILE_SOURCE.local;
  const picked = state.profiles.find(p => p.id === id);
  return isLocal(picked) ? picked : state.profiles.find(isLocal) ?? null;
}

onHost(HOST.teamOpen, m => {
  const ws = teamSpace(m.run, m.shown);
  const profile = localProfile();
  if (!profile) return showToast({ text: `${m.name} can't start: there's no shell on this computer to start it in`, state: TOAST.failed });
  const shell = profile?.shellIcon ?? profile?.icon ?? PROFILE_ICON.powerShell;
  const tab = newTab({ wsId: ws.id, profile: profile?.id, cwd: m.folder, name: m.name, command: commandLine(agentWords(m), shell), env: { [TEAM_ENV]: m.run }, team: { run: m.run, member: m.member } });
  send(PAGE.teamMemberOpened, { run: m.run, member: m.member, pane: tab.id, launch: m.launch });
  emit(EVENTS.teams);
});

/** Lines waiting for a member's open permission prompt to be answered. @type {Set<() => void>} */
const held = new Set();

/**
 * Once a terminal's agent has no open permission prompt: what's typed into one answers it.
 * @param {Tab} tab
 * @returns {Promise<void>}
 */
async function promptAnswered(tab) {
  while (state.tabs.get(tab.id) === tab && tab.agent?.state === AGENT_STATE.needsInput) {
    await new Promise(resolve => { held.add(() => resolve(undefined)); });
  }
}

/** Those waiting look again: an agent moved on, or a terminal closed. */
function lookAgain() {
  const waiting = [...held];
  held.clear();
  for (const go of waiting) go();
}
on(EVENTS.agent, lookAgain);
on(EVENTS.tabClosed, lookAgain);

/** Each terminal's line being typed now, so the next waits for its Enter. @type {WeakMap<Tab, Promise<void>>} */
const typing = new WeakMap();

onHost(HOST.teamType, m => {
  const tab = state.tabs.get(m.pane);
  if (tab) typing.set(tab, (typing.get(tab) ?? Promise.resolve()).then(() => typeLine(tab, m.text)));
});

/**
 * Types a line into a member's agent and sends it.
 * @param {Tab} tab
 * @param {string} text
 */
async function typeLine(tab, text) {
  await promptAnswered(tab);
  // Only into its agent: one that ended leaves its shell there, which would run the line as a command.
  if (state.tabs.get(tab.id) !== tab || !runningAgent(tab)) return;
  // Pasted, then Enter once the agent has taken it in (an Enter in the paste only adds a line).
  send(PAGE.input, { id: tab.id, data: `${PASTE.start}${text.replace(/\s*\r?\n\s*/g, ' ')}${PASTE.end}` });
  await beforeEnter(tab);
  await promptAnswered(tab);
  // Its agent may have ended meanwhile: the Enter would run the line in its shell.
  if (state.tabs.get(tab.id) === tab && runningAgent(tab)) send(PAGE.input, { id: tab.id, data: '\r' });
}

onHost(HOST.teamClose, m => {
  const tab = state.tabs.get(m.pane);
  if (tab) closeTab(tab);
});

on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => {
  if (tab.team) send(PAGE.teamMemberClosed, { pane: tab.id });
});

/**
 * Shows a member's terminal on the run's page, or hides it (it keeps running either way).
 * @param {string} run
 * @param {string} member
 * @param {boolean} shown
 */
export function showMember(run, member, shown) {
  const tab = memberTab(run, member);
  if (tab) {
    moveTab(tab, teamSpace(run, shown).id, { follow: false });
    rehomeTab(tab); // the run's page may be in a window of its own
  }
  teamAction(run, TEAM_ACTION.show, { member, shown }).catch(() => {});
  emit(EVENTS.teams);
}

/**
 * Puts a run's shown terminals in a place on the run's page.
 * @param {string} run
 * @param {HTMLElement} place
 */
export const lendTerminals = (run, place) => lendLayer(teamSpace(run, true), place);
