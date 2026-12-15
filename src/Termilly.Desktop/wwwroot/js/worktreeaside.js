// @ts-check
// Set aside for later (research/mockups/worktrees-finish, 3): the done card closes an agent's terminal and keeps its
// worktree and branch; the workspace's menu lists what was set aside, and Open starts the agent again there, resuming
// its session.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { wsById, runningAgent, persist, emit, EVENTS, tabTitle, resumeAgentCommand } from './store.js';
import { agentKind } from './agentkinds.js';
import { escapeHtml, ICONS } from './ui.js';
import { showToast } from './toasts.js';
import { newTab, closeTab } from './panes.js';
import { timeAgo } from './util.js';

/**
 * A worktree set aside: where it is, the agent that worked there and its session (to resume), the terminal's name,
 * when, what the branch held then, the To do tasks it's for, and what its card asked (so it isn't asked again).
 * @typedef {{ repo: string, path: string, branch: string, base?: string | null, agent: string | null, session: string | null,
 *   title: string, at: number, commits: number, uncommitted: number, tasks?: string[], ask?: import('./worktreeaskrules.js').WorkAsk }} SetAside
 */

/** The worktrees whose terminals are closing to be set aside: their closing asks nothing (js/worktreeclose.js). @type {Set<string>} */
const closing = new Set();

/** The set-aside worktrees being opened: a second Open while git looks opens nothing more. @type {Set<string>} */
const opening = new Set();

/** Whether a worktree's terminal is closing to be set aside. @param {{ path: string }} wt */
export const isSettingAside = wt => closing.has(wt.path);

/**
 * Sets a terminal's worktree aside: its terminal closes, the worktree and branch stay, and its workspace lists it.
 * @param {Tab} tab
 * @param {{ commits: number, uncommitted: number } | null} work what the branch holds now
 */
export function setAside(tab, work) {
  const wt = tab.worktree;
  const ws = wsById(tab.wsId);
  if (!wt || !ws) return;
  const agent = runningAgent(tab);
  /** @type {SetAside} */
  const entry = {
    repo: wt.repo, path: wt.path, branch: wt.branch, base: wt.base ?? null, agent, session: agent ? tab.agent?.session ?? null : null,
    title: tabTitle(tab), at: Date.now(), commits: work?.commits ?? 0, uncommitted: work?.uncommitted ?? 0,
    ...(wt.tasks ? { tasks: wt.tasks } : {}), ...(wt.ask ? { ask: wt.ask } : {}),
  };
  ws.setAside = [...(ws.setAside ?? []).filter(s => s.path !== wt.path), entry];
  closing.add(wt.path);
  try {
    closeTab(tab);
  } finally {
    closing.delete(wt.path);
  }
  persist();
  emit(EVENTS.workspaces);
}

/**
 * What a set-aside worktree held, in a line: "3 commits · 2 h ago".
 * @param {SetAside} s
 */
function heldLine(s) {
  const commits = `${s.commits} commit${s.commits === 1 ? '' : 's'}`;
  const files = s.uncommitted ? `, ${s.uncommitted} file${s.uncommitted === 1 ? '' : 's'} not committed` : '';
  return `${commits}${files} · ${timeAgo(s.at)}`;
}

/**
 * Opens a set-aside worktree again: a terminal there with its agent resuming its session (or started anew), and the
 * workspace's list forgets it. One whose folder is gone is only forgotten.
 * @param {Workspace} ws
 * @param {SetAside} s
 */
async function openAside(ws, s) {
  if (opening.has(s.path)) return;
  opening.add(s.path);
  try {
    await reopen(ws, s);
  } finally {
    opening.delete(s.path);
  }
}

/**
 * @param {Workspace} ws
 * @param {SetAside} s
 */
async function reopen(ws, s) {
  const look = await request(PAGE.worktreeWork, { repo: s.repo, path: s.path, branch: s.branch, into: s.base ?? null });
  // Git that couldn't answer leaves it listed, to try again.
  if (!look.ok) return void showToast({ text: look.message });
  ws.setAside = (ws.setAside ?? []).filter(x => x.path !== s.path);
  persist();
  emit(EVENTS.workspaces);
  if (!look.work?.exists) return void showToast({ text: `The worktree ${s.branch} is gone.` });
  const command = (s.session && s.agent && resumeAgentCommand(s.session, s.agent)) || (s.agent ? agentKind(s.agent).program : null);
  const tab = newTab({ wsId: ws.id, cwd: s.path, name: s.title || null, command });
  tab.worktree = { repo: s.repo, path: s.path, branch: s.branch, ...(s.base ? { base: s.base } : {}), ...(s.tasks ? { tasks: s.tasks } : {}), ...(s.ask ? { ask: s.ask } : {}) };
  persist();
  emit(EVENTS.tab, tab);
}

/**
 * The workspace menu's rows of what was set aside there: a heading, then each worktree with Open. None when nothing was.
 * @param {Workspace} ws
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function asideMenuItems(ws) {
  const list = ws.setAside ?? [];
  if (!list.length) return [];
  return [
    { label: 'Set aside', heading: true },
    ...list.map(s => ({
      label: s.branch.slice(s.branch.lastIndexOf('/') + 1), icon: ICONS.git, hint: escapeHtml(heldLine(s)),
      title: `Open starts ${s.agent ? agentKind(s.agent).short : 'a terminal'} again in ${s.path}`, action: () => openAside(ws, s),
    })),
  ];
}
