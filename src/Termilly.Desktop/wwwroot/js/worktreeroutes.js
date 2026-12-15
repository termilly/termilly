// @ts-check
// Where the work of an agent in a worktree goes (research/mockups/worktrees-finish, B): the done card lists the ways,
// one is picked, and its button does it (a merge has two: Merge, and Merge and close). Which ways a card has, which is picked first, the words, and how a long
// list of files folds. Rules only: no page.

import { SETTING_VALUES } from './constants.js';
import { DONE, MERGE_AND_CLOSE } from './worktreedonerules.js';

/** The ways (C#'s SettingValues.FinishRoute). */
export const ROUTE = SETTING_VALUES.finishRoute;
const SUGGEST = SETTING_VALUES.finishSuggest;
const KIND = SETTING_VALUES.mergeKind;
const AFTER = SETTING_VALUES.afterMerge;

/** How each merge kind reads: on the card's field, its button, and in Settings. @type {Record<string, string>} */
export const KIND_WORD = { [KIND.merge]: 'Merge', [KIND.squash]: 'Squash', [KIND.rebase]: 'Rebase' };

/** The ways in the card's order. */
const ORDER = /** @type {string[]} */ ([ROUTE.merge, ROUTE.keep, ROUTE.pullRequest, ROUTE.push, ROUTE.review, ROUTE.aside]);
/** The ways that need commits: there is nothing to merge, push or ask for without them. */
const NEED_COMMITS = new Set(/** @type {string[]} */ ([ROUTE.merge, ROUTE.pullRequest, ROUTE.push]));
/** The card states that ask where the work goes. */
const ASKING = new Set(/** @type {string[]} */ ([DONE.ready, DONE.uncommitted, DONE.conflicts]));

/**
 * The ways a card in a state has.
 * @param {string} state
 * @param {{ commits: number }} work
 * @returns {string[]}
 */
export function routesOf(state, work) {
  if (!ASKING.has(state)) return [];
  return work.commits ? ORDER : ORDER.filter(r => !NEED_COMMITS.has(r));
}

/**
 * The way picked first. The setting names one, or says the last one picked in the repository; without that, a pull
 * request when GitHub has the base branch, else a merge here (pushing would publish the base's commits too).
 * @param {{ setting: string, last: string | null, github: boolean, baseOnOrigin: boolean }} at
 */
export function suggestedRoute({ setting, last, github, baseOnOrigin }) {
  const fits = github && baseOnOrigin ? ROUTE.pullRequest : ROUTE.merge;
  if (setting === SUGGEST.merge) return ROUTE.merge;
  if (setting === SUGGEST.pullRequest) return github ? ROUTE.pullRequest : ROUTE.merge;
  return last && ORDER.includes(last) ? last : fits;
}

/** What each way's button says. @type {Record<string, string>} */
const BUTTON = {
  [ROUTE.merge]: KIND_WORD[KIND.merge], [ROUTE.keep]: 'Keep working', [ROUTE.pullRequest]: 'Open a pull request', [ROUTE.push]: 'Push',
  [ROUTE.review]: 'Start the review', [ROUTE.aside]: 'Set aside',
};

/**
 * The button of the picked way. A merge that would conflict asks the agent to bring the branch up to date instead.
 * @param {string} route
 * @param {{ state: string, agent: string }} at agent: the agent's short name
 */
export const buttonOf = (route, { state, agent }) => (route === ROUTE.merge && state === DONE.conflicts ? `Ask ${agent} to update the branch` : BUTTON[route] ?? '');

/**
 * The picked way's second button, beside its own: only a merge has one, to close the terminal too. Not while files
 * aren't committed: they would keep the worktree from going once the terminal had closed.
 * @param {string} route
 * @param {{ state: string }} at
 */
export const closeButtonOf = (route, { state }) => (route === ROUTE.merge && state !== DONE.conflicts && state !== DONE.uncommitted ? MERGE_AND_CLOSE : '');

/**
 * What a merge leaves (SettingValues.AfterMerge). Merge keeps the terminal, to prompt again and merge the next round;
 * Merge and close closes it, and the worktree with it, the setting saying whether the branch goes too.
 * @param {{ close: boolean, setting: string | null }} at
 */
export const afterMergeOf = ({ close, setting }) => (!close ? AFTER.keep : setting === AFTER.keep ? AFTER.remove : setting);

/** Each way's row: what it is, and what it means. The merge row's target follows its title. @type {Record<string, { title: string, small: string }>} */
const ROW = {
  [ROUTE.merge]: { title: 'Merge into', small: 'On this computer. Nothing is pushed.' },
  [ROUTE.keep]: { title: 'Keep working on this branch', small: 'Merge or open a request later.' },
  [ROUTE.pullRequest]: { title: 'Open a pull request', small: 'Pushes the branch to origin.' },
  [ROUTE.push]: { title: 'Push the branch only', small: 'For your own review or CI.' },
  [ROUTE.review]: { title: 'Review first', small: 'This card comes back with its notes.' },
  [ROUTE.aside]: { title: 'Set aside for later', small: 'Closes the terminal. The worktree stays.' },
};

/**
 * A way's row.
 * @param {string} route
 * @param {string} base the branch the folder is on
 */
export const rowOf = (route, base) => (route === ROUTE.merge && !base ? { ...ROW[route], title: 'Merge' } : ROW[route]);

/** @typedef {{ path: string, added: number, removed: number }} WorkFile */

/** How many files a card shows before Show all. */
export const SHOWN_FILES = 6;

/** @param {WorkFile} f */
const linesOf = f => f.added + f.removed;

/**
 * The files a card shows folded: all of up to six; of more, the six with most lines changed, and the rest counted. The
 * totals are of all of them.
 * @param {WorkFile[]} files
 */
export function foldFiles(files) {
  const added = files.reduce((n, f) => n + f.added, 0);
  const removed = files.reduce((n, f) => n + f.removed, 0);
  if (files.length <= SHOWN_FILES) return { shown: files, more: 0, added, removed };
  const shown = [...files].sort((a, b) => linesOf(b) - linesOf(a)).slice(0, SHOWN_FILES);
  return { shown, more: files.length - SHOWN_FILES, added, removed };
}

/**
 * Show all's list: the files by folder, folders in order, a file's name in it; only those whose path has the filter.
 * @param {WorkFile[]} files
 * @param {string} filter
 * @returns {{ folder: string, files: (WorkFile & { name: string })[] }[]}
 */
export function filesByFolder(files, filter) {
  const wanted = filter.trim().toLowerCase();
  /** @type {Map<string, (WorkFile & { name: string })[]>} */
  const folders = new Map();
  for (const f of files) {
    if (wanted && !f.path.toLowerCase().includes(wanted)) continue;
    const cut = f.path.lastIndexOf('/');
    const folder = cut < 0 ? '' : f.path.slice(0, cut);
    const list = folders.get(folder) ?? [];
    list.push({ name: f.path.slice(cut + 1), ...f });
    folders.set(folder, list);
  }
  return [...folders.keys()].sort().map(folder => ({ folder, files: /** @type {(WorkFile & { name: string })[]} */ (folders.get(folder)) }));
}
