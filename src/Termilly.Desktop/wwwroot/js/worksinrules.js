// @ts-check
// Where a new agent works, as rules (js/worksin.js draws the choice and acts on it): in the folder its terminal
// opened in, or in a git worktree of its own. Its workspace says which; a workspace of worktrees makes one as an
// agent's terminal opens (js/worktreeopen.js), with a placeholder's branch the first prompt then names. The box
// can change it for one terminal. When the box offers the choice, what a terminal starts as, and the branch. No DOM.

import { SETTING_VALUES } from './constants.js';

/** The two places (C#'s SettingValues.AgentWorkIn). */
export const WORKS_IN = Object.freeze({ folder: SETTING_VALUES.agentWorkIn.folder, worktree: SETTING_VALUES.agentWorkIn.worktree });

/** What the choice calls them, and says under each. */
export const WORKS_IN_LABEL = Object.freeze({ [WORKS_IN.folder]: 'This folder', [WORKS_IN.worktree]: 'Its own worktree' });
/** The same two for a workspace, whose agents are many. */
export const WORKSPACE_WORKS_IN_LABEL = Object.freeze({ [WORKS_IN.folder]: 'This folder', [WORKS_IN.worktree]: 'Their own worktree' });
export const WORKS_IN_DETAIL = Object.freeze({ [WORKS_IN.folder]: 'Beside your own changes', [WORKS_IN.worktree]: 'A new branch in a folder of its own' });

/** How branches are named until Settings say otherwise, and where the prompt's words go in a name. */
const { default: DEFAULT_NAMES, task: TASK } = SETTING_VALUES.agentBranchNames;
/** The words of a prompt a branch takes, and their length at most. */
const BRANCH_WORDS = 5;
const BRANCH_LENGTH = 40;
/** A prompt with no letters to name a branch by. */
const NO_WORDS = 'task';
/** How many names are tried when one is taken (fix-login, fix-login-2, ...). */
export const MOST_TRIES = 5;
/** How many placeholder names are tried for a terminal that opens (task-1, task-2, ...). */
export const MOST_PLACEHOLDERS = 30;

/**
 * Whether an agent's box offers the choice: it just started (no prompt yet) in a repository's folder on this
 * computer, and nothing placed it already (a worktree, a team run, the agent that started it as a worker). A worktree
 * made as the terminal opened doesn't count as placed until the first prompt: the terminal can still go to the folder.
 * @param {{ agent: string | null, remote: boolean, team: boolean, worker: boolean, inWorktree: boolean, inRepo: boolean,
 *   prompted: boolean }} at
 */
export const offered = at => !!at.agent && !at.remote && !at.team && !at.worker && !at.inWorktree && at.inRepo && !at.prompted;

/**
 * Where a terminal's agent works: what its box picked, else what its workspace says.
 * @param {string | null | undefined} picked
 * @param {string | null | undefined} workspace
 */
export function worksIn(picked, workspace) {
  const known = (/** @type {string | null | undefined} */ value) => (value === WORKS_IN.folder || value === WORKS_IN.worktree ? value : null);
  return known(picked) ?? known(workspace) ?? WORKS_IN.folder;
}

/**
 * Whether a terminal that opens gets a worktree first: its workspace's agents work in worktrees, it runs an agent
 * from its start on this computer, and nothing said where or what it runs (`plain`). One asked for in a worktree (the +
 * menu's row button) gets one whatever its workspace says, a shell too.
 * @param {{ workspace: string | null | undefined, agent: string | null, remote: boolean, plain: boolean, asked?: boolean }} at
 */
export const placedAtOpen = at => !at.remote && at.plain && (!!at.asked || (worksIn(null, at.workspace) === WORKS_IN.worktree && !!at.agent));

/**
 * Whether the + menu offers to open a terminal in a new worktree: one of this computer's, in a workspace whose folder
 * is a repository here (not a team run's, a server's or tmux's).
 * @param {{ inRepo: boolean, remote: boolean, workspaceElsewhere: boolean }} at
 */
export const worktreeOffered = at => at.inRepo && !at.remote && !at.workspaceElsewhere;

/** A new worktree asked for as a terminal opens: its branch (none: a placeholder) and base (undefined: the workspace's). @typedef {{ branch?: string | null, base?: string | null }} AskedWorktree */

/** A closed terminal's worktree, kept with it in Recently closed. @typedef {{ repo: string, path: string, branch: string, base: string | null }} SavedWorktree */
/** The agent a reopened terminal resumes (its kind), and the worktree it worked in. @typedef {{ agent: string, worktree: SavedWorktree | null }} ReopenedAgent */

/**
 * What Recently closed keeps of a terminal's worktree, or null.
 * @param {{ worktree?: { repo: string, path: string, branch: string, base?: string | null } | null }} tab
 * @returns {SavedWorktree | null}
 */
export const savedWorktreeOf = ({ worktree: wt }) => (wt ? { repo: wt.repo, path: wt.path, branch: wt.branch, base: wt.base ?? null } : null);

/** Where a reopened agent (Recently closed) resumes. */
export const REOPENED_IN = Object.freeze({
  itsWorktree: 'its-worktree', newWorktree: 'new-worktree', workspaceFolder: 'workspace-folder', whereItWas: 'where-it-was',
});

/**
 * Where a reopened agent resumes: in its worktree while that's still there (its work is in it), else where its
 * workspace's new agents work. One that worked in the folder of a workspace of folders resumes where it was.
 * @param {{ workspace: string | null | undefined, hadWorktree: boolean, worktreeThere: boolean }} at
 */
export function reopenedIn({ workspace, hadWorktree, worktreeThere }) {
  if (hadWorktree && worktreeThere) return REOPENED_IN.itsWorktree;
  if (worksIn(null, workspace) === WORKS_IN.worktree) return REOPENED_IN.newWorktree;
  return hadWorktree ? REOPENED_IN.workspaceFolder : REOPENED_IN.whereItWas;
}

/**
 * The branch of a worktree made before there is a prompt to name it by: "agent/task-1".
 * @param {string | null | undefined} names how Settings name branches
 * @param {number} n from 1
 */
export const placeholder = (names, n) => usable(names).replace(TASK, `${NO_WORDS}-${n}`);

/**
 * The first placeholder no listed branch has.
 * @param {string | null | undefined} names
 * @param {(string | null | undefined)[]} taken branches in use
 * @param {number} [from]
 */
export function freePlaceholder(names, taken, from = 1) {
  let n = from;
  while (taken.includes(placeholder(names, n))) n++;
  return n;
}

/**
 * How branches are named: what Settings say, when it has a place for the prompt's words; else as ever.
 * @param {string | null | undefined} names
 */
const usable = names => (names?.trim().includes(TASK) ? names.trim() : DEFAULT_NAMES);

/**
 * What such branches start with ("agent/"): a row names a branch without it.
 * @param {string | null | undefined} names how Settings name branches
 */
export const branchStart = names => usable(names).split(TASK)[0];

/**
 * Whether as many worktrees are in use as Settings allow (0: no limit).
 * @param {number} inUse
 * @param {number} limit
 */
export const atLimit = (inUse, limit) => limit > 0 && inUse >= limit;

/**
 * The branch a first prompt names: its first line's first words, in plain letters, where Settings' name has {task}.
 * @param {string} prompt
 * @param {string | null} [names] how Settings name branches
 */
export function branchOf(prompt, names) {
  return named(plainWords(prompt.trim().split(/\r?\n/)[0] ?? '').slice(0, BRANCH_WORDS), names);
}

/**
 * The branch called as the terminal is: the whole name its agent gave the task (js/taskname.js keeps those short), in
 * plain letters; null when it has none to name a branch by.
 * @param {string} name
 * @param {string | null} [names] how Settings name branches
 */
export function branchOfTask(name, names) {
  const words = plainWords(name);
  return words.length ? named(words, names) : null;
}

/** A text's words in plain letters: letters with marks lose them (š is s), what isn't a letter or a digit parts words. @param {string} text */
const plainWords = text => text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The branch with these words where Settings' name has {task}. @param {string[]} words @param {string | null | undefined} names */
function named(words, names) {
  const kept = [...words];
  while (kept.length > 1 && kept.join('-').length > BRANCH_LENGTH) kept.pop();
  return usable(names).replace(TASK, kept.join('-').slice(0, BRANCH_LENGTH) || NO_WORDS);
}

/** What git and the host say of a branch or folder that's there already: the next name is tried. */
export const NAME_TAKEN = /already exists/i;
/** A taken branch's next name. @param {string} branch @param {number} n from 2 */
export const numbered = (branch, n) => `${branch}-${n}`;
