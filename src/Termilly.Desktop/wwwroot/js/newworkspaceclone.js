// @ts-check
// New workspace's clone while it runs (js/newworkspacesource.js has the fields): how far git got, and the ways out.
// Escape and a click beside the dialog don't stop it (they would lose the clone); Cancel does, asking first once it
// has run a while; Run in background closes the dialog and the clone goes on in the window's status bar
// (js/clonebar.js), the workspace opening when it's done.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { on, EVENTS } from './store.js';
import { escapeHtml } from './ui.js';
import { field, find, showError } from './dom.js';
import { SOURCE, CREATE_LABEL, repoName, cloneInto, depthOf } from './newworkspacerules.js';
import { CLONE_STEPS, STEP_LABEL, STEP_TITLE, overallPercent } from './cloneprogress.js';
import { startClone, endClone, dismissClone, cloneInto as runningClone, CLONE_FROM } from './clones.js';

/** @typedef {import('./newworkspacerules.js').SourceForm} SourceForm */

/** Where the last clone went: the next one is offered there. */
const PARENT_KEY = 'termilly.cloneParent';
/** The depth last asked for: the switch offers it again. */
const DEPTH_KEY = 'termilly.cloneDepth';
/** How long Escape's note shows, in ms. */
const ESC_NOTE_MS = 2000;
/** A clone that ran this long is asked about before Cancel stops it, in ms. */
const ASK_AFTER_MS = 10000;
const ESC_NOTE = 'The clone keeps going. Use Cancel to stop it.';
const STARTING = 'Starting…';

/** @param {string} key */
function kept(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
/** @param {string} key @param {string} value */
function keep(key, value) {
  try { localStorage.setItem(key, value); } catch { /* a convenience only */ }
}

export const lastParent = () => kept(PARENT_KEY) ?? '';
export const lastDepth = () => depthOf(kept(DEPTH_KEY) ?? '');

/** The folder a clone goes into: the repository's own, in the one "Clone into" names. @param {HTMLElement} dialog */
export const cloneTarget = dialog => cloneInto(field(dialog, '[name=into]').value.trim(), field(dialog, '[name=url]').value);

/** The progress, Escape's note, the question before stopping and why a clone failed, all hidden until there is one. */
export const cloneHtml = () => `
    <div class="nw-progress" data-cloning role="status" hidden>
      <div class="nw-progress-top"><b data-step></b><span data-figures></span></div>
      <span class="cu-meter big"><i data-bar></i></span>
      <div class="nw-steps" data-steps></div>
    </div>
    <p class="nw-esc-note" data-esc-note hidden>${ESC_NOTE}</p>
    <div class="nw-stop" data-stop hidden>
      <h3>Stop the clone?</h3>
      <p class="dialog-sub" data-stop-text></p>
      <div class="dialog-actions">
        <button class="btn" data-keep data-no-enter>Keep cloning</button>
        <button class="btn primary" data-stop-now data-no-enter>Stop</button>
      </div>
    </div>
    <p class="dialog-error" data-source-error hidden></p>`;

/** The dialogs a clone runs in: each clone's progress is drawn in its own. @type {Set<{ dialog: HTMLElement, form: SourceForm }>} */
const shown = new Set();

/** @param {HTMLElement} dialog @param {import('./clones.js').Clone | undefined} clone */
function drawProgress(dialog, clone) {
  const progress = clone?.progress ?? null;
  find(dialog, '[data-step]').textContent = progress ? STEP_TITLE[/** @type {keyof typeof STEP_TITLE} */ (progress.step)] : STARTING;
  find(dialog, '[data-figures]').textContent = progress ? [`${progress.percent}%`, progress.amount, progress.speed].filter(Boolean).join(' · ') : '';
  find(dialog, '[data-bar]').style.width = `${overallPercent(progress)}%`;
  const at = progress ? CLONE_STEPS.indexOf(progress.step) : -1;
  find(dialog, '[data-steps]').innerHTML = CLONE_STEPS.map((step, i) =>
    `<span class="${i < at ? 'done' : i === at ? 'now' : ''}">${i < at ? '✓ ' : ''}${escapeHtml(STEP_LABEL[/** @type {keyof typeof STEP_LABEL} */ (step)])}</span>`).join('');
}

on(EVENTS.clones, () => {
  for (const entry of shown) {
    // Closed, or into the background: nothing to draw any more.
    if (!entry.form.cloning || !entry.dialog.isConnected) shown.delete(entry);
    else drawProgress(entry.dialog, runningClone(entry.form.cloning));
  }
});

/** The fields a running clone mustn't change. */
const LOCKED = ['[name=url]', '[name=into]', '[name=depth]', '[data-browse-into]', '[data-depth-on]'];

/**
 * Shows that a clone runs: its progress, Run in background and Cancel in place of the create button, and nothing to
 * change meanwhile.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 * @param {string | null} into the folder it goes into; null once it ended
 */
function showCloning(dialog, form, into) {
  form.cloning = into;
  if (into) shown.add({ dialog, form });
  find(dialog, '[data-cloning]').hidden = !into;
  find(dialog, '[data-ok]').hidden = !!into;
  find(dialog, '[data-background]').hidden = !into;
  if (!into) find(dialog, '[data-stop]').hidden = true;
  for (const selector of LOCKED) /** @type {HTMLInputElement} */ (find(dialog, selector)).disabled = !!into;
  if (into) drawProgress(dialog, runningClone(into));
  else find(dialog, '[data-ok]').textContent = CREATE_LABEL[SOURCE.clone];
}

/** The depth asked for: a number of commits, null for all of them, undefined when the number is no depth. @param {HTMLElement} dialog */
function chosenDepth(dialog) {
  if (find(dialog, '[data-depth-on]').getAttribute('aria-checked') !== String(true)) return null;
  return depthOf(field(dialog, '[name=depth]').value) ?? undefined;
}

/**
 * The workspace's folder: the one typed, or the one the repository was cloned into just now. Null when a clone was
 * needed and didn't happen: the dialog says why, and stays. A clone left running in the background still answers.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 * @returns {Promise<string | null>}
 */
export async function folderOf(dialog, form) {
  if (form.source !== SOURCE.clone) return field(dialog, '[name=cwd]').value;
  const error = find(dialog, '[data-source-error]');
  const url = field(dialog, '[name=url]'), into = field(dialog, '[name=into]'), count = field(dialog, '[name=depth]');
  error.hidden = true;
  const target = cloneTarget(dialog);
  const depth = chosenDepth(dialog);
  if (!url.value.trim()) return url.focus(), null;
  if (!target || form.taken) return into.focus(), null;
  if (depth === undefined) return count.focus(), null;
  const clone = startClone({ name: repoName(url.value), from: CLONE_FROM.window, into: target });
  showCloning(dialog, form, target);
  const cloned = await request(PAGE.repoClone, { url: url.value.trim(), into: target, depth });
  endClone(clone, cloned.ok ? { ok: true } : { ok: false, stopped: !!cloned.stopped, message: cloned.message });
  // Cancelled meanwhile: stopClone ended it. One that finished before the stop came is kept, and gets its workspace.
  if (!dialog.isConnected && !form.background && !cloned.ok) return null;
  showCloning(dialog, form, null);
  if (!cloned.ok) {
    // The dialog says why; a clone in the background, or whose page isn't on screen, says it in the status bar.
    if (!form.background && !dialog.closest('[hidden]')) dismissClone(clone);
    return showError(error, `It could not be cloned: ${cloned.message}`), null;
  }
  keep(PARENT_KEY, into.value.trim());
  if (depth) keep(DEPTH_KEY, String(depth));
  return cloned.path;
}

/**
 * Ends the clone the dialog started, when it was closed over one (not into the background).
 * @param {SourceForm} form
 */
export function stopClone(form) {
  if (form.cloning && !form.background) send(PAGE.repoCloneStop, { into: form.cloning });
}

/**
 * Whether Escape or a click beside the dialog may close it: not while a clone runs. Escape takes back the question
 * before stopping, else says how to stop.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
export function mayClose(dialog, form) {
  if (!form.cloning) return true;
  const question = find(dialog, '[data-stop]');
  if (!question.hidden) return (question.hidden = true), false;
  const note = find(dialog, '[data-esc-note]');
  note.hidden = false;
  clearTimeout(Number(note.dataset.timer));
  note.dataset.timer = String(setTimeout(() => { note.hidden = true; }, ESC_NOTE_MS));
  return false;
}

/**
 * Cancel while a clone runs (asked first once it ran a while), Stop and Keep cloning, and Run in background. Wired
 * before the dialog's own Cancel, which it stands in for while a clone runs.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 * @param {(result: null) => void} close
 */
export function wireClone(dialog, form, close) {
  const question = find(dialog, '[data-stop]');
  find(dialog, '[data-cancel]').addEventListener('click', e => {
    const clone = form.cloning ? runningClone(form.cloning) : undefined;
    if (!clone || Date.now() - clone.startedAt < ASK_AFTER_MS) return;
    e.stopImmediatePropagation();
    find(dialog, '[data-stop-text]').textContent = clone.progress?.amount ? `The ${clone.progress.amount} that came so far is removed.` : 'What came so far is removed.';
    question.hidden = false;
  });
  find(dialog, '[data-keep]').addEventListener('click', () => { question.hidden = true; });
  find(dialog, '[data-stop-now]').addEventListener('click', () => close(null));
  find(dialog, '[data-background]').addEventListener('click', () => {
    form.background = true;
    close(null);
  });
}
