// @ts-check
// The clones in the status bars (js/clones.js): the window's bar shows them all, a terminal's bar the one it runs.
// A click on the window's item lists them, each with its bar: New workspace's can be stopped there, a shell's is
// stopped in its terminal (Ctrl+C), so its row goes there.

import { state, on, tabTitle, EVENTS } from './store.js';
import { clones, cloneOfTab, dismissClone, CLONE_FROM, CLONE_STATUS } from './clones.js';
import { overallPercent, STEP_TITLE } from './cloneprogress.js';
import { openPopover, isOpen, SIDE } from './popups.js';
import { focusTab } from './panes.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';

/** What the window bar's item is called (data-sb), for the click that lists the clones. */
export const CLONES_ITEM = 'clones';
/** What a row's button does. */
const ROW_ACTION = Object.freeze({ stop: 'stop', terminal: 'terminal', dismiss: 'dismiss' });
const STARTING = 'Starting…';
/** What a clone that ended says in its row. */
const ENDED_WORD = Object.freeze({ [CLONE_STATUS.done]: 'Cloned', [CLONE_STATUS.failed]: 'Failed' });

/** @typedef {import('./clones.js').Clone} Clone */

const running = () => clones().filter(c => c.status === CLONE_STATUS.running);

/** @param {number} percent */
const meterHtml = percent => `<span class="cu-meter"><i style="width:${percent}%"></i></span>${percent}%`;

/** The window bar's item: the running clones, else the last one that ended; nothing without any. */
export function windowClonesHtml() {
  const now = running();
  if (now.length) {
    const percent = Math.round(now.reduce((sum, c) => sum + overallPercent(c.progress), 0) / now.length);
    const what = now.length === 1 ? `Cloning ${now[0].name}` : `${now.length} clones`;
    return `<button class="sb-item sb-clone" data-sb="${CLONES_ITEM}"><span class="busy-spin" aria-hidden="true"></span><b>${escapeHtml(what)}</b>${meterHtml(percent)}</button><span class="sb-sep"></span>`;
  }
  const last = clones().at(-1);
  if (!last) return '';
  const failed = last.status === CLONE_STATUS.failed;
  return `<button class="sb-item sb-clone ${failed ? 'failed' : 'done'}" data-sb="${CLONES_ITEM}"><b>${escapeHtml(failed ? `Clone failed: ${last.name}` : `Cloned ${last.name}`)}</b></button><span class="sb-sep"></span>`;
}

/** A terminal's own bar: the clone its shell runs. @param {Tab} tab */
export function tabCloneHtml(tab) {
  const clone = cloneOfTab(tab.id);
  if (clone?.status !== CLONE_STATUS.running) return '';
  return `<span class="sb-item sb-clone"><span class="busy-spin" aria-hidden="true"></span><b>${escapeHtml(`Cloning ${clone.name}`)}</b>${meterHtml(overallPercent(clone.progress))}</span>`;
}

/** Where a clone runs, then how much came and how fast. @param {Clone} clone */
function detailOf(clone) {
  const tab = state.tabs.get(clone.tabId ?? '');
  const where = clone.from === CLONE_FROM.window ? 'New workspace' : (tab && tabTitle(tab)) || 'A terminal';
  return [where, clone.progress?.amount, clone.progress?.speed].filter(Boolean).join(' · ');
}

/** @param {Clone} clone */
function rowHtml(clone) {
  const action = clone.status !== CLONE_STATUS.running ? [ROW_ACTION.dismiss, 'Dismiss']
    : clone.from === CLONE_FROM.window ? [ROW_ACTION.stop, 'Cancel'] : [ROW_ACTION.terminal, 'Go to terminal'];
  const state = clone.status === CLONE_STATUS.running
    ? (clone.progress ? `${STEP_TITLE[/** @type {keyof typeof STEP_TITLE} */ (clone.progress.step)]} ${clone.progress.percent}%` : STARTING)
    : ENDED_WORD[/** @type {keyof typeof ENDED_WORD} */ (clone.status)];
  const bar = clone.status === CLONE_STATUS.running ? `<span class="cu-meter big"><i style="width:${overallPercent(clone.progress)}%"></i></span>` : '';
  const note = clone.status === CLONE_STATUS.failed && clone.message ? `<p class="cl-error">${escapeHtml(clone.message)}</p>` : '';
  return `<div class="cl-row" data-clone="${clone.id}">
    <div class="cl-top"><b>${escapeHtml(clone.name)}</b><span>${escapeHtml(state)}</span></div>${bar}${note}
    <div class="cl-foot"><span>${escapeHtml(detailOf(clone))}</span><button class="btn small" data-clone-action="${action[0]}">${action[1]}</button></div>
  </div>`;
}

const pop = document.createElement('section');
pop.className = 'popover cl-pop';
pop.hidden = true;

function fillList() {
  pop.innerHTML = clones().map(rowHtml).join('') || '<p class="cl-none">No clones</p>';
}

pop.addEventListener('click', e => {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-clone-action]'));
  const clone = clones().find(c => c.id === /** @type {HTMLElement | null} */ (button?.closest('[data-clone]'))?.dataset.clone);
  if (!button || !clone) return;
  if (button.dataset.cloneAction === ROW_ACTION.stop) send(PAGE.repoCloneStop, { into: clone.into });
  else if (button.dataset.cloneAction === ROW_ACTION.dismiss) dismissClone(clone);
  else {
    const tab = state.tabs.get(clone.tabId ?? '');
    if (tab) focusTab(tab);
  }
});

/** The clones, over the window bar's item. @param {HTMLElement} anchor */
export function openCloneList(anchor) {
  fillList();
  openPopover(pop, anchor, { side: SIDE.above, dynamic: true });
}

on(EVENTS.clones, () => { if (isOpen(pop)) fillList(); });
