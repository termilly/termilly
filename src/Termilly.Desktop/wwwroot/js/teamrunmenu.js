// @ts-check
// The + menu's "Start a team run" submenu: ways into the start page. Each entry asks the page (js/teampage.js) through
// EVENTS.startRun; Write a goal asks as the entry did before the submenu.

import { emit, EVENTS } from './store.js';
import { ICONS } from './ui.js';
import { teams } from './teamstate.js';
import { savedGoals, loadSavedGoals } from './savedgoals.js';
import { TEAM_ICON } from './teamviews.js';
import { ADD_KIND, savedFill } from './teamstartadd.js';

/** Said until the host has sent the saved goals, and when there are none. */
const LOADING = 'Loading';
const NO_SAVED_GOALS = 'No saved goals';

/**
 * The saved goals as entries: each opens the start page filled in, and shows its team.
 * @param {string | undefined} wsId
 * @returns {import('./popups.js').MenuEntry[]}
 */
function savedEntries(wsId) {
  if (!savedGoals.loaded) return [{ label: LOADING, icon: ICONS.star, disabled: true }];
  if (!savedGoals.list.length) return [{ label: NO_SAVED_GOALS, icon: ICONS.star, disabled: true }];
  return savedGoals.list.map(goal => ({
    label: goal.name, icon: ICONS.star, detail: teams.list.find(t => t.id === goal.teamId)?.name,
    action: () => emit(EVENTS.startRun, { workspace: wsId, prefill: { saved: savedFill(goal) } }),
  }));
}

/**
 * The submenu's entries for a workspace (none: the one in front).
 * @param {string | undefined} wsId
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function teamRunMenuItems(wsId) {
  loadSavedGoals();
  const add = (/** @type {string} */ kind) => () => emit(EVENTS.startRun, { workspace: wsId, add: kind });
  return [
    { label: 'Write a goal', icon: TEAM_ICON, action: () => emit(EVENTS.startRun, wsId) },
    { label: 'From a Markdown file', icon: ICONS.markdown, action: add(ADD_KIND.file) },
    { label: 'From a To do task', icon: ICONS.todo, action: add(ADD_KIND.todo) },
    { label: 'From a GitHub issue', icon: ICONS.git, action: add(ADD_KIND.issues) },
    { label: 'Saved goals', heading: true },
    ...savedEntries(wsId),
  ];
}
