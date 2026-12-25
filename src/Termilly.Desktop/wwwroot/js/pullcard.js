// @ts-check
// The card of a pull request in the sidebar (js/pullstatusrows.js): its title and branches, its checks and review, and
// what to do next: merge it, ask the agent in its terminal, clean up after its merge, or open it.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, on, emit, runningAgent, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { openPopover, closePopover, isOpen, SIDE } from './popups.js';
import { targetOf } from './dom.js';
import { toastHere, TOAST } from './toasts.js';
import { focusTab } from './panes.js';
import { agentKind } from './agentkinds.js';
import { typeToAgent } from './agenttyping.js';
import { askGitHub } from './github.js';
import { GIT_TAB } from './gitwindowstate.js';
import { openMerge, cantMerge } from './gitpullacts.js';
import { requestAct } from './worktreerequestcard.js';
import { REQUEST_DO, REQUEST_STATE } from './worktreerequestrules.js';
import { inOwnWorktree, isOnPull, pullByKey, tabOfPull } from './pullstatus.js';
import { PULL_ATTR, PULL_TAB_ATTR, pullOfRow, signHtml } from './pullstatusrows.js';
import { PULL_ACT, askPrompt, cardLines, firstAct } from './pullstatusrules.js';

/** @typedef {import('./pullstatus.js').SidebarPull} SidebarPull */

/** The card's buttons beside its first one. */
const ACT_ATTR = 'data-pull-act';
const ACT = Object.freeze({ ...PULL_ACT, open: 'open', gitHub: 'github' });

/** @param {Tab | null} tab */
const agentIn = tab => (tab ? runningAgent(tab) : null);

/** The card's terminal, unless it went on to another branch or folder since. @param {SidebarPull} pull @param {Tab | null} tab */
const stillOn = (pull, tab) => (tab && isOnPull(tab, pull) ? tab : null);

/** @param {SidebarPull} pull @param {Tab | null} was */
function cardHtml(pull, was) {
  const tab = stillOn(pull, was);
  const kind = agentIn(tab);
  const first = firstAct(pull, { agent: kind ? agentKind(kind).short : null, worktree: !!tab && inOwnWorktree(tab) });
  const lines = cardLines(pull).map(l => `<div class="pull-card-line" data-pull-status="${l.sign}">${signHtml(l.sign)}<span>${escapeHtml(l.text)}</span>${l.end ? `<em title="${escapeHtml(l.end)}">${escapeHtml(l.end)}</em>` : ''}</div>`).join('');
  return `<div role="dialog" aria-label="Pull request #${pull.number}"><h3>${escapeHtml(pull.title)} <i>#${pull.number}</i></h3><div class="pull-card-from">${escapeHtml(pull.branch)} into ${escapeHtml(pull.base)}</div>${lines}
    <div class="pull-card-acts">${first ? `<button class="btn small primary" ${ACT_ATTR}="${first.act}">${escapeHtml(first.label)}</button>` : ''}
      <button class="btn small" ${ACT_ATTR}="${ACT.open}" title="Open in the Git window">Open</button><button class="btn small pull-card-out" ${ACT_ATTR}="${ACT.gitHub}" title="Open on GitHub" aria-label="Open on GitHub">${ICONS.launch}</button></div></div>`;
}

/** The merge dialog, on the pull request as GitHub has it now. @param {SidebarPull} pull */
async function merge({ root, number, url }) {
  try {
    const now = await askGitHub(PAGE.githubPull, { root, number });
    // The folder's origin changed since: this number is another repository's.
    const why = now.url === url ? cantMerge(now) : 'This folder is of another repository now';
    if (why) return void toastHere({ text: `#${number} can’t be merged. ${why}.`, state: TOAST.failed });
    if (await openMerge(now, { root, repo: '', defaultBranch: null, branch: null })) emit(EVENTS.gitChanged);
  } catch (e) {
    toastHere({ text: /** @type {Error} */ (e).message, state: TOAST.failed });
  }
}

/** Its base pulled, then the worktree's own Clean up dialog. @param {SidebarPull} pull @param {Tab} tab */
const cleanUp = ({ number, url, base }, tab) => requestAct(tab, REQUEST_DO.pullAndClean, { pr: { number, url, base, state: REQUEST_STATE.merged }, work: null, doc: document });

/** @param {string | undefined} act @param {SidebarPull} pull @param {Tab | null} was */
function run(act, pull, was) {
  const tab = stillOn(pull, was);
  if (act === ACT.gitHub) send(PAGE.openUrl, { url: pull.url });
  else if (act === ACT.open) emit(EVENTS.openGit, { folder: pull.root, show: GIT_TAB.pulls, pull: { number: pull.number, state: pull.state } });
  else if (act === ACT.merge) void merge(pull);
  else if (act === ACT.cleanUp && tab && inOwnWorktree(tab)) void cleanUp(pull, tab);
  else if (act === ACT.ask && tab && agentIn(tab)) {
    focusTab(tab);
    void typeToAgent(tab, askPrompt(pull));
  }
}

/** The card opened last, and what's drawn on it. @type {{ el: HTMLElement, pull: SidebarPull, tab: Tab | null, html: string } | null} */
let card = null;

/** GitHub said something new while the card is open: its lines and its first button follow. */
function followNews() {
  if (!card || !isOpen(card.el)) return void (card = null);
  const { el, tab } = card;
  const pull = pullByKey(card.pull.key, card.pull.root);
  if (!pull) return void closePopover(el);
  const html = cardHtml(pull, tab);
  card.pull = pull;
  if (html === card.html) return;
  card.html = html;
  el.innerHTML = html;
}
on(EVENTS.sidebar, followNews);

/** @param {SidebarPull} pull @param {Tab | null} tab @param {HTMLElement} anchor */
function openCard(pull, tab, anchor) {
  const el = document.createElement('div');
  el.className = 'popover pull-card';
  const html = cardHtml(pull, tab);
  el.innerHTML = html;
  const mine = { el, pull, tab, html };
  el.addEventListener('click', e => {
    const button = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${ACT_ATTR}]`));
    if (!button) return;
    closePopover(el);
    run(button.getAttribute(ACT_ATTR) ?? undefined, mine.pull, tab);
  });
  openPopover(el, anchor, { side: SIDE.below, dynamic: true });
  card = mine;
}

/**
 * A click on a pull request in the sidebar opens its card; true when it was one.
 * @param {MouseEvent} e
 */
export function onPullClick(e) {
  const from = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${PULL_ATTR}]`));
  const pull = from && pullOfRow(from);
  if (!from || !pull) return !!from;
  const tab = state.tabs.get(from.getAttribute(PULL_TAB_ATTR) ?? '') ?? tabOfPull(pull, t => !!agentIn(t));
  openCard(pull, tab, from);
  return true;
}
