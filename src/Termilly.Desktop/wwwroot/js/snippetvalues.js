// @ts-check
// Reads the values Termilly knows (snippetknown.js) for a terminal, when a snippet is used there: the repository, branch
// and changed files from git (one look for all three), the folder, the selection, the last command and its output,
// the file the preview shows, and the To do task the terminal works on. A value it can't read comes back with why
// ("Not in a git repository"), for the run form to ask for it.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { wsById, tabTitle, isSsh, profileOf } from './store.js';
import { remoteGit } from './remotehost.js';
import { lastOutput } from './commands.js';
import { readClipboardText } from './sysclipboard.js';
import { everyTask, findTask } from './todo.js';
import { detailLines, statusOf, TASK_STATUS } from './todolist.js';
import { knownIn, isTodo, todoValues, lastLines, today, NAME } from './snippetknown.js';

/** Why a value isn't there, as the run form says it beside its field. */
export const WHY = Object.freeze({
  noRepo: 'Not in a git repository',
  detached: 'No branch: a commit is checked out',
  noSsh: 'Not an SSH terminal',
  noSelection: 'Nothing selected',
  noClipboard: 'Nothing copied',
  noCommand: 'No command has finished here',
  noFile: 'No file in the preview',
  noTask: 'Pick a task',
});
/** What {{changedFiles}} says with nothing to commit. */
const NOTHING_CHANGED = 'none';

/**
 * What a snippet's known names come to in a terminal: the values read, and why the others couldn't be.
 * The values filled in, why others couldn't be, and the task's names the run form offers the tasks for (one list).
 * @typedef {{ values: Record<string, string>, why: Record<string, string>, tasks?: string[] }} Known
 */

/**
 * The folder a terminal works in: where its shell is now, else where it started, else its workspace's.
 * @param {Tab} tab
 */
const folderOf = tab => tab.cwd ?? tab.startCwd ?? wsById(tab.wsId)?.cwd ?? null;

/**
 * The repository the terminal is in, from git: its name, branch and the files not committed. Null when it's in none.
 * @param {Tab} tab
 * @returns {Promise<{ name: string, branch: string | null, files: string[] } | null>}
 */
async function gitOf(tab) {
  const folder = folderOf(tab);
  if (!folder) return null;
  const m = await request(PAGE.gitviewStatus, { folder, remote: remoteGit(tab) ? tab.id : null });
  if (m.error || !m.data) return null;
  const tree = m.data;
  const files = [...tree.staged, ...tree.unstaged, ...tree.untracked, ...tree.conflicted].map(f => f.path);
  return { name: tree.name, branch: tree.detached ? null : tree.branch, files: [...new Set(files)] };
}

/**
 * The text selected in a terminal: in its screen, or in its Termilly view.
 * @param {Tab} tab
 */
function selectionIn(tab) {
  const own = tab.view?.term.getSelection();
  if (own) return own;
  const body = tab.view?.body;
  const selection = body?.ownerDocument.getSelection();
  return selection && body?.contains(selection.anchorNode) ? selection.toString() : '';
}

/**
 * The To do task a terminal works on (Implement, a team run), with its parts; null when it works on none.
 * @param {Tab} tab
 */
export const taskOfTerminal = tab => everyTask().find(({ task }) => task.terminal === tab.id && statusOf(task) !== TASK_STATUS.done)?.task ?? null;

/**
 * {{todo}} and its parts for a task.
 * @param {TodoTask} task
 */
export function valuesOfTask(task) {
  const lines = detailLines(task.details);
  return todoValues(task, {
    notes: lines.filter(l => !l.sub).map(l => l.text).filter(Boolean),
    items: lines.filter(l => l.sub).map(l => ({ text: l.text, done: !!l.done })),
  });
}

/**
 * Reads one known value; a string, or why there's none.
 * @param {string} name
 * @param {Tab} tab
 * @param {() => ReturnType<typeof gitOf>} git
 * @returns {Promise<{ value: string } | { why: string }>}
 */
async function read(name, tab, git) {
  const either = (/** @type {string | null | undefined} */ value, /** @type {string} */ why) => (value ? { value } : { why });
  switch (name) {
    case NAME.repo: return either((await git())?.name, WHY.noRepo);
    case NAME.branch: {
      const repo = await git();
      return repo ? either(repo.branch, WHY.detached) : { why: WHY.noRepo };
    }
    case NAME.changedFiles: {
      const repo = await git();
      return repo ? { value: repo.files.join('\n') || NOTHING_CHANGED } : { why: WHY.noRepo };
    }
    case NAME.folder: return either(folderOf(tab), WHY.noRepo);
    case NAME.workspace: return either(wsById(tab.wsId)?.name, WHY.noRepo);
    case NAME.terminal: return { value: tabTitle(tab) };
    case NAME.host: return either(isSsh(tab) ? profileOf(tab)?.name : null, WHY.noSsh);
    case NAME.date: return { value: today() };
    case NAME.selection: return either(selectionIn(tab), WHY.noSelection);
    case NAME.clipboard: return either(await readClipboardText().catch(() => ''), WHY.noClipboard);
    case NAME.lastCommand: return either(tab.lastCommand?.command, WHY.noCommand);
    case NAME.lastOutput: {
      const output = lastOutput(tab);
      return either(output == null ? null : lastLines(output), WHY.noCommand);
    }
    // Loaded when asked for: the preview draws as it loads, which a test of the snippets has no page for.
    case NAME.file: return either((await import('./preview.js')).previewedFile(), WHY.noFile);
    default: return { why: WHY.noTask };
  }
}

/**
 * The task {{todo}} stands for in a terminal: the one it works on, else the one a default names ({{todo=kmxgv0hun3}}).
 * @param {Tab} tab
 * @param {{ name: string, def: string }[]} placeholders
 */
function taskFor(tab, placeholders) {
  const fixed = placeholders.find(p => isTodo(p.name) && p.def)?.def.trim();
  return taskOfTerminal(tab) ?? (fixed ? findTask(fixed)?.task ?? null : null);
}

/**
 * The known values a snippet uses, read for a terminal. The task's come from the task the terminal works on (or the
 * one its default names); with none, they're asked for (the run form, or the Termilly view's box, offers the tasks).
 * @param {{ name: string, def: string }[]} placeholders the snippet's
 * @param {{ fills: boolean, prompt: boolean }} snippet
 * @param {Tab | null} tab
 * @returns {Promise<Known>}
 */
export async function knownValues(placeholders, snippet, tab) {
  /** @type {Known} */
  const known = { values: {}, why: {} };
  const used = knownIn(placeholders.map(p => p.name), snippet);
  if (!tab || !used.length) return known;
  /** @type {ReturnType<typeof gitOf> | null} */
  let looked = null;
  const git = () => (looked ??= gitOf(tab));
  const task = used.some(isTodo) ? taskFor(tab, placeholders) : null;
  const ofTask = task ? valuesOfTask(task) : null;
  for (const name of used) {
    const got = isTodo(name) ? (ofTask ? { value: ofTask[name] } : { why: WHY.noTask }) : await read(name, tab, git);
    if ('value' in got) known.values[name] = got.value;
    else known.why[name] = got.why;
  }
  return known;
}
