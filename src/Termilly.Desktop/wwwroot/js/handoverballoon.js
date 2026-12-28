// @ts-check
// How far a hand-over is, in a balloon over the prompt box (research/mockups/copy-hand-over, bar B): one line that grows
// with each step that is over, and Cancel until the other agent has the work. Where the Chat view doesn't show, it stands over the terminal's foot.

import { on, EVENTS } from './store.js';
import { badgeHtml, escapeHtml } from './ui.js';
import { targetOf, announce } from './dom.js';
import { patchHtml } from './patchdom.js';
import { agentKind } from './agentkinds.js';
import { isCompact } from './compact.js';
import { handOverOf, handOverAgain, callOff, isOwnChat } from './handover.js';
import { STEP, WORDS, balloonWords, progressOf } from './handoverrules.js';

const BALLOON = 'hb-balloon';
const FAILED = 'failed';
const DO = 'data-hand-do';
const DOES = Object.freeze({ again: 'again', off: 'off' });
const COMPOSER = '.cv-composer';
const PERCENT = 100;

/** @type {WeakMap<Tab, HTMLElement>} */
const balloons = new WeakMap();

/** @param {string} does @param {string} label */
const button = (does, label) => `<button class="btn small" ${DO}="${does}">${label}</button>`;

/** @param {Tab} tab @param {import('./handover.js').HandOver} h */
function balloonHtml(tab, { steps, step, problem, here, pick }) {
  const failed = problem !== null;
  const { title, detail } = balloonWords(step, problem, agentKind(here).short, agentKind(pick.agent).short);
  const progress = progressOf(steps, step);
  const going = step === STEP.back || step === STEP.working ? '' : button(DOES.off, WORDS.cancel);
  const buttons = failed ? (isOwnChat(tab) ? button(DOES.again, WORDS.again) : '') + button(DOES.off, WORDS.close) : going;
  return `<div class="hb-top">${badgeHtml({ icon: agentKind(pick.agent).icon })}<span class="hb-says"><b>${escapeHtml(title)}</b><span>${escapeHtml(detail)}</span></span>`
    + `${failed || !progress ? '' : `<span class="hb-count">${progress.at} of ${progress.of}</span>`}${buttons}</div>`
    + (progress ? `<div class="hb-line"><i style="width:${Math.round(progress.done * PERCENT)}%"></i>${failed ? '' : `<i class="hb-now" style="width:${Math.round(PERCENT / progress.of)}%"></i>`}</div>` : '');
}

/** @param {Tab} tab */
function newBalloon(tab) {
  const el = document.createElement('div');
  el.className = BALLOON;
  announce(el);
  el.addEventListener('click', e => {
    const does = targetOf(e).closest(`[${DO}]`)?.getAttribute(DO);
    if (does === DOES.again) handOverAgain(tab);
    else if (does === DOES.off) callOff(tab);
  });
  balloons.set(tab, el);
  return el;
}

/** Shows a terminal's balloon where it belongs now, or takes it away. @param {Tab} tab */
function show(tab) {
  const h = handOverOf(tab);
  const known = balloons.get(tab);
  if (!h) {
    known?.remove();
    balloons.delete(tab);
    return;
  }
  const over = isCompact(tab) ? tab.view?.el.querySelector(COMPOSER) : tab.view?.body;
  if (!over) return;
  const el = known ?? newBalloon(tab);
  el.classList.toggle(FAILED, h.problem !== null);
  if (el.parentElement !== over) over.append(el);
  patchHtml(el, balloonHtml(tab, h));
}

on(EVENTS.handOver, show);
for (const event of [EVENTS.chatDrawn, EVENTS.titlePins]) on(event, (/** @type {Tab | undefined} */ tab) => { if (tab && handOverOf(tab)) show(tab); });
