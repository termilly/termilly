// @ts-check
// The Git window's parts on screen (js/gitwindow.js): its markup, the elements its modules draw into, the window of
// its own it opens in, and what every part of it uses to show something: the title, which right side shows, git's
// own words when something failed.

import { escapeHtml, ICONS } from './ui.js';
import { onTitlePress } from './dragout.js';
import { modal } from './dialogs.js';
import { DIFF_SIDE, GITHUB_UNAVAILABLE } from './constants.js';
import { byId, find, field, resizeByGrip } from './dom.js';
import { ownWindow } from './ownwindow.js';
import { CONFLICT, ITEM } from './gitsearch.js';
import { hostPreview } from './gitagent.js';
import { gw, ui, GIT_TAB, hasLocalHistory } from './gitwindowstate.js';
import { showMenu, SEPARATOR } from './popups.js';
import { menuButtonHtml, wireTitleMenu, MENU_BUTTON } from './titlepins.js';
import { wireDragOut, dockDrop, systemDrag } from './panes.js';
import { isDetached } from './windows.js';
import { lentTool, openOut } from './workspacetools.js';
import { placeEntries, sendByDrag, wireWidth, WIDTH_HTML } from './workspacetoolmenu.js';
import { TOOL } from './workspacetoolrules.js';
import { PULL_ICON } from './gitpulls.js';

export const CHEVRON = '<svg viewBox="0 0 12 12"><path d="M4.5 3L7.5 6 4.5 9"/></svg>';
const REFRESH = '<svg viewBox="0 0 16 16"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3"/></svg>';
/** The buttons in the window's head (data-gw). */
export const HEAD_BUTTON = Object.freeze({ close: 'close', refresh: 'refresh' });
/**
 * Which list a file is in, as GitView.cs takes it for its diff and actions; a file in a commit is on the 'commit'
 * side. 'conflict' is the Conflicts section's own, whose files are unstaged.
 */
export const SIDE = Object.freeze({ ...DIFF_SIDE, conflict: CONFLICT });
/** The window's title before (or without) a repository, and with Agent changes alone (outside a repository). */
export const GIT_TITLE = 'Git';
export const AGENT_TITLE = 'Agent changes';
/** What was kept before it could be lost: in the window's menu, and a tab while it shows. */
const LOCAL_LABEL = 'Local history';
/** The toolbar's Git button (index.html), which opens the window (main.js) and lends it its icon. */
export const GIT_BUTTON_ID = 'git-button';
/** The Git window's own window: its name, and where it was left. */
const WINDOW_KEY = 'git';
/** A conflicted file's status title, and its side's label over its diff. */
export const CONFLICT_LABEL = 'Conflict';
/** The changes window's layout, which this window shares (app.css): a side list's row and the grip between. */
export const ROW = '.cw-row';
const GRIP = '.cw-grip';
/** How narrow and how wide the file list can be dragged. */
const SIDE_MIN_PX = 240;
const SIDE_MAX_PX = 720;
/** What the search box says it looks through outside a repository: only Claude's changes. */
export const SEARCH_AGENT = 'Search the files Claude changed';
const SEARCH_REPO = 'Search changes, commits, code, branches and tags';
/** And on each tab in a repository: what's looked for there first (its tooltip has the rest). @type {Readonly<Record<string, string>>} */
export const SEARCH_ON_TAB = Object.freeze({
  [GIT_TAB.agent]: SEARCH_REPO, [GIT_TAB.changes]: 'Search changes', [GIT_TAB.history]: 'Search history', [GIT_TAB.branches]: 'Search branches',
  [GIT_TAB.local]: SEARCH_REPO, [GIT_TAB.issues]: 'Search issues on GitHub', [GIT_TAB.pulls]: 'Search pull requests on GitHub',
});
/** Lines that get shorter: which commits History lists. */
const SCOPE_ICON = '<svg viewBox="0 0 16 16"><path d="M2 4.5h12M4 8.5h8M6 12.5h4"/></svg>';
/** A broom: Clean up branches. */
const PRUNE_ICON = '<svg viewBox="0 0 16 16"><path d="M8.5 1.5v6M4.5 10.5v-1a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1zM4.5 10.5l-1 4h10l-1-4M6.5 14.5v-2M10.5 14.5v-2"/></svg>';

/** The tabs, in their order: each one's icon, name and tooltip; those with away show only where they have something. */
const TABS = [
  { tab: GIT_TAB.agent, icon: ICONS.agents, name: AGENT_TITLE, title: 'The files Claude changed in this terminal', away: true },
  { tab: GIT_TAB.changes, icon: ICONS.file, name: 'Changes' },
  { tab: GIT_TAB.history, icon: ICONS.clock, name: 'History' },
  { tab: GIT_TAB.branches, icon: ICONS.git, name: 'Branches' },
  { tab: GIT_TAB.local, icon: ICONS.history, name: LOCAL_LABEL, title: 'Uncommitted work kept before it could be lost, and branch backups', away: true },
  { tab: GIT_TAB.issues, icon: ICONS.issue, name: 'Issues', title: 'The repository’s issues on GitHub', away: true },
  { tab: GIT_TAB.pulls, icon: PULL_ICON, name: 'Pull requests', title: 'The repository’s pull requests on GitHub', away: true },
];
const tabHtml = (/** @type {typeof TABS[number]} */ { tab, icon, name, title, away }) =>
  `<button data-gw-tab="${tab}" role="tab"${title ? ` title="${title}"` : ''}${away ? ' hidden' : ''}>${icon}<span>${name}</span><i class="gw-tab-count"></i></button>`;

/** The window's menus stand over it, also where it's over the main window (css/menus.css). */
export const MENU_LOOK = Object.freeze({ className: 'git-menu' });

export const layer = document.createElement('div');
layer.className = 'modal-layer settings-layer changes-layer git-layer';
layer.hidden = true;
layer.innerHTML = `
  <div class="settings changes-win git-win" role="dialog" aria-modal="true" aria-labelledby="gw-word gw-repo">
    <div class="set-head">
      <span class="title-icon gw-icon"></span>
      <div class="gw-names">
        <h2 id="gw-title" class="gw-title"><span class="gw-word" id="gw-word">${GIT_TITLE}</span>${menuButtonHtml('Git menu')}<span class="gw-repo" id="gw-repo"></span></h2>
        <span class="gw-branch"></span>
      </div>
      <span class="spacer"></span>
      <span class="gw-actions"></span>
      ${WIDTH_HTML}
      <button class="pane-btn gw-refresh" data-gw="${HEAD_BUTTON.refresh}" title="Refresh (F5)">${REFRESH}</button>
      <button class="set-close" data-gw="${HEAD_BUTTON.close}" title="Close (Esc)">${ICONS.closeWindow}</button>
    </div>
    <div class="gw-tabbar"><span class="gw-tabs" role="tablist">${TABS.map(tabHtml).join('')}</span></div>
    <div class="gw-merge-bar" hidden></div>
    <div class="cw-main">
      <div class="cw-side gw-side">
        <div class="gw-search">
          <label class="gw-find">${ICONS.search}<input aria-label="Search the repository"
            title="Finds text in the files Claude changed here, changed files, commit messages, hashes and authors, the lines commits changed, and branch and tag names (Ctrl+F)"
            spellcheck="false" autocomplete="off"><kbd aria-hidden="true">Ctrl+F</kbd></label>
          <button class="gw-scope" aria-haspopup="menu" hidden>${SCOPE_ICON}</button>
          <button class="gw-scope" data-prune aria-label="Clean up branches" title="Clean up branches: delete those whose work is done, with Undo" hidden>${PRUNE_ICON}</button>
        </div>
        <div class="pal-filters gw-filters" hidden></div>
        <div class="gw-issue-bar" hidden></div>
        <div class="gw-history-bar" hidden></div>
        <div class="gw-list" tabindex="0" role="listbox" aria-label="Files"></div>
        <div class="gw-issue-pager" hidden></div>
        <div class="gw-commitbox" hidden></div>
      </div>
      <div class="cw-grip" title="Drag to resize"></div>
      <div class="gw-right" tabindex="-1"></div>
      <div class="gw-preview" hidden></div>
    </div>
  </div>`;
document.body.append(layer);

const box = find(layer, '.git-win');
// Its title bar starts with its toolbar button's icon, as the other windows of their own do.
const iconEl = find(box, '.gw-icon');
iconEl.innerHTML = /** @type {Element} */ (byId(GIT_BUTTON_ID).firstElementChild).outerHTML;

/** The elements the window's parts draw into. */
export const els = Object.freeze({
  box,
  repoEl: find(box, '.gw-repo'),
  previewEl: find(layer, '.gw-preview'),
  branchEl: find(layer, '.gw-branch'),
  searchEl: field(layer, '.gw-search input'),
  filtersEl: find(layer, '.gw-filters'),
  listEl: find(layer, '.gw-list'),
  sideEl: find(layer, '.gw-side'),
  rightEl: find(layer, '.gw-right'),
  actionsEl: find(layer, '.gw-actions'),
  issueBarEl: find(layer, '.gw-issue-bar'),
  issuePagerEl: find(layer, '.gw-issue-pager'),
  historyBarEl: find(layer, '.gw-history-bar'),
  historyScopeEl: find(layer, '.gw-scope'),
  pruneEl: find(layer, '[data-prune]'),
  commitBoxEl: find(layer, '.gw-commitbox'),
  mergeBarEl: find(layer, '.gw-merge-bar'),
});

resizeByGrip(find(box, GRIP), els.sideEl, SIDE_MIN_PX, SIDE_MAX_PX);
onTitlePress(/** @type {HTMLElement} */ (box.firstElementChild), box);

/** Git as it goes to a workspace: that workspace's repository, on the worktree shown if it's one of its own (gitwindow.js forWorkspace). */
const sent = () => ({ kind: TOOL.git, ...(gw.repo && !gw.server ? { folder: gw.repo.root } : {}) });
const toWorkspace = sendByDrag(TOOL.git, sent);
const TITLE = '#gw-title';
/** What drags the window onto a workspace, where the title bar itself moves it (Linux). */
const HANDLE = `${TITLE}, .gw-branch`;
const head = /** @type {HTMLElement} */ (box.firstElementChild);
/** The window's menu: Local history, and its place in a workspace. @returns {import('./popups.js').MenuEntry[]} */
export const gitMenu = () => [
  ...(hasLocalHistory() ? /** @type {import('./popups.js').MenuEntry[]} */ ([{ id: 'localHistory', label: LOCAL_LABEL, icon: ICONS.history, action: () => void ui.switchTab(GIT_TAB.local) }, SEPARATOR]) : []),
  ...placeEntries(TOOL.git, sent),
];
wireTitleMenu(head, TITLE, at => showMenu(gitMenu(), at, MENU_LOOK));
wireWidth(head, TOOL.git);
// On a workspace's page its title bar is dragged as a panel's: onto another workspace, or out into a window of its own.
wireDragOut(head, box, {
  name: GIT_TITLE, icon: /** @type {Element} */ (byId(GIT_BUTTON_ID).firstElementChild).outerHTML, handle: HANDLE,
  detach: () => {
    const at = lentTool(TOOL.git);
    if (at) openOut(at.ws, at.tool);
    return false;
  },
  isDetached: () => isDetached(WINDOW_KEY), side: () => '', dockAt: toWorkspace.at, dockTo: toWorkspace.to,
  still: () => !frame.isLent() && !isDetached(WINDOW_KEY),
});

/**
 * A window's title bar starts with the tabs, and its menu and branch stand by its buttons: the repository's name is in the
 * branch's tooltip. On a workspace's page the bar names the page and drags it, and the tabs stand under it.
 * @param {boolean} onPage
 */
export function placeTabs(onPage) {
  const part = (/** @type {string} */ selector) => find(box, selector);
  const tabs = part('.gw-tabbar'), spacer = part('.set-head > .spacer'), refresh = part('.gw-refresh'), names = part('.gw-names');
  find(names, MENU_BUTTON).innerHTML = onPage ? ICONS.caret : ICONS.more;
  if (onPage) {
    iconEl.after(names, spacer, els.actionsEl);
    part('.set-close').before(refresh);
    els.mergeBarEl.before(tabs);
  } else {
    iconEl.after(tabs, spacer, refresh, names, els.actionsEl);
  }
}
placeTabs(false);

/** How many of something a tab has, after its name. @param {string} tab @param {number} n */
export const showTabCount = (tab, n) => { find(box, `[data-gw-tab="${tab}"] .gw-tab-count`).textContent = n ? ` ${n}` : ''; };

/** What the list shows under the row picked, on a page as narrow as a chat: what's on the right of the window. */
const COLUMN = 'gw-column';
const FOLDED = 'folded';
const ROW_AWAY = 'row-away';
/** @param {boolean} column */
export function showInColumn(column) {
  if (box.classList.toggle(COLUMN, column)) placeDetail();
  else find(box, '.cw-main').append(els.rightEl, els.previewEl);
}

/** In a column, what's picked stands under its row, and goes with it in a folded section; opened from elsewhere, above the list. */
export function placeDetail() {
  if (!box.classList.contains(COLUMN)) return;
  const row = els.listEl.querySelector(`${ROW}.selected`);
  els.rightEl.classList.toggle(ROW_AWAY, !row && gw.selection?.kind === ITEM.file);
  if (row) row.after(els.rightEl, els.previewEl);
  else els.listEl.prepend(els.rightEl, els.previewEl);
}

/** What scrolls a part of the right side: itself, or in a column the list it stands in. @param {HTMLElement} part */
export const detailScroller = part => (box.classList.contains(COLUMN) ? els.listEl : part);

/** Folds what's under the row picked, or shows it again; false when it isn't in a column. */
export const foldDetail = () => box.classList.contains(COLUMN) && (els.rightEl.classList.toggle(FOLDED), true);
export const unfoldDetail = () => els.rightEl.classList.remove(FOLDED);
/** Whether an event is on what stands under a row, not on the list's own rows. @param {Event} e */
export const onDetail = e => [els.rightEl, els.previewEl].some(el => el.contains(/** @type {Node} */ (e.target)));

/** The window of its own the Git window always opens in (over the main window where there can be none). */
export const frame = ownWindow({
  key: WINDOW_KEY, title: GIT_TITLE, layer, box, header: /** @type {HTMLElement} */ (box.firstElementChild),
  close: () => ui.close(),
  onShown: win => {
    // Coming back to the window, as to the main one, looks at the working tree again.
    win?.addEventListener('focus', () => ui.refreshSoon());
    els.listEl.focus();
  },
  onGone: () => ui.closed(),
  onDragged: dockDrop(toWorkspace.at, toWorkspace.to),
  dragHandle: systemDrag ? HANDLE : undefined,
});
export const isOpen = frame.isOpen;

/**
 * What a workspace's page says after Git: the repository's name, or what it shows without one; the window's own title
 * (the taskbar's) starts with it.
 * @param {string} text
 */
export function showTitle(text) {
  const shown = text === GIT_TITLE ? '' : text;
  els.repoEl.textContent = shown;
  frame.setTitle(shown ? `${shown} - ${GIT_TITLE}` : GIT_TITLE);
}

/**
 * Which right side shows: the change preview (Agent changes and their search hits), or the window's own.
 * @param {boolean} preview
 */
export function useRight(preview) {
  els.rightEl.hidden = preview;
  els.previewEl.hidden = !preview;
  hostPreview(preview ? els.previewEl : null);
}

export function showNothing() {
  useRight(false);
  els.rightEl.innerHTML = '';
}

/**
 * Whether the repository is on GitHub, so the Issues and Pull requests tabs show (gh runs on this PC only). When
 * GitHub can't be used (gh missing, signed out, no answer), they say why rather than going away.
 */
export const onGitHub = () => !gw.server && !!gw.github
  && (gw.github.available || (!!gw.github.reason && gw.github.reason !== GITHUB_UNAVAILABLE.notGitHub));

/**
 * git's own words when an action failed, in a popup over the window; the window keeps the keyboard after.
 * @param {string} text
 */
export async function showGitError(text) {
  await modal('git-error', `
    <h3>Git didn't do that</h3>
    <pre class="git-error-text">${escapeHtml(text)}</pre>
    <div class="dialog-actions"><button class="btn primary" data-ok autofocus>OK</button></div>`, (dialog, close) => {
    return { submit: () => close(true) };
  });
  els.listEl.focus();
}
