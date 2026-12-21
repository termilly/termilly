// @ts-check
// The clones under way: one New workspace runs (RepoClone.cs) and one typed in a shell (js/shellclones.js finds it).
// Each says how far git got (js/cloneprogress.js); the status bars and the dialog show them (EVENTS.clones). A clone
// that ended well shows a moment longer, one that failed until the user dismisses it; a stopped one goes at once.

import { emit, newId, EVENTS } from './store.js';
import { onHost } from './host.js';
import { HOST } from './protocol.js';
import { parseProgress, cloningInto } from './cloneprogress.js';

/** Where a clone runs: in the window, for New workspace, or in a terminal's shell. */
export const CLONE_FROM = Object.freeze({ window: 'window', terminal: 'terminal' });
/** How a clone stands. */
export const CLONE_STATUS = Object.freeze({ running: 'running', done: 'done', failed: 'failed' });

/** How long a clone that ended well still shows, in ms. */
const DONE_SHOWN_MS = 5000;

/**
 * A clone: its repository's name; the folder it goes into (the window's) or its terminal (a shell's); how far it
 * got; how it stands, and why it failed.
 * @typedef {{ id: string, name: string, from: string, into: string | null, tabId: string | null, startedAt: number,
 *   progress: import('./cloneprogress.js').CloneProgress | null, status: string, message: string | null }} Clone
 */

/** @type {Clone[]} */
const list = [];

/** The clones, in the order they started. */
export const clones = () => /** @type {readonly Clone[]} */ (list);

/** The running clone into a folder (the window's), or undefined. */
export const cloneInto = (/** @type {string} */ into) => list.find(c => c.into === into && c.status === CLONE_STATUS.running);

/** The clone a terminal runs or ran, or undefined. */
export const cloneOfTab = (/** @type {string} */ tabId) => list.find(c => c.tabId === tabId);

const changed = () => emit(EVENTS.clones);

/**
 * A clone starts.
 * @param {{ name: string, from: string, into?: string | null, tabId?: string | null }} what
 * @returns {Clone}
 */
export function startClone({ name, from, into = null, tabId = null }) {
  // A terminal runs one command at a time: what it cloned before is over.
  if (tabId) removeWhere(c => c.tabId === tabId);
  const clone = { id: newId('clone'), name, from, into, tabId, startedAt: Date.now(), progress: null, status: CLONE_STATUS.running, message: null };
  list.push(clone);
  changed();
  return clone;
}

/**
 * A line of git's output for the clone: progress moves it on, its first line may name the folder better.
 * @param {Clone} clone
 * @param {string} line
 */
export function cloneLine(clone, line) {
  const read = parseProgress(line);
  // Only Receiving says how much came: the steps after it keep saying so.
  const progress = read && !read.amount && clone.progress?.amount ? { ...read, amount: clone.progress.amount } : read;
  const named = progress ? null : cloningInto(line);
  if (progress && !sameProgress(progress, clone.progress)) clone.progress = progress;
  else if (named && named !== clone.name) clone.name = named;
  else return;
  changed();
}

/**
 * @param {import('./cloneprogress.js').CloneProgress} a
 * @param {import('./cloneprogress.js').CloneProgress | null} b
 */
const sameProgress = (a, b) => !!b && a.step === b.step && a.percent === b.percent && a.amount === b.amount && a.speed === b.speed;

/**
 * A clone ended: well, it failed (with git's reason), or it was stopped (gone at once).
 * @param {Clone} clone
 * @param {{ ok: boolean, stopped?: boolean, message?: string | null }} how
 */
export function endClone(clone, { ok, stopped = false, message = null }) {
  if (stopped) return dismissClone(clone);
  clone.status = ok ? CLONE_STATUS.done : CLONE_STATUS.failed;
  clone.message = message;
  if (ok) setTimeout(() => dismissClone(clone), DONE_SHOWN_MS);
  changed();
}

/** A clone that ended is no longer shown. @param {Clone} clone */
export function dismissClone(clone) {
  if (removeWhere(c => c === clone)) changed();
}

/** @param {(c: Clone) => boolean} which @returns {boolean} whether any went */
function removeWhere(which) {
  const before = list.length;
  for (let i = list.length - 1; i >= 0; i--) if (which(list[i])) list.splice(i, 1);
  return list.length !== before;
}

// The window's clone says how far it got, line by line (RepoClone.cs).
onHost(HOST.repoCloneProgress, m => {
  const clone = cloneInto(m.into);
  if (clone) cloneLine(clone, m.line);
});
