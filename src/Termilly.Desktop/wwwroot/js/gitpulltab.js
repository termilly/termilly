// @ts-check
// How the Git window's Pull requests tab loads and follows its filters and buttons (js/gitpulls.js has the list,
// js/gitpullview.js the one picked).

import { toastHere, TOAST } from './toasts.js';
import { whyNoGitHub } from './github.js';
import { PULL_ITEM, pulls, loadPulls, cantLoadPulls, emptyPulls, pullBarHtml, pullFilterClicked } from './gitpulls.js';
import { forgetPull, pullClicked } from './gitpullview.js';
import { gw, ui, GIT_TAB } from './gitwindowstate.js';
import { els, isOpen, showNothing } from './gitwindowparts.js';
import { issueContext } from './gitcontexts.js';
import { openPull, renderList, reopen } from './gitlist.js';

const { listEl, rightEl, issueBarEl, issuePagerEl } = els;
/** The row of the pull request on the right. @param {import('./gitwindowstate.js').ListItem} item */
const isShown = item => item.kind === PULL_ITEM.pull && item.pull.number === gw.selection?.number;

/** The filters, the list loaded, and the pull request picked (or the first) shown. */
export async function showPullsTab() {
  if (gw.tab !== GIT_TAB.pulls) return; // the bars are the Issues tab's too
  issueBarEl.innerHTML = pullBarHtml();
  issuePagerEl.innerHTML = ''; // the Issues tab's
  if (gw.github && !gw.github.available) {
    cantLoadPulls(whyNoGitHub(gw.github));
    return renderList();
  }
  if (!pulls.loaded) {
    renderList();
    if (!await loadPulls(issueContext())) return; // a newer loading draws instead
  }
  if (gw.tab !== GIT_TAB.pulls || !isOpen()) return;
  issueBarEl.innerHTML = pullBarHtml(); // with how many there are
  renderList();
  // Opened from the sidebar, and not in this list (it's long, or GitHub counts it elsewhere by now): it shows all the same.
  const { direct, number } = gw.selection ?? {};
  if (direct && number && !pulls.list.some(p => p.number === number)) openPull(number, true);
  else reopen(isShown);
}

/** The list again from its start: another filter, or other search words. */
async function reloadPulls() {
  if (!gw.repo) return;
  emptyPulls();
  listEl.scrollTop = 0;
  Object.assign(gw, { selection: null, cursor: -1 });
  forgetPull(); // the one on its way was the other list's
  showNothing();
  await showPullsTab();
}

/** The next ones, under those shown. */
async function loadMorePulls() {
  try {
    if (await loadPulls(issueContext(), { more: true }) && gw.tab === GIT_TAB.pulls && isOpen()) renderList();
  } catch (e) {
    toastHere({ text: /** @type {Error} */ (e).message, state: TOAST.failed });
  }
}

issueBarEl.addEventListener('click', e => {
  if (gw.tab === GIT_TAB.pulls && pullFilterClicked(e)) reloadPulls();
});

rightEl.addEventListener('click', e => {
  if (gw.tab !== GIT_TAB.pulls || !gw.repo) return;
  const asked = gw.opening;
  pullClicked(e, async () => {
    if (asked !== gw.opening) return; // another repository's list by now
    emptyPulls();
    await showPullsTab();
  });
});

Object.assign(ui, { reloadPulls, loadMorePulls });
