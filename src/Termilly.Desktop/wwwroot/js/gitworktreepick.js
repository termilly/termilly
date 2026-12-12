// @ts-check
// The Git window's worktree picker, as rules (js/gitworktrees.js draws it): when the title offers it, which group a
// worktree is in (your folder, those a terminal works in, a team run's, those nothing uses), what its row is called
// and what it says at its end. No DOM.

import { AGENT_STATE } from './constants.js';

/** @typedef {import('./gitcleanup.js').Worktree} Worktree */
/**
 * A terminal working in a worktree: its name, its agent's state in words ('' for none), and what finds it again.
 * @typedef {{ name: string, state: string, key: string }} WorkTerminal
 */
/**
 * What the window knows beside git: whether it's on a server (whose folders hold none of this computer's terminals
 * or runs), the terminal working in a worktree, and the team run a worktree is of (its id and name; `task` is its
 * task's title, null for the run's own branch).
 * @typedef {{ remote: boolean, terminalIn: (w: Worktree) => WorkTerminal | null,
 *   runOf: (w: Worktree) => { id: string, run: string, task: string | null } | null }} PickLook
 */
/**
 * A worktree's row: what it's called, its branch (a detached one's commit), its terminal's state, its uncommitted
 * files, whether the window shows it, whether it's the repository's own folder, and its terminal's key.
 * @typedef {{ path: string, label: string, branch: string, state: string, changes: number, current: boolean,
 *   own: boolean, terminal: string | null }} PickRow
 */
/** @typedef {{ heading: string, rows: PickRow[] }} PickGroup */

/** The groups' headings; a team run's is runHeading. */
export const GROUP = Object.freeze({ own: 'Your folder', agents: 'Agents\' worktrees', none: 'No terminal', remote: 'Worktrees' });
/** @param {string} name the run's */
export const runHeading = name => `Team run: ${name}`;
/** What a run's own worktree is called, where its tasks' work lands. */
const RUN_BRANCH = 'The run\'s branch';
/** How much of a commit's hash stands in for a branch. */
const SHORT_HASH = 7;

/** An agent's state, in the words a terminal's status bar uses. */
const STATE_WORD = Object.freeze({
  [AGENT_STATE.working]: 'Working', [AGENT_STATE.needsInput]: 'Needs you', [AGENT_STATE.done]: 'Done', [AGENT_STATE.error]: 'Failed',
});
/** @param {string | null | undefined} agentState */
export const stateWord = agentState => /** @type {Record<string, string>} */ (STATE_WORD)[agentState ?? ''] ?? '';

/** @param {string} path */
const folderName = path => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path;

/** The worktrees there is something to show of: one whose folder is gone has nothing. @param {Worktree[]} worktrees */
const shown = worktrees => worktrees.filter(w => !w.prunable);

/** Whether the title offers the picker: only with another worktree to go to. @param {Worktree[]} worktrees */
export const offersPicker = worktrees => shown(worktrees).length > 1;

/**
 * @param {Worktree} w
 * @param {string} label
 * @param {WorkTerminal | null} [terminal]
 * @returns {PickRow}
 */
const row = (w, label, terminal = null) => ({
  path: w.path, label, branch: w.branch ?? w.head.slice(0, SHORT_HASH), state: terminal?.state ?? '', changes: w.changes,
  current: w.current, own: w.main, terminal: terminal?.key ?? null,
});

/**
 * The picker's groups, in the order shown; one with no rows is left out.
 * @param {Worktree[]} worktrees
 * @param {PickLook} look
 * @returns {PickGroup[]}
 */
export function pickGroups(worktrees, look) {
  /** @type {PickGroup} */
  const own = { heading: GROUP.own, rows: [] };
  /** @type {PickGroup} */
  const agents = { heading: GROUP.agents, rows: [] };
  /** @type {PickGroup} */
  const none = { heading: look.remote ? GROUP.remote : GROUP.none, rows: [] };
  /** @type {Map<string, PickGroup>} */
  const runs = new Map();
  for (const w of shown(worktrees)) {
    if (w.main) {
      own.rows.push(row(w, folderName(w.path))); // the repository's own folder, whichever worktree the window shows
      continue;
    }
    const of = look.remote ? null : look.runOf(w);
    const terminal = look.remote ? null : look.terminalIn(w);
    if (of) {
      const group = runs.get(of.id) ?? { heading: runHeading(of.run), rows: [] };
      runs.set(of.id, group);
      // The run's own branch first, then its tasks as git lists them.
      if (of.task === null) group.rows.unshift(row(w, RUN_BRANCH, terminal)); else group.rows.push(row(w, of.task, terminal));
    } else if (terminal) {
      agents.rows.push(row(w, terminal.name, terminal));
    } else {
      none.rows.push(row(w, folderName(w.path)));
    }
  }
  return [own, agents, ...runs.values(), none].filter(g => g.rows.length);
}

/** What a row says at its end: its terminal's state and its uncommitted files. @param {PickRow} r */
export const rowHint = r => [r.state, r.changes ? `${r.changes} changed` : ''].filter(Boolean).join(' · ');
