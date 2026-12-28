// @ts-check
// Which pull request each branch in the sidebar has, and the user's own open ones (GitHubBranchPulls.cs): GitHub is asked
// once per repository, however many terminals work in it, every minute while Termilly is in front, and soon after a
// branch comes up or the Git window changed something. Only while the sidebar shows them (Settings › Appearance ›
// Layout, or the Pull requests group). Rules: js/pullstatusrules.js; how they look: js/pullstatusrows.js.

import { PAGE } from './protocol.js';
import { state, on, emit, tabsOf, wsById, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';
import { debounce, SECOND_MS } from './util.js';
import { askGitHub } from './github.js';
import { workspaceRepo } from './gitstatus.js';
import { placeOf } from './worktreeplace.js';
import { sameFolder } from './worktreeplacerules.js';
import { byUrgency, isOver } from './pullstatusrules.js';
import { GROUP, cleanedGroups } from './sidebargrouprules.js';

/** @typedef {import('./pullstatusrules.js').BranchPull} BranchPull */
/** A pull request as the sidebar has it: what finds it again, and a folder of its repository here. @typedef {BranchPull & { key: string, root: string }} SidebarPull */
/** A folder of a repository, and the branch there; none on a detached HEAD. @typedef {{ root: string, branch: string | null }} Place */
/** @typedef {{ pulls: Map<number, SidebarPull>, mine: number[], branches: Map<string, number> }} RepoPulls branches: by place, keyOf */

const { sidebarPulls } = SETTING_VALUES;
const REFRESH_MS = 60 * SECOND_MS;
/** How long GitHub gets to work out whether a pull request conflicts: the question itself sets it to work. */
const CONFLICTS_MS = 5 * SECOND_MS;
/** How long new branches gather before they're asked about. */
const SOON_MS = 1.5 * SECOND_MS;

/** By the repository's name on GitHub. @type {Map<string, RepoPulls>} */
const byRepo = new Map();
/** A folder's repository on GitHub; null for one that isn't there (or can't be asked). @type {Map<string, string | null>} */
const repoAt = new Map();
/** The places asked about last, so a new one is asked about at once. */
let asked = new Set();
/** The commits asked about again for their conflicts: once each, the minute's round does the rest. @type {Set<string>} */
const followed = new Set();
let askedAt = 0;
let asking = false;
let again = false;

/** Where a branch's pull request shows on the rows: one of SETTING_VALUES.sidebarPulls. */
export const pullsShown = () => state.settings.interface?.sidebarPulls ?? sidebarPulls.default;
const wanted = () => pullsShown() !== sidebarPulls.off || cleanedGroups(state.sidebar.groups).shown.includes(GROUP.pulls);

// ---- Where ----

/** A workspace's own folder, when it's a repository here. @param {Workspace} ws @returns {(Place & { worktree: boolean }) | null} */
function workspacePlace(ws) {
  const repo = ws.remote || ws.tmux || ws.team ? null : workspaceRepo(ws);
  return repo && !repo.remote ? { root: repo.root, branch: repo.detached ? null : repo.branch ?? null, worktree: !!repo.worktree } : null;
}

/** A terminal's worktree. @param {Tab} tab @returns {Place | null} */
function tabPlace(tab) {
  const { repo, inWorktree, branch } = placeOf(tab);
  const root = repo?.remote ? null : repo?.root ?? tab.worktree?.path;
  return inWorktree && root ? { root, branch } : null;
}

/** A workspace's own folder and its terminals' worktrees. @param {Workspace} ws @returns {Place[]} */
const placesIn = ws => [workspacePlace(ws), ...tabsOf(ws).map(tabPlace)].filter(p => p !== null);
const places = () => state.workspaces.flatMap(placesIn);
const keyOf = (/** @type {Place} */ { root, branch }) => `${root}\n${branch ?? ''}`;

// ---- Asking ----

/** The places by repository, by what each folder's origin says now. @returns {Promise<Map<string, Place[]>>} */
async function placesByRepo() {
  const now = places();
  asked = new Set(now.map(keyOf));
  /** @type {Map<string, Place[]>} */
  const found = new Map();
  if (!now.length) return found;
  /** @type {{ root: string, repo: string | null }[]} */
  const origins = await askGitHub(PAGE.githubOrigins, { roots: [...new Set(now.map(p => p.root))] });
  for (const { root, repo } of origins) repoAt.set(root, repo);
  for (const place of now) {
    const repo = repoAt.get(place.root);
    if (repo) found.set(repo, [...found.get(repo) ?? [], place]);
  }
  return found;
}

/** @param {string} repo @param {Place[]} at */
async function askRepository(repo, at) {
  const { root } = at[0];
  const asks = new Map(at.flatMap(p => (p.branch ? [[keyOf(p), { root: p.root, branch: p.branch }]] : [])));
  /** @type {{ pulls: BranchPull[], mine: number[], branches: { root: string, branch: string, number: number }[] }} */
  const said = await askGitHub(PAGE.githubBranchPulls, { root, repo, places: [...asks.values()] });
  byRepo.set(repo, {
    pulls: new Map(said.pulls.map(p => [p.number, { ...p, root, key: `${repo}#${p.number}` }])),
    mine: said.mine,
    branches: new Map(said.branches.map(b => [keyOf(b), b.number])),
  });
}

/** Asks again soon about those GitHub was still working out. */
function followUnknown() {
  const unknown = [...byRepo.values()].flatMap(r => [...r.pulls.values()]).filter(p => p.mergeUnknown && !isOver(p))
    .map(p => `${p.key}@${p.headCommit}`).filter(commit => !followed.has(commit));
  if (!unknown.length) return;
  for (const commit of unknown) followed.add(commit);
  setTimeout(() => void refreshPulls(), CONFLICTS_MS);
}

/** Everything known, to compare. */
const known = () => JSON.stringify([...byRepo].map(([repo, r]) => [repo, [...r.pulls.values()], r.mine, [...r.branches]]));

/** Asks about every repository. One round at a time: a second asked for meanwhile follows. */
export async function refreshPulls() {
  if (!wanted()) return;
  if (asking) return void (again = true);
  asking = true;
  try {
    askedAt = Date.now();
    const before = known();
    const repos = await placesByRepo();
    // No answer for a moment (the network, GitHub): what it said before stays.
    await Promise.allSettled([...repos].map(([repo, at]) => askRepository(repo, at)));
    for (const repo of byRepo.keys()) if (!repos.has(repo)) byRepo.delete(repo);
    if (known() !== before) emit(EVENTS.sidebar);
    followUnknown();
  } finally {
    asking = false;
  }
  if (again) {
    again = false;
    refreshSoon();
  }
}

const refreshSoon = debounce(() => void refreshPulls(), SOON_MS);
const refreshWhenDue = () => { if (Date.now() - askedAt >= REFRESH_MS) void refreshPulls(); };

on(EVENTS.gitChanged, () => refreshSoon());
on(EVENTS.workspaces, () => { if (wanted() && places().some(p => !asked.has(keyOf(p)))) refreshSoon(); });
// Turned on, in Settings or the groups' menu: asked when nothing recent is known.
let wantedBefore = false;
for (const event of [EVENTS.settings, EVENTS.sidebar]) {
  on(event, () => {
    const now = wanted();
    if (now && !wantedBefore) refreshWhenDue();
    wantedBefore = now;
  });
}
addEventListener('focus', refreshWhenDue);
setInterval(() => { if (document.hasFocus()) refreshWhenDue(); }, REFRESH_MS);

// ---- What is known ----

/** @param {Place | null} place @returns {SidebarPull | null} */
function pullAt(place) {
  const repo = place?.branch ? byRepo.get(repoAt.get(place.root) ?? '') : undefined;
  const pull = place && repo?.pulls.get(repo.branches.get(keyOf(place)) ?? 0);
  return pull ? { ...pull, root: place.root } : null;
}

/**
 * The pull request of the branch a workspace's own folder is on. One that's over shows only in a worktree, which is there
 * to be cleaned up: a repository goes on with its next branch.
 * @param {Workspace} ws
 */
export function pullOfWorkspace(ws) {
  const place = workspacePlace(ws);
  const pull = pullAt(place);
  return pull && isOver(pull) && !place?.worktree ? null : pull;
}

/** The pull request of the worktree a terminal works in; not its workspace's own, which that row shows. @param {Tab} tab */
export function pullOfTab(tab) {
  const pull = pullAt(tabPlace(tab));
  const ws = pull && wsById(tab.wsId);
  return ws && pullOfWorkspace(ws)?.key === pull.key ? null : pull;
}

/** The pull request of the branch a terminal works on, in its own worktree or in its workspace's folder; none while nothing in the sidebar asks for them. @param {Tab} tab */
export function pullBeside(tab) {
  if (!wanted()) return null;
  const own = pullAt(tabPlace(tab));
  const ws = own ? null : wsById(tab.wsId);
  return own ?? (ws && sameFolder(placeOf(tab).repo?.root, workspacePlace(ws)?.root) ? pullOfWorkspace(ws) : null);
}

/** Everything a workspace has, the most urgent first. @param {Workspace} ws @returns {SidebarPull[]} */
export const pullsIn = ws => byUrgency([pullOfWorkspace(ws), ...tabsOf(ws).map(pullOfTab)].filter(p => p !== null));

/** The Pull requests group: the user's own open ones and those the rows show, each once, the most urgent first. */
export function listedPulls() {
  const mine = [...byRepo.values()].flatMap(r => r.mine.map(n => r.pulls.get(n)).filter(p => p !== undefined));
  return byUrgency([...new Map([...mine, ...state.workspaces.flatMap(pullsIn)].map(p => [p.key, p])).values()]);
}

/** The workspace a pull request belongs to: the one that shows it from its folder (other clones have it too), else the first in its repository. @param {SidebarPull} pull */
export const workspaceOfPull = ({ key, root }) => state.workspaces.find(ws => pullsIn(ws).some(p => p.key === key && p.root === root))
  ?? state.workspaces.find(ws => placesIn(ws).some(place => pullByKey(key, place.root))) ?? null;

/** The pull request of a row, in that row's own folder: other clones have it too. None once the folder is another repository's. @param {string} key @param {string} root @returns {SidebarPull | null} */
export function pullByKey(key, root) {
  const pull = [...byRepo.get(repoAt.get(root) ?? '')?.pulls.values() ?? []].find(p => p.key === key);
  return pull ? { ...pull, root } : null;
}

/** Whether a terminal still works in the worktree Termilly made for it: what cleaning up would remove. @param {Tab} tab */
export const inOwnWorktree = tab => sameFolder(tabPlace(tab)?.root, tab.worktree?.path);

/** Whether a terminal is still on a pull request's branch, in its folder. @param {Tab} tab @param {SidebarPull} pull */
export function isOnPull(tab, { key, root }) {
  const pull = pullAt(tabPlace(tab));
  return pull?.key === key && pull.root === root;
}

/** The terminal in a pull request's worktree: one with an agent before a plain shell. @param {SidebarPull} pull @param {(tab: Tab) => boolean} hasAgent */
export function tabOfPull(pull, hasAgent) {
  const there = state.workspaces.flatMap(tabsOf).filter(tab => isOnPull(tab, pull));
  return there.find(hasAgent) ?? there[0] ?? null;
}
