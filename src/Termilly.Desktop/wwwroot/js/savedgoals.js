// @ts-check
// The goals you saved on a team run's start page, as the host keeps them (Teams/SavedGoals.cs, beside teams.json). The
// page only shows them; renaming and deleting are asked of the host, which answers once it has written.

import { PAGE, HOST } from './protocol.js';
import { send, onHost, request } from './host.js';
import { emit, EVENTS } from './store.js';

/**
 * @typedef {{ id: string, name: string, goal: string, files: string[], tasks: string[], issues: string[], teamId: string,
 *   folder: string, branch: string, check: string, allowEverything?: boolean }} SavedGoal
 */

/** What the page knows of saved goals: filled when asked, then kept up as they change. */
export const savedGoals = {
  /** @type {SavedGoal[]} */ list: [],
  loaded: false,
};

/** Asks the host for the saved goals (once; after that they come as they change). */
export function loadSavedGoals() {
  if (savedGoals.loaded) return;
  send(PAGE.savedGoalsLoad, {});
}

onHost(HOST.savedGoalsState, m => {
  savedGoals.list = /** @type {SavedGoal[]} */ (m.goals);
  savedGoals.loaded = true;
  emit(EVENTS.savedGoals);
});

/** Resolves once the host has written the change, or rejects with why not. @param {Promise<{ error?: string | null }>} answer */
const written = async answer => {
  const { error } = await answer;
  if (error) throw new Error(error);
};

/** @param {string} id @param {string} name */
export const renameSavedGoal = (id, name) => written(request(PAGE.savedGoalsRename, { id, name }));

/** @param {string} id */
export const deleteSavedGoal = id => written(request(PAGE.savedGoalsDelete, { id }));
