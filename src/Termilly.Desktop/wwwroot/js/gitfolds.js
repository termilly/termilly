// @ts-check
// Which sections of the Git window's Changes are folded (Staged, Changes, Untracked, Conflicts), and whether a
// commit's list of files is: the same in every repository, and kept over a restart.

import { state, GROUPS } from './store.js';
import { saveSoon } from './preferences.js';

const folded = () => state.settings.uiState.gitFolded ?? [];

/** @param {string} key the section's */
export const isFolded = key => folded().includes(key);

/** The section of the files a merge couldn't settle. */
export const CONFLICTED = 'conflicted';

/** Folds a section, or opens it again. Saved without applying the settings, which would draw the diff again. @param {string} key */
export function toggleFold(key) {
  state.settings.uiState.gitFolded = isFolded(key) ? folded().filter(k => k !== key) : [...folded(), key];
  saveSoon(GROUPS.uiState);
}
