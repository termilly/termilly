// @ts-check
// What the Git window's tabs load and how they follow their bars and buttons (js/gitwindow.js): History by pages (of
// the branch, of every branch, or of one path), Branches with the worktrees, Issues and Local history, and the
// buttons on the right side for an issue, a snapshot or backup, and a worktree.

import { PAGE } from './protocol.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { history, HISTORY_SCOPES, MERGES_LABEL } from './githistory.js';
import { showMenu, closeAll, SEPARATOR } from './popups.js';
import { searching, ITEM } from './gitsearch.js';
import { endSearch } from './gitsearchui.js';
import { ISSUE_ITEM, issues, loadIssues, cantLoadIssues, issueBarHtml, issuePagerHtml, stateClicked, pageClicked, pickedIssues, clearPickedIssues, ISSUE_ACT } from './gitissues.js';
import { openImplementIssues } from './implementwindow.js';
import { addRowsToTodo } from './gitissuetodo.js';
import { forgetIssue, issueClicked } from './gitissueview.js';
import { whyNoGitHub } from './github.js';
import { originRef } from './gitmentions.js';
import { LOCAL_ITEM, local, loadLocal, localClicked } from './gitlocal.js';
import { WORKTREE_ITEM, worktreeClicked } from './gitcleanup.js';
import { openPrune } from './gitprune.js';
import { gw, ui, ask, repoNow, GIT_TAB } from './gitwindowstate.js';
import { drawBranch } from './gitworktrees.js';
import { els, isOpen, showNothing, MENU_LOOK } from './gitwindowparts.js';
import { issueContext, localContext } from './gitcontexts.js';
import { renderList, openItem, selectFirst, reopen, markCursor } from './gitlist.js';

/** Commits read at a time in History. */
const HISTORY_PAGE = 100;
/** How near the side list's end (in pixels) History's scroll gets before its next page loads. */
const LOAD_MORE_PX = 200;
const { listEl, rightEl, historyBarEl, historyScopeEl, pruneEl, issueBarEl, issuePagerEl } = els;

/** History's next page; the first one opens its newest commit. */
export async function loadHistory() {
  const loading = gw.commits;
  try {
    const page = await ask(PAGE.gitviewLog, {
      root: repoNow().root, skip: gw.commits.length, limit: HISTORY_PAGE, all: history.all, path: history.path ?? undefined,
    });
    if (loading !== gw.commits) return; // History started again meanwhile (All branches, another path)
    gw.commits.push(...page);
    gw.historyDone = page.length < HISTORY_PAGE;
  } catch (e) {
    rightEl.innerHTML = `<div class="gw-message">${escapeHtml(/** @type {Error} */ (e).message)}</div>`;
    gw.historyDone = true;
  }
  renderList();
  if (gw.cursor >= gw.items.length) cursorOnPicked(); // read again with fewer rows, as more of the page are merges
  if (!gw.selection && gw.commits.length) openItem(0);
}

/** The keyboard on the commit picked, or on none when it isn't listed. */
function cursorOnPicked() {
  gw.cursor = gw.items.findIndex(i => i.kind === ITEM.commit && i.commit.hash === gw.selection?.hash);
  markCursor();
}

/** History again from its start: All branches switched, or another path's history picked. */
async function reloadHistory() {
  gw.commits = [];
  gw.historyDone = false;
  gw.selection = null;
  gw.cursor = -1;
  showNothing();
  if (gw.tab !== GIT_TAB.history) return ui.switchTab(GIT_TAB.history);
  ui.renderTabs();
  await loadHistory();
}

/**
 * A file's or a folder's history, in History.
 * @param {string} path
 */
export function showPathHistory(path) {
  history.path = path;
  reloadHistory();
}

/** Which commits History lists. @param {boolean} all every branch's */
function showCommitsOf(all) {
  if (searching()) endSearch(); // its rows aren't History's
  else if (all === history.all) return;
  history.all = all;
  reloadHistory();
}

/** Lists merges too, or leaves them out; the commit picked stays, unless it's a merge that goes. */
function toggleMerges() {
  history.merges = !history.merges;
  if (searching()) return; // its rows aren't History's
  renderList();
  cursorOnPicked();
  const { hash } = gw.selection ?? {};
  if (gw.cursor >= 0 || !gw.commits.some(c => c.hash === hash)) return;
  gw.selection = null; // so a page of merges alone, which loads the next one, picks from that
  selectFirst();
}

historyScopeEl.addEventListener('click', () => {
  if (historyScopeEl.classList.contains('open')) return closeAll();
  showMenu([
    ...HISTORY_SCOPES.map(({ label, all }) => ({ label, picked: all === history.all, action: () => showCommitsOf(all) })),
    SEPARATOR,
    { label: MERGES_LABEL, checked: history.merges, action: toggleMerges },
  ], historyScopeEl, MENU_LOOK);
});

pruneEl.addEventListener('click', () => void openPrune(localContext()));

historyBarEl.addEventListener('click', e => {
  if (!targetOf(e).closest('[data-history-whole]')) return;
  history.path = null;
  reloadHistory();
});

// History loads its next page as its end comes near.
listEl.addEventListener('scroll', () => {
  if (gw.tab !== GIT_TAB.history || gw.historyDone || gw.loadingMore) return;
  if (listEl.scrollTop + listEl.clientHeight > listEl.scrollHeight - LOAD_MORE_PX) {
    gw.loadingMore = true;
    loadHistory().finally(() => { gw.loadingMore = false; });
  }
});

/** Branches, with the repository's worktrees. */
export async function loadBranches() {
  try {
    const { root } = repoNow();
    const asked = gw.opening;
    const [branches, worktrees] = await Promise.all([ask(PAGE.gitviewBranches, { root }), ask(PAGE.gitviewWorktrees, { root }).catch(() => [])]);
    if (asked !== gw.opening) return; // the window moved to another folder, or closed, meanwhile
    [gw.branches, gw.worktrees] = [branches, worktrees];
    drawBranch(repoNow()); // the title's picker comes or goes with the worktrees
  } catch (e) {
    gw.branches = [];
    rightEl.innerHTML = `<div class="gw-message">${escapeHtml(/** @type {Error} */ (e).message)}</div>`;
  }
  renderList();
  const { direct, ref } = gw.selection ?? {};
  if (direct && ref) {
    const there = gw.branches.some(b => b.ref === ref) ? ref : originRef(ref); // deleted here once merged, and still on origin
    reopen(i => i.kind === ITEM.branch && i.branch.ref === there); // asked for from outside the list, far down it maybe
    markCursor();
  } else if (!gw.selection) selectFirst();
}

/** The Issues tab: the state filter over the list, the issues loaded, the one picked (or the first) shown. */
export async function showIssuesTab() {
  drawIssueBars();
  if (gw.github && !gw.github.available) {
    cantLoadIssues(whyNoGitHub(gw.github));
    return renderList();
  }
  if (!issues.loaded) {
    renderList();
    if (!await loadIssues(issueContext())) return; // a newer loading draws instead
  }
  if (gw.tab !== GIT_TAB.issues || !isOpen()) return;
  drawIssueBars(); // with how many there are, and the pages
  renderList();
  reopen(i => i.kind === ISSUE_ITEM.issue && i.issue.number === gw.selection?.number);
}

/** The Local history tab: what was kept, loaded once a window opening (Refresh and changes load it again). */
export async function showLocalTab() {
  if (!local.loaded) {
    renderList();
    if (!await loadLocal(localContext())) return; // a newer loading draws instead
  }
  if (gw.tab !== GIT_TAB.local || !isOpen()) return;
  renderList();
  reopen(i => (i.kind === LOCAL_ITEM.snapshot && i.snapshot.id === gw.selection?.id) || (i.kind === LOCAL_ITEM.backup && i.backup.id === gw.selection?.id));
}

/** The snapshot or backup the right side shows, in the Local history tab. */
function shownLocal() {
  const sel = gw.selection;
  if (sel?.kind === LOCAL_ITEM.snapshot) return { snapshot: local.snapshots.find(s => s.id === sel.id) };
  if (sel?.kind === LOCAL_ITEM.backup) return { backup: local.backups.find(b => b.id === sel.id) };
  return null;
}

/** The bar over the issues (the state, which ones of how many) and the pages under them. */
function drawIssueBars() {
  issueBarEl.innerHTML = issueBarHtml();
  issuePagerEl.innerHTML = issuePagerHtml();
}

/**
 * Issues from a page again (the first: another state, or other search words), the list at its top.
 * @param {number} [page]
 */
async function reloadIssues(page = 1) {
  if (!gw.repo) return;
  Object.assign(issues, { list: [], pages: 0, page, loaded: false });
  listEl.scrollTop = 0;
  gw.selection = null;
  gw.cursor = -1;
  forgetIssue(); // the issue on its way was the other list's
  showNothing();
  await showIssuesTab();
}

// The Issues tab's state filter (the list again, in that state).
issueBarEl.addEventListener('click', e => {
  if (gw.tab !== GIT_TAB.issues) return;
  if (stateClicked(e)) reloadIssues();
  else void pickedClicked(/** @type {HTMLElement | null} */ (targetOf(e).closest('[data-issue]'))?.dataset.issue);
});

/** The selection changed: the bar over the issues says how many, and their rows show it. */
function issuesPicked() {
  drawIssueBars();
  renderList();
}

/** What the bar does with the issues selected; once it's done they're let go. @param {string | undefined} act */
async function pickedClicked(act) {
  const rows = pickedIssues();
  if (act === ISSUE_ACT.manyImplement && !await openImplementIssues(rows, issueContext())) return;
  if (act === ISSUE_ACT.manyTodo) await addRowsToTodo(rows, issueContext());
  else if (act !== ISSUE_ACT.manyImplement && act !== ISSUE_ACT.clear) return;
  clearPickedIssues();
  if (gw.tab === GIT_TAB.issues && isOpen()) issuesPicked();
}

// A page of the issues, picked under the list.
issuePagerEl.addEventListener('click', e => {
  const page = pageClicked(e);
  if (page) reloadIssues(page);
});

// The right side's buttons for a snapshot or backup, a worktree, and an issue (GitHub changed: the list and the issue again).
rightEl.addEventListener('click', e => {
  if (gw.tab === GIT_TAB.local && localClicked(e, shownLocal(), localContext())) return;
  const sel = gw.selection;
  if (sel?.kind === WORKTREE_ITEM && worktreeClicked(targetOf(e), gw.worktrees.find(w => w.path === sel.path), localContext())) return;
  if (gw.tab !== GIT_TAB.issues || !gw.repo) return;
  issueClicked(e, async () => {
    await loadIssues(issueContext());
    drawIssueBars();
    renderList();
    reopen(i => i.kind === ISSUE_ITEM.issue && i.issue.number === gw.selection?.number);
  });
});

Object.assign(ui, { reloadIssues: () => reloadIssues(), issuesPicked });
