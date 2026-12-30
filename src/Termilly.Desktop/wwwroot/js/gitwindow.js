// @ts-check
// The Git window: a repository's working tree (staged, changed, untracked and conflicted files), any file's diff,
// its history and its branches, its local history, its issues and pull requests on GitHub, and the files Claude changed in the
// terminal it was opened from (Agent changes, js/gitagent.js). The host runs git (GitView.cs); this draws it. It opens
// from a branch chip in the sidebar, the workspace and terminal menus, the toolbar, the palette, Ctrl+Shift+G, and a
// terminal's changed files (Ctrl+Shift+D, "Show all", the preview's Git button), and follows the repository while
// it's open: after a command ends, when the window gets focus, and on Refresh. Outside a repository it shows only a
// terminal's Agent changes.
// This module opens and closes it, reads the repository, and draws its head and tabs; its parts are in
// gitwindowstate.js (what it shows), gitwindowparts.js (its markup), gitlist.js, gitdiffview.js, gitdetails.js,
// gitloaders.js, gitactions.js, gitsearchui.js and gitwindowkeys.js.

import { PAGE } from './protocol.js';
import { state, on, emit, wsById, tabTitle, EVENTS } from './store.js';
import { debounce } from './util.js';
import { restoreFocus, focusedTab, setWorkspaceView } from './panes.js';
import { closeAll } from './popups.js';
import { escapeHtml } from './ui.js';
import { remoteGit } from './remotehost.js';
import { DIFF_SCROLL } from './diffrows.js';
import { COMMIT_PAGE } from './gitcommitdiffs.js';
import { byId, find } from './dom.js';
import { history, historyBarHtml, historyScope } from './githistory.js';
import { resetLocal } from './gitlocal.js';
import { checks, loadChecks, resetChecks } from './gitchecks.js';
import { ITEM, found, searching, clearSearch, runSearch } from './gitsearch.js';
import { agent, startAgent, agentCount, showAgentFile, showFirstAgentFile, keepAgentFile } from './gitagent.js';
import { samePath } from './changetree.js';
import { gitHubOf, forgetGitHub, askGitHub } from './github.js';
import { issues, resetIssues } from './gitissues.js';
import { forgetIssue } from './gitissueview.js';
import { resetPulls, emptyPulls, showListOf, PULL_ITEM } from './gitpulls.js';
import { forgetPull } from './gitpullview.js';
import { showPullsTab } from './gitpulltab.js';
import { commitBoxHtml, wireCommitBox, followStaged, headActionsHtml, canOpenPullRequest } from './gitwrite.js';
import { onServer, repoOf, branchName, workspaceGit } from './gitstatus.js';
import { registerTool, lentTool, toolReturned, toolInSight, inUse, showHere, takeOut, isWide, setWide, placeTool } from './workspacetools.js';
import { TOOL, toolsOf, frontTool } from './workspacetoolrules.js';
import { registerWindow, WINDOW } from './windowlist.js';
import { gw, ui, ask, repoNow, changeCount, isTabShown, GIT_TAB } from './gitwindowstate.js';
import {
  els, frame, isOpen, placeTabs, showTabCount, showInColumn, showTitle, useRight, showNothing, onGitHub, GIT_TITLE, AGENT_TITLE, GIT_BUTTON_ID, SEARCH_AGENT, SEARCH_ON_TAB,
} from './gitwindowparts.js';
import { writeContext } from './gitcontexts.js';
import { showFile } from './gitdiffview.js';
import { showCommit } from './gitdetails.js';
import { showMergeBar } from './gitmerge.js';
import { showsConflict } from './gitconflictview.js';
import { changeItems, renderList, selectFirst, searchChanged, cursorOnAgentFile } from './gitlist.js';
import { loadHistory, loadBranches, showIssuesTab, showLocalTab } from './gitloaders.js';
import { searchScope, endSearch } from './gitsearchui.js';
import { drawBranch, plainBranch, loadWorktrees } from './gitworktrees.js';
import { folderName } from './statusgit.js';
import { isFolded, toggleFold, CONFLICTED } from './gitfolds.js';
import { isFocusView, WORKSPACE_VIEW } from './workspaceview.js';
import { sameFolder } from './worktreeplacerules.js';
import './gitactions.js'; // the file and branch menus
import './gitwindowkeys.js'; // the window's clicks and keys

export { GIT_TAB } from './gitwindowstate.js';
export { GIT_BUTTON_ID } from './gitwindowparts.js';

/** @typedef {import('./gitwindowstate.js').FileItem} FileItem */
/** @typedef {import('./gitwindowstate.js').ShownChange} ShownChange */
/** @typedef {import('./workspacetooltypes.js').WorkspaceTool} WorkspaceTool */

/** On History's choice of commits while it lists every branch's (css/gitlook.css). */
const ALL_BRANCHES = 'all-branches';
/** How long after a command ends (or the window comes back) the working tree is read again. */
const REFRESH_DELAY = 600;
/** What the side list is called, by tab, for screen readers. */
const LIST_LABEL = Object.freeze({ agent: 'Files Claude changed', changes: 'Changed files', history: 'Commits', branches: 'Branches', local: 'Local history', issues: 'Issues', pulls: 'Pull requests' });
/** The tabs whose lists come from GitHub: their search box and their bar are the list's own. @param {string} tab */
const fromGitHub = tab => tab === GIT_TAB.issues || tab === GIT_TAB.pulls;
const { box, repoEl, searchEl, listEl, rightEl, actionsEl, issueBarEl, issuePagerEl, historyBarEl, historyScopeEl, pruneEl, commitBoxEl } = els;

/**
 * Asks, beside git and without holding it up, whether the repository is on GitHub (once a window opening) and
 * whether the branch has a pull request (only one that could); then the head and the tabs show what it said.
 */
async function loadGitHub() {
  if (gw.server || !gw.repo) return;
  const { root, branch } = gw.repo;
  const asked = gw.opening;
  // The same window opening, repository and branch: else the answer is for what was there before.
  const still = () => asked === gw.opening && gw.repo?.root === root && gw.repo.branch === branch;
  const status = await gitHubOf(root);
  if (!still()) return;
  gw.github = status;
  // The checks on the latest commits, for History's dots: once a window opening (Refresh asks again).
  if (status.available && !checks.loaded) loadChecks(root).then(fresh => { if (fresh && still() && gw.tab === GIT_TAB.history) renderList(); });
  const ctx = writeContext();
  if (ctx && status.available && gw.pullRequestOf !== (branch ?? '')) {
    gw.pullRequestOf = branch ?? '';
    const pr = canOpenPullRequest(ctx) || (!!ctx.repo.upstream && !!ctx.repo.ahead)
      ? await askGitHub(PAGE.githubPrFor, { root, branch }).catch(() => null) // only a hint
      : null;
    if (!still()) return;
    gw.pullRequest = pr;
  }
  renderHead();
  renderTabs();
}

/** Refresh (its button, F5): GitHub is asked again too, and the issues loaded anew. */
function refreshAll() {
  forgetGitHub();
  resetLocal();
  resetChecks();
  gw.pullRequestOf = null;
  gw.worktrees = []; // listed again, for the title's picker
  const { filter } = issues;
  resetIssues();
  issues.filter = filter; // what the box says still filters
  emptyPulls();
  return refresh();
}

// ---- Opening ----

/** Forgets what the window showed: another repository (or none) is next. */
function forgetShown() {
  clearSearch();
  searchEl.value = '';
  Object.assign(gw, {
    repo: null, commits: [], historyDone: false, branches: [], selection: null, diffState: null, cursor: -1,
    github: null, pullRequest: null, pullRequestOf: null,
  });
  forgetGitHub();
  resetIssues();
  forgetIssue();
  resetPulls();
  forgetPull();
  history.path = null; // another repository's history starts whole
  resetLocal();
  resetChecks();
}

/**
 * Opens the window on the repository a folder is in; with `remote` (an SSH terminal's id), on the server that
 * terminal is connected to, where git runs over ssh. With `agent` (a terminal), its Agent changes are a tab too, and
 * the whole window without a folder or a repository; `path` is the changed file to show first; `commit` opens
 * History at that commit (or everything since another one); `pull` is the pull request to show, `branch` (a ref) the branch; `own`: its window, also
 * where the workspace in front has that repository on a page.
 * @param {string | null | undefined} forFolder
 * @param {{ show?: string, remote?: string | null, agent?: Tab | null, path?: string | null, commit?: ShownChange | null, pull?: { number: number, state: string } | null, branch?: string | null, own?: boolean }} [options]
 */
export async function openGitWindow(forFolder, { show = GIT_TAB.changes, remote = null, agent: forAgent = null, path = null, commit = null, pull = null, branch = null, own = false } = {}) {
  if (!forFolder && !forAgent) return;
  closeAll();
  // The repository of the workspace in front, where that shows it: there, on what was asked for. What an agent changed is the window's.
  const here = !own && !!forFolder && !remote && show !== GIT_TAB.agent && showHere(TOOL.git, (ws, tool) => sameRepository(folderOf(ws, tool), forFolder));
  if (!here) takeOut(TOOL.git);
  await load(forFolder, { show, remote, agent: here ? null : forAgent, path, commit, pull, branch });
}

/** The keyboard to the list; on a workspace's page only while the user is in it, not in a terminal beside or before it. */
function focusList() {
  if (!frame.isLent() || inUse(TOOL.git)) listEl.focus();
}

/** The top folder of the repository a folder is in; the folder itself while none is known: a top folder may not have been asked about. @param {string} folder */
const rootOf = folder => repoOf(folder)?.root ?? folder;
/** @param {string | null} a @param {string} b */
const sameRepository = (a, b) => !!a && samePath(rootOf(a), rootOf(b));

/**
 * Shows a repository, in its window or on the workspace's page it's on.
 * @param {string | null | undefined} forFolder
 * @param {NonNullable<Parameters<typeof openGitWindow>[1]>} options
 */
async function load(forFolder, { show = GIT_TAB.changes, remote = null, agent: forAgent = null, path = null, commit = null, pull = null, branch = null }) {
  if (gw.server !== (remote || null)) gw.worktrees = []; // another machine's: its folders may be named the same
  gw.folder = forFolder ?? null;
  gw.server = remote || null;
  gw.tab = commit ? GIT_TAB.history : forAgent || show !== GIT_TAB.agent ? show : GIT_TAB.changes;
  startAgent(forAgent);
  agent.selected = path;
  forgetShown();
  if (commit) gw.selection = { kind: ITEM.commit, hash: commit.hash }; // or History opens its newest first
  if (branch) gw.selection = { kind: ITEM.branch, ref: branch, direct: true };
  if (pull) {
    showListOf(pull);
    gw.selection = { kind: PULL_ITEM.pull, number: pull.number, direct: true };
  }
  const opening = ++gw.opening;
  showFrame();
  showTitle(GIT_TITLE);
  plainBranch();
  actionsEl.innerHTML = '';
  commitBoxEl.innerHTML = '';
  listEl.innerHTML = '<div class="gw-empty">Loading</div>';
  rightEl.innerHTML = '';
  renderTabs();
  focusList();
  await refresh();
  if (commit && gw.repo && gw.opening === opening && gw.selection?.hash === commit.hash) await showCommit(commit.hash, commit);
}

/**
 * For an SSH terminal whose server hasn't reported a repository (Termilly isn't set up there, or it's not in one):
 * it says so, rather than showing this PC's.
 */
export function openRemoteGitNotice() {
  closeAll();
  takeOut(TOOL.git);
  Object.assign(gw, { folder: null, server: null, repo: null, items: [], selection: null, diffState: null, cursor: -1 });
  showFrame();
  showTitle(GIT_TITLE);
  plainBranch();
  listEl.innerHTML = '<div class="gw-empty">This terminal\'s server hasn\'t said which repository it\'s in. Set up Termilly on this host (in the terminal\'s menu), then cd into a repository.</div>';
  rightEl.innerHTML = '';
  listEl.focus();
}

/** Shows its window; the sidebar's Windows group lists it while it's open. */
function showFrame() {
  frame.show();
  emit(EVENTS.sidebar);
}

export function closeGitWindow() {
  // On a workspace's page it stays: Remove from workspace takes it away.
  if (!isOpen() || frame.isLent()) return;
  frame.hide();
  closed();
}

// ---- In a workspace (js/workspacetools.js) ----

/** The folder a workspace's Git shows: a worktree's, the workspace's own, or with no repository there the one its terminals work in. @param {Workspace} ws @param {WorkspaceTool} tool */
const folderOf = (ws, tool) => tool.folder ?? (repoOf(ws.cwd) ? ws.cwd : workspaceGit(ws)?.root ?? ws.cwd);
const repoShown = (/** @type {Workspace} */ ws, /** @type {WorkspaceTool} */ tool) => (tool.folder ? repoOf(tool.folder) : workspaceGit(ws));
/** What a workspace's Git is called: the branch checked out there; while none is known, the worktree's folder or Git. @param {Workspace} ws @param {WorkspaceTool} tool */
const nameShown = (ws, tool) => branchName(repoShown(ws, tool)) ?? (tool.folder ? folderName(tool.folder) : GIT_TITLE);

/**
 * Git on a folder as a workspace has it: with no folder of its own where that's the workspace's, and the one it has already
 * however the folder is written.
 * @param {Workspace} ws
 * @param {string} folder
 * @returns {WorkspaceTool}
 */
function toolOn(ws, folder) {
  if (sameFolder(ws.cwd, folder) || sameRepository(ws.cwd, folder)) return { kind: TOOL.git };
  return { kind: TOOL.git, folder: toolsOf(ws).find(t => sameFolder(t.folder, folder))?.folder ?? folder };
}
/** Whether a folder is one of the worktrees of the repository shown. @param {string | null} folder */
const isWorktreeShown = folder => gw.worktrees.some(w => sameFolder(w.path, folder));

/** The tab a workspace's page opens on, while a worktree picked in the title is on its way there. @type {string | undefined} */
let opensOn;

/** The workspace and folder the page shows, to come back to as they were left. @type {{ ws: string, cwd: string | null } | null} */
let onPage = null;

registerTool(TOOL.git, {
  label: GIT_TITLE,
  icon: /** @type {Element} */ (byId(GIT_BUTTON_ID).firstElementChild).outerHTML,
  name: nameShown,
  listed: (ws, tool, under) => ({
    name: nameShown(ws, tool),
    what: [...(under ? [] : [ws.name]), ...(tool.folder || repoShown(ws, tool)?.worktree ? ['worktree'] : [])].join(', '),
  }),
  count: (ws, tool) => repoShown(ws, tool)?.changed ?? 0,
  // The worktree shown, where the workspace is in the same repository; else that workspace's own.
  forWorkspace: (tool, ws) => (tool.folder && isWorktreeShown(tool.folder) && isWorktreeShown(repoOf(ws.cwd)?.root ?? ws.cwd) ? toolOn(ws, tool.folder) : { kind: TOOL.git }),
  lend(place, ws, tool) {
    placeTabs(true);
    frame.lend(place);
    showInColumn(!isWide(TOOL.git));
    if (gw.repo && onPage?.ws === ws.id && onPage.cwd === folderOf(ws, tool)) return void refresh();
    showWorkspace(ws, tool);
  },
  giveBack() {
    showInColumn(false);
    placeTabs(false);
    frame.giveBack();
  },
  resized: () => showInColumn(!isWide(TOOL.git)),
  focus() {
    listEl.focus();
    refreshSoon();
  },
  isOut: () => isOpen() && !frame.isLent(),
  putAway: closeGitWindow,
  canOpenOut: (ws, tool) => !!folderOf(ws, tool),
  openOut(ws, tool) {
    void openGitWindow(folderOf(ws, tool));
    return true;
  },
  scrollers: () => [listEl, ...rightEl.querySelectorAll(`${DIFF_SCROLL}, ${COMMIT_PAGE}`)],
});

registerWindow(WINDOW.git, {
  label: GIT_TITLE, icon: /** @type {Element} */ (byId(GIT_BUTTON_ID).firstElementChild).outerHTML,
  isOpen: () => isOpen() && !frame.isLent(), open: openOwn, close: closeGitWindow,
});

/** Its window: to the front, or opened on the repository of the terminal in use. */
function openOwn() {
  if (isOpen() && !frame.isLent()) frame.show();
  else openGitOf(focusedTab(), { own: true });
}

/** A workspace's repository on its page. @param {Workspace} ws @param {WorkspaceTool} tool */
function showWorkspace(ws, tool) {
  const folder = folderOf(ws, tool);
  onPage = { ws: ws.id, cwd: folder };
  if (folder) return void load(folder, { show: opensOn });
  gw.opening++; // what's on its way for the workspace before isn't this one's
  Object.assign(gw, { folder: null, server: null, tab: GIT_TAB.changes, items: [] });
  startAgent(null);
  forgetShown();
  showTitle(GIT_TITLE);
  plainBranch();
  repoEl.title = '';
  for (const el of [actionsEl, commitBoxEl, rightEl]) el.innerHTML = '';
  renderTabs();
  listEl.innerHTML = '<div class="gw-empty">This workspace has no folder</div>';
}

// The workspace's folder was changed: its page follows.
on(EVENTS.workspaces, () => {
  const at = lentTool(TOOL.git);
  if (at && onPage && onPage.cwd !== folderOf(at.ws, at.tool)) showWorkspace(at.ws, at.tool);
});

/** What closing leaves: nothing open, and the answers on their way dropped. */
function closed() {
  gw.opening++;
  useRight(false);
  startAgent(null);
  forgetIssue();
  forgetPull();
  listEl.innerHTML = '';
  rightEl.innerHTML = '';
  gw.repo = null;
  onPage = null;
  emit(EVENTS.sidebar);
  toolReturned(TOOL.git);
  restoreFocus();
}

/** The page in front as big as its workspace: in Tiles it would stay a tile. @param {Workspace} ws */
function fillWorkspace(ws) {
  if (!isFocusView(ws)) setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  const tool = frontTool(ws);
  if (tool) setWide(ws, tool, true);
}

/**
 * Git on a page of a terminal's workspace, the one it has for that repository or a new one. False where it can't be one:
 * the terminal is on a server, or the workspace is a tmux window or another computer's, which has no pages.
 * @param {string} folder
 * @param {Tab} tab
 * @param {{ show?: string, commit?: ShownChange, full?: boolean }} asked what to show there; without either, a page already there stays as it was left. full: as big as the workspace
 */
function openGitPage(folder, tab, { show, commit, full }) {
  const ws = state.workspaces.find(w => w.id === tab.wsId);
  if (!ws || ws.tmux || onServer(tab)) return false;
  closeAll();
  const there = toolsOf(ws).find(t => t.kind === TOOL.git && sameRepository(folderOf(ws, t), folder));
  placeTool(there ?? toolOn(ws, rootOf(folder)), ws);
  if (full) fillWorkspace(ws);
  const at = lentTool(TOOL.git);
  if ((show || commit) && at?.ws === ws) void load(folderOf(ws, at.tool), { show, commit });
  return true;
}

// pageOf: the terminal whose workspace gets it as a page, where it can have one; own: in its window, page or not;
// conflict: at the first one, which leads the list, on a page as big as the workspace.
on(EVENTS.openGit, ({ folder: f, show, remote, agent: forAgent, commit, pull, branch, pageOf, own, conflict } = {}) => {
  if (conflict && isFolded(CONFLICTED)) toggleFold(CONFLICTED);
  if (!pageOf || !openGitPage(f, pageOf, { show, commit, full: conflict })) void openGitWindow(f, { show, remote, agent: forAgent, commit, pull, branch, own });
});

/**
 * The window on a terminal's Agent changes, at a file (or the newest): in the repository the terminal works in, on
 * this PC or its server, else alone.
 * @param {Tab | null | undefined} forTab
 * @param {string | null} [path]
 */
export function openAgentChanges(forTab, path = null) {
  if (!forTab) return;
  const git = remoteGit(forTab);
  const where = git ? git.root : gitFolderOf(forTab, wsById(forTab.wsId));
  openGitWindow(where, { show: GIT_TAB.agent, remote: git ? forTab.id : null, agent: forTab, path: path ?? forTab.changes?.[0]?.path ?? null });
}

on(EVENTS.openAgentChanges, ({ tab: t, path } = {}) => openAgentChanges(t, path));

/**
 * The status couldn't be read: outside a repository the terminal's changes show (when there's a terminal), else why.
 * @param {Error} e
 */
function noRepository(e) {
  gw.repo = null;
  if (agent.tab) return showAgentOnly(); // a terminal's changes, outside a repository
  showTitle(GIT_TITLE);
  plainBranch();
  listEl.innerHTML = `<div class="gw-empty">${escapeHtml(e.message)}</div>`;
  rightEl.innerHTML = `<div class="gw-message">${escapeHtml(e.message === 'Not in a git repository.' ? `Not in a git repository: ${gw.folder}` : e.message)}</div>`;
}

/** Changes again: the file shown, if it's still in the list, drawn again where it was; else the first. */
function refreshChanges() {
  renderList();
  const sel = gw.selection;
  // The conflicted file being settled stays as it is, also once it's settled and staged, while the merge goes on.
  if (sel?.kind === ITEM.file && gw.repo?.merge && showsConflict(sel.path ?? '')) return;
  if (sel?.kind === ITEM.file) {
    const still = /** @type {FileItem | undefined} */ (changeItems().find(i => i.kind === ITEM.file && i.side === sel.side && i.path === sel.path));
    if (still) showFile(still, { keepScroll: true }); else showNothing();
  } else if (!sel) {
    selectFirst();
  }
}

/** Looks at the repository again: its status, and whatever the open tab shows. */
async function refresh() {
  if (!isOpen()) return;
  if (!gw.folder) return frame.isLent() ? undefined : showAgentOnly();
  const asked = gw.opening;
  try {
    const repo = await ask(PAGE.gitviewStatus, { folder: gw.folder });
    if (asked !== gw.opening) return; // the window moved to another folder, or closed, meanwhile
    gw.repo = repo;
  } catch (e) {
    if (asked !== gw.opening) return;
    return noRepository(/** @type {Error} */ (e));
  }
  loadGitHub(); // draws the head and tabs again when GitHub answers
  loadWorktrees(); // and the title's branch, when there's another worktree to show
  if (fromGitHub(gw.tab) && !gw.github && !gw.server && gw.repo) {
    await gitHubOf(gw.repo.root); // opened on a list of GitHub's: whether it's there is known first
    if (asked !== gw.opening) return;
  }
  if (fromGitHub(gw.tab) && !onGitHub()) gw.tab = GIT_TAB.changes;
  renderHead();
  renderTabs();
  if (searching()) runSearch(found.text, searchScope(), ask, searchChanged);
  else if (gw.tab === GIT_TAB.agent) showAgentTab();
  else if (gw.tab === GIT_TAB.changes) refreshChanges();
  else if (gw.tab === GIT_TAB.history) {
    gw.commits = [];
    gw.historyDone = false;
    await loadHistory();
  } else await showTabsOwn();
}

/** Issues, Pull requests, Local history or Branches, loaded again. */
async function showTabsOwn() {
  if (gw.tab === GIT_TAB.issues) {
    await showIssuesTab();
  } else if (gw.tab === GIT_TAB.pulls) {
    await showPullsTab();
  } else if (gw.tab === GIT_TAB.local) {
    resetLocal(); // kept since it was last shown: a discard, the timer, a removed worktree
    await showLocalTab();
  } else {
    await loadBranches();
  }
}

// ---- Head and tabs ----

/** The head: the repository's name and branch (called with a status in hand). */
function renderHead() {
  const repo = repoNow();
  showTitle(repo.name);
  repoEl.title = repo.root;
  drawBranch(repo);
  showTabCount(GIT_TAB.changes, changeCount());
  const ctx = writeContext();
  actionsEl.innerHTML = ctx ? headActionsHtml(ctx, gw.pullRequest) : '';
}

function renderTabs() {
  const { tab, repo } = gw;
  // While searching, the list is the search's: no tab is on (a click on one ends the search).
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (box.querySelectorAll('[data-gw-tab]'))) {
    b.classList.toggle('on', b.dataset.gwTab === tab && !searching());
    b.setAttribute('aria-selected', String(b.dataset.gwTab === tab && !searching()));
    // Agent changes with a terminal (in a repository, once Claude changed something or when asked for); the rest
    // with a repository.
    b.hidden = b.dataset.gwTab === GIT_TAB.agent
      ? !agent.tab || (!!repo && !agentCount() && tab !== GIT_TAB.agent)
      : !repo && !!agent.tab;
  }
  // Issues and Pull requests only where gh can reach the repository's GitHub.
  for (const own of [GIT_TAB.issues, GIT_TAB.pulls]) find(box, `[data-gw-tab="${own}"]`).hidden = !onGitHub();
  find(box, `[data-gw-tab="${GIT_TAB.local}"]`).hidden = !isTabShown(GIT_TAB.local);
  showTabCount(GIT_TAB.agent, agentCount());
  searchEl.placeholder = repo || !agent.tab ? SEARCH_ON_TAB[tab] : SEARCH_AGENT;
  listEl.setAttribute('aria-label', /** @type {Record<string, string>} */ (LIST_LABEL)[tab]);
  issueBarEl.hidden = !fromGitHub(tab);
  issuePagerEl.hidden = !fromGitHub(tab);
  showHistoryTools();
  showCommitBox();
  showMergeBar();
}

/** Beside the search: History's choice of commits, or Branches' Clean up (its backups are kept on this computer only). Under it, the path History is of. */
function showHistoryTools() {
  const { tab } = gw, { label, all } = historyScope();
  historyScopeEl.hidden = tab !== GIT_TAB.history;
  historyScopeEl.classList.toggle(ALL_BRANCHES, all);
  historyScopeEl.title = label;
  historyScopeEl.setAttribute('aria-label', `Commits of: ${label}`);
  pruneEl.hidden = tab !== GIT_TAB.branches || !!gw.server;
  const bar = tab === GIT_TAB.history && !searching() ? historyBarHtml() : '';
  historyBarEl.innerHTML = bar;
  historyBarEl.hidden = !bar;
}

/**
 * The commit box under Changes, while there's something to commit. It's drawn once a window opening, so a message
 * being written stays through other tabs and searches (a commit empties it).
 */
function showCommitBox() {
  const { repo } = gw;
  const show = gw.tab === GIT_TAB.changes && !searching() && !!repo && (changeCount() > repo.conflicted.length || !!repo.merge);
  if (show && !commitBoxEl.firstElementChild) commitBoxEl.innerHTML = commitBoxHtml(repoNow());
  if (show) followStaged(commitBoxEl, repoNow());
  commitBoxEl.hidden = !show;
}

wireCommitBox(commitBoxEl, writeContext);

/** Outside a repository (or without a folder): the terminal's Agent changes are all the window shows. */
function showAgentOnly() {
  gw.repo = null;
  gw.tab = GIT_TAB.agent;
  showTitle(AGENT_TITLE);
  repoEl.title = '';
  plainBranch(agent.tab ? tabTitle(agent.tab) : '');
  renderTabs();
  if (searching()) runSearch(found.text, searchScope(), ask, searchChanged);
  else showAgentTab();
}

/** The Agent changes tab: the tree on the left, the file selected (or the first) in the preview on the right. */
function showAgentTab() {
  useRight(true);
  if (agent.selected) showAgentFile(agent.selected); else showFirstAgentFile();
  renderList();
  cursorOnAgentFile();
}

/** @param {string} next */
async function switchTab(next) {
  if ((next === gw.tab && !searching()) || (!gw.repo && next !== GIT_TAB.agent)) return;
  // The box is the repository's search on the other tabs and GitHub's on Issues and Pull requests: it starts empty on
  // either, and a search still waiting for its keys is dropped.
  if (searching() || searchEl.value || fromGitHub(gw.tab) || fromGitHub(next)) endSearch();
  forgetIssue();
  forgetPull();
  Object.assign(gw, { tab: next, selection: null, diffState: null, cursor: -1 });
  renderTabs();
  showNothing();
  if (next === GIT_TAB.agent) {
    showAgentTab();
  } else if (next === GIT_TAB.changes) {
    renderList();
    selectFirst();
  } else if (next === GIT_TAB.history) {
    if (!gw.commits.length) await loadHistory(); else renderList();
  } else {
    await showTabsOwn();
  }
  focusList();
}

// ---- Keeping up ----

const refreshLater = debounce(() => refresh(), REFRESH_DELAY);
// Not while searching: the results would be searched again (code too) under the reader.
const refreshSoon = () => {
  // On a workspace's page behind something else it's looked at as it comes in front (its focus).
  if (isOpen() && (!frame.isLent() || toolInSight(TOOL.git)) && gw.tab === GIT_TAB.changes && !searching()) refreshLater();
};

/**
 * The window on another folder of the repository (a worktree picked in the title), on the tab it shows; Agent changes are
 * a terminal's, so Changes then. A workspace has each worktree on a page of its own.
 * @param {string} folder
 */
function showFolder(folder) {
  const show = gw.tab === GIT_TAB.agent ? GIT_TAB.changes : gw.tab, at = lentTool(TOOL.git);
  if (!at) return void openGitWindow(folder, { show, remote: gw.server });
  opensOn = show;
  placeTool({ ...toolOn(at.ws, folder), full: at.tool.full }, at.ws);
  opensOn = undefined;
}

Object.assign(ui, { refresh, refreshAll, renderTabs, switchTab, showAgentTab, loadHistory, close: closeGitWindow, closed, refreshSoon, showFolder });

// A command ended (a commit, a checkout, an edit) or the window came back: the working tree may have moved on.
on(EVENTS.commandEnding, refreshSoon);
addEventListener('focus', refreshSoon);

// Claude changed a file (or one was taken off the list, or Clear): Agent changes follow.
on(EVENTS.changes, t => {
  if (!isOpen() || t !== agent.tab) return;
  renderTabs();
  if (gw.tab !== GIT_TAB.agent || searching()) return;
  const keep = listEl.scrollTop;
  keepAgentFile();
  renderList();
  cursorOnAgentFile();
  listEl.scrollTop = keep;
});

// The preview moved to another file (N, P): the tree follows.
on(EVENTS.previewShown, ({ tab: t, path }) => {
  if (!isOpen() || t !== agent.tab || gw.tab !== GIT_TAB.agent || searching() || samePath(path, agent.selected)) return;
  agent.selected = path;
  renderList();
  cursorOnAgentFile();
});

// The terminal closed: its changes go, and so does the window when they were all it showed.
on(EVENTS.workspaces, () => {
  if (!isOpen() || !agent.tab || state.tabs.has(agent.tab.id)) return;
  if (!gw.repo) return closeGitWindow();
  startAgent(null);
  if (gw.tab === GIT_TAB.agent) switchTab(GIT_TAB.changes); else renderTabs();
});

/**
 * The folder to open the window on for a terminal: where it works, else its workspace's folder. None for a terminal
 * on a server, whose folder isn't on this PC (and the workspace's would be the wrong repository).
 * @param {Tab | null | undefined} tab
 * @param {Workspace | null | undefined} ws
 */
export const gitFolderOf = (tab, ws) => (onServer(tab) ? null : tab?.cwd ?? ws?.cwd ?? null);

/**
 * The Git window on a terminal's repository (else its workspace's).
 * @param {Tab | null} tab
 * @param {{ own?: boolean }} [options] own: its window, not a workspace's page
 */
export function openGitOf(tab, { own = false } = {}) {
  // The terminal's own workspace: a team member's can be shown while another workspace is active.
  const ws = (tab && wsById(tab.wsId)) ?? wsById(state.activeId);
  // Git on the server, over ssh (a remote repository means a terminal).
  const git = remoteGit(tab);
  if (git) openGitWindow(git.root, { remote: /** @type {Tab} */ (tab).id, agent: tab });
  else if (onServer(tab)) openRemoteGitNotice();
  else openGitWindow(gitFolderOf(tab, ws) ?? (own ? firstWithGit() : null), { agent: tab, own });
}

/** The folder of the first workspace with Git on a page, for a workspace that has no folder. */
const firstWithGit = () => state.workspaces.flatMap(ws => toolsOf(ws).filter(t => t.kind === TOOL.git).map(t => folderOf(ws, t))).find(Boolean) ?? null;

/**
 * So other modules can open it without importing this one (they'd make a cycle through the panes).
 * @param {string | null | undefined} f
 * @param {string} [show]
 */
export const requestGit = (f, show) => emit(EVENTS.openGit, { folder: f, show });

