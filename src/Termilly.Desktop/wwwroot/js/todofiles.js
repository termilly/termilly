// @ts-check
// The files and pictures attached to To do tasks: the host keeps a copy of each (TaskFiles.cs), in a folder named after
// its task, and the task keeps its name. Whatever brings them (the page's Attach, a paste, a drop, a terminal's output, an
// agent that finished) comes through attach. A file taken off stays on disk until a later start, for Undo.

import { PAGE } from './protocol.js';
import { send, request, requestWithFiles } from './host.js';
import { PROFILE_ICON } from './constants.js';
import { inWsl } from './quoting.js';
import { joinPath } from './filepaths.js';
import { toastHere, TOAST, UNDO } from './toasts.js';
import { teamRunHolding } from './teamstate.js';
import { LOCKED_WHY } from './todolock.js';
import { addTasks, findTask, removeTask, updateTask } from './todo.js';
import { filesWords } from './todolist.js';
import { EVENT, withEvent } from './todohistory.js';
import { isPicture, lineCount, pastedName, withoutMention } from './todofilenames.js';

/**
 * What's attached: files the system handed over (their paths go with them on Windows), paths, files that are only their
 * content (a pasted picture), or text with a name.
 * @typedef {{ dropped?: File[], paths?: string[], content?: File[], text?: { name: string, text: string }, pick?: boolean }} Attachment
 *   pick: the host asks for files in its own dialog
 */
/** @typedef {import('./todorun.js').RunPlace} RunPlace */
/** @typedef {{ files: { name: string, size: number }[], error?: string | null }} Added */

/** Where the host keeps them; '' until it says. */
let folder = '';

/** Asks the host where the files are, once the lists are in (js/todopanel.js initTodo). */
export async function initTaskFiles() {
  folder = (await request(PAGE.taskFilesFolder)).folder ?? '';
}

/** A file's content as the host takes it. @param {File} file @returns {Promise<string>} */
const base64Of = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/**
 * Files that are only their content, one after the other.
 * @param {string} task
 * @param {File[]} files
 * @returns {Promise<Added[]>}
 */
async function writeEach(task, files) {
  /** @type {Added[]} */
  const added = [];
  for (const file of files) {
    try {
      added.push(await request(PAGE.taskFilesWrite, { task, name: pastedName(file.name), data: await base64Of(file) }));
    } catch (e) {
      // It went while it was read: the others still come.
      if (!(e instanceof DOMException)) throw e;
      added.push({ files: [], error: `${file.name} couldn’t be read.` });
    }
  }
  return added;
}

/**
 * Has the host keep what's attached.
 * @param {string} task
 * @param {Attachment} what
 * @returns {Promise<Added[]>}
 */
async function keep(task, { dropped, paths, content, text, pick }) {
  /** @type {Added[]} */
  const added = [];
  if (dropped?.length) added.push(await requestWithFiles(PAGE.taskFilesAdd, { task }, dropped) ?? { files: [] });
  if (paths?.length) added.push(await request(PAGE.taskFilesAdd, { task, paths }));
  if (content?.length) added.push(...await writeEach(task, content));
  if (text) added.push(await request(PAGE.taskFilesWrite, { task, name: text.name, text: text.text }));
  if (pick) added.push(await request(PAGE.taskFilesPick, { task }));
  return added;
}

/**
 * Attaches files to a task, wherever it is by the time they're kept; one that can't be says why.
 * @param {string} id
 * @param {Attachment} what
 * @param {{ by?: string, unsaid?: boolean }} [options] by: the agent that attaches them; unsaid: nothing in its history (the
 *   task was made from them, which is there already)
 * @returns {Promise<{ names: string[], error: string | null }>} the names they got
 */
export async function attach(id, what, { by, unsaid = false } = {}) {
  const added = await keep(id, what);
  const error = added.find(a => a.error)?.error ?? null;
  const lines = what.text ? { lines: lineCount(what.text.text) } : {};
  const who = by ? { by } : {};
  const files = added.flatMap(a => a.files).map(file => ({ name: file.name, size: file.size, ...lines, ...who }));
  if (error) toastHere({ text: error, state: TOAST.failed });
  const found = findTask(id);
  if (!found || !files.length) return { names: [], error };
  // A team run can take the task while they're copied.
  if (teamRunHolding(found.task)) {
    toastHere({ text: `Not attached: ${LOCKED_WHY.toLowerCase()}`, state: TOAST.failed });
    return { names: [], error: LOCKED_WHY };
  }
  const names = files.map(file => file.name);
  const { history } = found.task;
  updateTask(found.ref, id, {
    files: [...(found.task.files ?? []), ...files],
    history: unsaid ? history : withEvent(history, { at: Date.now(), what: EVENT.attached, name: names.join(', '), ...who }),
  });
  return { names, error };
}

/**
 * Makes a task with files on top of a list; none when not one of them could be attached (it's said why).
 * @param {import('./todo.js').ListRef} ref
 * @param {Parameters<typeof addTasks>[1][number]} task
 * @param {Attachment} what
 * @returns {Promise<string | null>} the task's id
 */
export async function addTaskWith(ref, task, what) {
  const [id] = addTasks(ref, [task]);
  if (!id) return null;
  const made = findTask(id)?.task;
  const { names } = await attach(id, what, { unsaid: true });
  if (names.length) return id;
  const now = findTask(id);
  // One changed meanwhile is the user's by now.
  if (now && now.task === made) removeTask(now.ref, id);
  return null;
}

/**
 * Takes a file off a task, with Undo. Its mentions stay as words; Undo makes them links again unless the description was
 * changed since.
 * @param {string} id
 * @param {string} name
 */
export function removeFile(id, name) {
  const found = findTask(id);
  const at = found?.task.files?.findIndex(file => file.name === name) ?? -1;
  if (!found || at < 0 || teamRunHolding(found.task)) return;
  const files = found.task.files ?? [];
  const before = found.task.details;
  const after = withoutMention(before, name);
  const left = files.filter(file => file.name !== name);
  updateTask(found.ref, id, { files: left.length ? left : undefined, details: after });
  toastHere({ text: `Removed ${name}`, state: TOAST.done, action: { label: UNDO, run: () => putBack(id, files[at], at, { before, after }) } });
}

/**
 * Undo of removeFile.
 * @param {string} id
 * @param {TaskFile} file
 * @param {number} at
 * @param {{ before: string | undefined, after: string | undefined }} details
 */
function putBack(id, file, at, { before, after }) {
  const now = findTask(id);
  if (!now || teamRunHolding(now.task) || now.task.files?.some(f => f.name === file.name)) return;
  const files = [...(now.task.files ?? [])];
  files.splice(at, 0, file);
  updateTask(now.ref, id, { files, details: now.task.details === after ? before : now.task.details });
}

/**
 * Takes files off a task at once, without a word: what they were attached for isn't happening.
 * @param {string} id
 * @param {readonly string[]} names
 */
export function takeOff(id, names) {
  const found = findTask(id);
  if (!found) return;
  const left = (found.task.files ?? []).filter(file => !names.includes(file.name));
  updateTask(found.ref, id, { files: left.length ? left : undefined });
}

/** Opens a task's file in its own app. @param {string} task @param {string} name */
export const openFile = (task, name) => send(PAGE.taskFilesOpen, { task, name });

// ---- Pictures ----

/** More pictures held than this, and they're asked for again: each is the whole picture. */
const MAX_PICTURES = 40;
/** @type {Map<string, string>} by task and name; '' when it can't be shown */
const pictures = new Map();
/** @type {Map<string, Set<() => void>>} those asked for, and who waits for them */
const asked = new Map();

/**
 * A task's picture, to show: a data: address, '' when it's a file the page can't show, or null until it comes.
 * @param {string} task
 * @param {string} name
 * @param {() => void} redraw once it comes
 */
export function pictureOf(task, name, redraw) {
  if (!isPicture(name)) return '';
  const key = `${task}/${name}`;
  const known = pictures.get(key);
  if (known !== undefined) return known;
  const waiting = asked.get(key);
  if (waiting) {
    waiting.add(redraw);
    return null;
  }
  asked.set(key, new Set([redraw]));
  request(PAGE.taskFilesPicture, { task, name }).then(answer => {
    if (pictures.size >= MAX_PICTURES) pictures.delete(/** @type {string} */ (pictures.keys().next().value));
    pictures.set(key, answer.picture ?? '');
    const all = asked.get(key) ?? [];
    asked.delete(key);
    for (const done of all) done();
  });
  return null;
}

// ---- For agents ----

/**
 * A path as an agent in a place reaches it: a shell in WSL has the drives elsewhere.
 * @param {string} path
 * @param {RunPlace | null} place
 */
const reached = (path, place) => ((place?.profile.shellIcon ?? place?.profile.icon) === PROFILE_ICON.wsl ? inWsl(path) : path);

/** Whether a task's files can go with it to a place: they're on this computer. @param {RunPlace | null} place */
const goTo = place => !!folder && !place?.server;

/**
 * The paths of a task's files, as an agent in a place reaches them; none on a server.
 * @param {TodoTask} task
 * @param {RunPlace | null} [place]
 * @param {readonly string[]} [names] only these
 */
export const pathsFor = (task, place = null, names) => (goTo(place)
  ? (task.files ?? []).filter(file => !names || names.includes(file.name)).map(file => reached(joinPath(joinPath(folder, task.id), file.name), place)) : []);

/**
 * The folder an agent has to read for a task's files; null when none go with it.
 * @param {TodoTask} task
 * @param {RunPlace | null} place
 */
export const readsFor = (task, place) => (goTo(place) && task.files?.length ? reached(joinPath(folder, task.id), place) : null);

/** A task's files as a team run's goal says them. @param {TodoTask} task */
export const goalFiles = task => filesWords(pathsFor(task));
