// @ts-check
// The Git window's worktree picker (js/gitwindow.js): with more than one worktree, the branch in the title is a
// button that lists them (your folder, those a terminal works in with its agent's state, a team run's, those nothing
// uses) and moves the whole window to the one picked. The terminal in use stays as it is. Its rules are
// js/gitworktreepick.js; the Branches tab lists the worktrees too, to remove one (js/gitcleanup.js).

import { PAGE } from './protocol.js';
import { state, tabTitle } from './store.js';
import { escapeHtml, ICONS, tabBadgeHtml } from './ui.js';
import { showMenu, HINT_CHECK } from './popups.js';
import { liveRuns } from './teamstate.js';
import { gw, ui, ask } from './gitwindowstate.js';
import { els, MENU_LOOK } from './gitwindowparts.js';
import { offersPicker, pickGroups, rowHint, stateWord } from './gitworktreepick.js';

/** @typedef {import('./gitsearch.js').RepoStatus} RepoStatus */
/** @typedef {import('./gitcleanup.js').Worktree} Worktree */

/** The title's branch while it's the picker's button, and the picker's menu. */
const PICKER = 'pick';
const PICKER_LOOK = { className: `${MENU_LOOK.className} gw-worktree-menu` };
const { branchEl } = els;

/**
 * A folder as written, whichever way its slashes go; on this computer whatever its letters' case, on a server (where
 * Fix and fix are two folders) as written.
 * @param {string | null | undefined} path
 */
function folderKey(path) {
  const plain = (path ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
  return gw.server ? plain : plain.toLowerCase();
}
/** @param {string | null | undefined} a @param {string | null | undefined} b */
const sameFolder = (a, b) => !!a && !!b && folderKey(a) === folderKey(b);

/** The terminal working in a worktree: one with an agent before a plain shell. @param {Worktree} w */
function tabIn(w) {
  const there = [...state.tabs.values()].filter(t => sameFolder(t.worktree?.path, w.path) || sameFolder(t.cwd, w.path));
  return there.find(t => stateWord(t.agent?.state)) ?? there[0] ?? null;
}

/** The live team run a worktree is of: its own branch's, or a task's. @param {Worktree} w */
function runOf(w) {
  for (const run of liveRuns()) {
    if (sameFolder(run.landingFolder, w.path)) return { id: run.id, run: run.name, task: null };
    const task = run.tasks.find(t => sameFolder(t.folder, w.path));
    if (task) return { id: run.id, run: run.name, task: task.title };
  }
  return null;
}

/**
 * The repository's worktrees as last listed, marked by the one the window shows now; none while the list is another
 * repository's (the window just moved there).
 * @param {RepoStatus} repo
 * @returns {Worktree[]}
 */
function worktreesOf(repo) {
  if (!gw.worktrees.some(w => sameFolder(w.path, repo.root))) return [];
  return gw.worktrees.map(w => ({ ...w, current: sameFolder(w.path, repo.root) }));
}

/** @param {RepoStatus} repo */
const groupsOf = repo => pickGroups(worktreesOf(repo), {
  remote: !!gw.server,
  terminalIn: w => {
    const tab = tabIn(w);
    return tab ? { name: tabTitle(tab), state: stateWord(tab.agent?.state), key: tab.id } : null;
  },
  runOf,
});

/** Turns the picker's button on or off. @param {boolean} picks */
function asButton(picks) {
  branchEl.classList.toggle(PICKER, picks);
  if (picks) {
    branchEl.setAttribute('role', 'button');
    branchEl.tabIndex = 0;
  } else {
    for (const a of ['role', 'tabindex']) branchEl.removeAttribute(a);
  }
}

/** The title with no repository to name a branch of: plain words, or nothing. @param {string} [text] */
export function plainBranch(text = '') {
  branchEl.textContent = text;
  branchEl.title = '';
  asButton(false);
}

/**
 * What the branch says: the worktree shown and its branch, each after its mark on a workspace's page; the window has
 * the terminal's icon instead, and names only a worktree a terminal works in (css/gitpage.css).
 * @param {{ badge: string, worktree: string, branch: string, distance: string, picks: boolean }} shown badge: that
 *   terminal's icon, as markup; worktree: '' for the repository's own folder; distance: how far from its upstream
 */
export function branchHtml({ badge, worktree, branch, distance, picks }) {
  const named = worktree && `${badge}<span class="gw-mark gw-place-only">${ICONS.worktreeRight}</span>`
    + `<span class="gw-pick-name${badge ? '' : ' gw-place-only'}">${escapeHtml(worktree)}</span>`;
  return `${named}<span class="gw-mark gw-branch-icon${badge ? ' gw-place-only' : ''}">${ICONS.git}</span>`
    + `<span class="gw-branch-name">${escapeHtml(branch)}</span>${distance ? `<span class="gw-ab">${distance}</span>` : ''}`
    + (picks ? `<span class="gw-pick-caret">${ICONS.caret}</span>` : '');
}

/**
 * The title's branch: its name and how far it is from its upstream; with another worktree to go to, a button that
 * also names the terminal working in the one shown.
 * @param {RepoStatus} repo
 */
export function drawBranch(repo) {
  const ab = [repo.ahead ? `↑${repo.ahead}` : '', repo.behind ? `↓${repo.behind}` : ''].filter(Boolean).join(' ');
  const name = repo.detached ? 'detached HEAD' : repo.branch;
  const picks = offersPicker(worktreesOf(repo));
  const shown = picks ? groupsOf(repo).flatMap(g => g.rows).find(r => r.current) : null;
  const tab = shown?.terminal ? state.tabs.get(shown.terminal) : null;
  branchEl.innerHTML = branchHtml({
    badge: tab ? tabBadgeHtml(tab) : '', worktree: shown && !shown.own ? shown.label : '', branch: name ?? '', distance: ab, picks,
  });
  // The window says the repository nowhere else (css/gitpage.css).
  const about = `${repo.name}, ${repo.upstream ? `tracking ${repo.upstream}` : 'no upstream'}\n${repo.root}`;
  branchEl.title = picks ? `${about}\nShow another worktree` : about;
  asButton(picks);
}

/**
 * Lists the repository's worktrees, beside git and without holding the window up; the title's branch is drawn again
 * with what it said. Once for a repository, unless `again` (Refresh, or the picker opening: its rows show fresh counts).
 * @param {boolean} [again]
 */
export async function loadWorktrees(again = false) {
  const { repo } = gw;
  if (!repo || (!again && worktreesOf(repo).length)) return;
  const { root } = repo;
  const asked = gw.opening;
  /** @type {Worktree[] | null} */
  const list = await ask(PAGE.gitviewWorktrees, { root }).catch(() => null); // only the picker is missed
  if (!list || asked !== gw.opening || gw.repo?.root !== root) return;
  gw.worktrees = list;
  drawBranch(gw.repo);
}

/**
 * The picker's menu: a heading for each group, a row for each worktree.
 * @param {RepoStatus} repo
 * @returns {import('./popups.js').MenuEntry[]}
 */
function entries(repo) {
  return groupsOf(repo).flatMap(group => [
    { label: group.heading, heading: true },
    ...group.rows.map(r => {
      const tab = r.terminal ? state.tabs.get(r.terminal) : null;
      const hint = escapeHtml(rowHint(r));
      return {
        label: r.label, detail: r.branch, title: r.path, hint, picked: r.current, pickHint: `${hint}${HINT_CHECK}`,
        icon: tab ? tabBadgeHtml(tab) : r.own ? ICONS.folder : ICONS.git,
        action: () => { if (!r.current) ui.showFolder(r.path); },
      };
    }),
  ]);
}

/** Opens the picker under the title's branch, with the worktrees as they are now. */
async function openPicker() {
  if (!branchEl.classList.contains(PICKER)) return;
  const asked = gw.opening;
  await loadWorktrees(true);
  const { repo } = gw;
  // The window moved on or closed while git was asked: the click was for what it showed then.
  if (asked !== gw.opening || !repo || !offersPicker(worktreesOf(repo))) return;
  showMenu(entries(repo), branchEl, { ...PICKER_LOOK, refocus: () => branchEl.focus() });
}

branchEl.addEventListener('click', openPicker);
branchEl.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  openPicker();
});
