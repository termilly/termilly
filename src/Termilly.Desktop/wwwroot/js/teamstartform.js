// @ts-check
// What a new team run's start form keeps while the page redraws (js/teamstart.js): the workspace it's for, what was typed
// and picked.

import { state, lastFolderOf, on, emit, EVENTS } from './store.js';
import { repoOf } from './gitstatus.js';

/** Where a run's work comes from: To do tasks and issues are picked on the page, files and a saved goal come in prefilled. */
export const START_SOURCE = Object.freeze({ todo: 'todo', issues: 'issues', files: 'files', saved: 'saved' });

/**
 * What the start form keeps while the page redraws: the workspace it's for, what was typed and picked.
 * picked: To do tasks by id; issues: GitHub issues by number, added to To do when the run starts.
 */
export const form = {
  /** What the run is called, as you typed it: its sidebar row's name, and the run's once started. */ caption: '',
  ws: '', goal: '', team: '', folder: '', branch: '', check: '', show: false,
  /** Members run every command without asking: off unless switched on, or a saved goal had it. */ allowEverything: false,
  /** @type {string} */ source: START_SOURCE.todo,
  search: '',
  /** @type {Set<string>} */ picked: new Set(),
  /** @type {Map<number, import('./github.js').IssueRow>} */ issues: new Map(),
  /** Markdown files, by path: read when the run starts. @type {string[]} */ files: [],
  /** Said under the goal after a saved goal was opened with something left out. */ note: '',
  /** What a saved goal's issues being asked of GitHub is waiting on: Start waits for it, so it never counts closed issues in. @type {Promise<void>} */ checking: Promise.resolve(),
  /** The check is typed, or a saved goal's: none is offered in its place. */ ownCheck: false,
  /** You typed or cleared the check yourself: the host keeps it for the repository. */ typedCheck: false,
  /** The folder's check being asked for: Start waits for it. @type {Promise<void>} */ offering: Promise.resolve(),
  /** Which draft this is: it changes when the form starts over, so an answer to an earlier one can be told apart. */ draft: 0,
  /** How long each file was when it was added, by path (a saved goal's files are counted when they are next added). @type {Map<string, number>} */ lines: new Map(),
};

/**
 * The folder a run starts in by default: the workspace's focused terminal's, else the workspace's own.
 * @param {Workspace} ws
 */
function folderOf(ws) {
  const tab = ws.focusId ? state.tabs.get(ws.focusId) : null;
  return (tab ? lastFolderOf(tab) : null) ?? ws.cwd ?? '';
}

/**
 * Begins a new run's form for a workspace: another workspace than last time starts it empty.
 * @param {Workspace} ws
 */
export function beginStart(ws) {
  if (form.ws === ws.id) return;
  form.draft++;
  form.checking = Promise.resolve(); // the old draft's check is not waited for: its answer is dropped
  // Allow everything never carries over to a new draft: each run's is switched on for it.
  Object.assign(form, { ws: ws.id, caption: '', goal: '', folder: folderOf(ws), branch: '', check: '', allowEverything: false, ownCheck: false, typedCheck: false, offering: Promise.resolve(), search: '', note: '', source: START_SOURCE.todo });
  form.picked.clear();
  form.issues.clear();
  form.files = [];
  form.lines.clear();
}

/**
 * What a way in fills the start page with: each field is optional; a saved goal fills what the others leave out.
 * @typedef {{ goal?: string, team?: string, folder?: string, branch?: string, check?: string, tasks?: string[], files?: string[],
 *   issues?: import('./github.js').IssueRow[], allowEverything?: boolean }} StartFill
 * @typedef {StartFill & { saved?: StartFill }} StartPrefill
 */

/**
 * Opens the start page's form for a workspace. With a prefill the form starts over and takes it; with none it stays as it
 * was when it's the same workspace's.
 * @param {string} wsId
 * @param {StartPrefill} [prefill]
 */
export function openStart(wsId, prefill) {
  const ws = state.workspaces.find(w => w.id === wsId);
  if (!ws) return;
  if (!prefill) return beginStart(ws);
  form.ws = '';
  beginStart(ws);
  const { saved, ...own } = prefill;
  const fill = { ...saved, ...own };
  // The team and the switches are the draft's too: an unrelated earlier one must not carry over.
  Object.assign(form, { goal: fill.goal ?? '', branch: fill.branch ?? '', check: fill.check ?? '', ownCheck: !!fill.check, team: fill.team ?? '', show: false,
    allowEverything: !!fill.allowEverything, note: '' });
  if (fill.folder) form.folder = fill.folder;
  for (const id of fill.tasks ?? []) form.picked.add(id);
  for (const issue of fill.issues ?? []) form.issues.set(issue.number, issue);
  form.files = [...(fill.files ?? [])];
  form.lines.clear();
  emit(EVENTS.teamPage); // its row in the sidebar takes the new words
}

/** What the form holds now, as plain values. */
export const startFormOf = () => ({ ws: form.ws, caption: form.caption, goal: form.goal, team: form.team, folder: form.folder, branch: form.branch, check: form.check, show: form.show,
  allowEverything: form.allowEverything, files: [...form.files], tasks: [...form.picked], issues: [...form.issues.keys()] });


/** How many of the goal's words name a draft with no caption. */
const DRAFT_WORDS = 3;

/** The draft's name in the sidebar: its caption, else the goal's first words; empty with neither. */
export const draftName = () => form.caption.trim() || form.goal.trim().split(/\s+/).slice(0, DRAFT_WORDS).join(' ');

/**
 * The workspace a draft is kept for: its row stays there after the page moves on to another workspace, until it's
 * started or put away (discardDraft).
 */
export const draftWorkspace = () => form.ws;

/**
 * Puts a workspace's draft away: its words go, and its row with them.
 * @param {string} wsId
 */
export function discardDraft(wsId) {
  if (form.ws !== wsId) return;
  form.ws = '';
  form.draft++; // a Start still waiting on GitHub for it starts nothing (teamstartrun.js)
  emit(EVENTS.teamPage);
}

// A draft's workspace closed: the draft goes with it.
on(EVENTS.workspaces, () => {
  if (form.ws && !state.workspaces.some(w => w.id === form.ws)) discardDraft(form.ws);
});

/** The repository the picked folder is in, for its issues: its root when it's been looked at, else the folder. */
export const issueRoot = () => repoOf(form.folder.trim())?.root ?? form.folder.trim();
