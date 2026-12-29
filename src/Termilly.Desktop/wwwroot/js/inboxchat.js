// @ts-check
// Open chat on an agent's notification (js/inboxreplies.js): it goes to the terminal the note came from while it's
// open, to the one holding its conversation now if the user reopened it already (not a second copy), or brings the
// conversation back: the closed terminal reopened from Recently closed, or, gone from there, a new one resuming it.

import { agentSessionOf, savedAgentSession } from './agentsession.js';

/** @typedef {import('./inbox.js').Note} Note */
/** @typedef {import('./agentsession.js').AgentSessionToResume} AgentSessionToResume */
/** @typedef {{ id: string, agentSession?: string }} ClosedEntry a terminal in Recently closed (palette.js HistoryEntry) */
/** @typedef {{ wsId: string | null, name: string, profile: string | null }} ResumeWhere where a conversation comes back */

/**
 * The conversation a note's terminal held, ready to resume, or null.
 * @param {Note} n
 */
export const chatOf = n => (n.chat ? savedAgentSession(n.chat) : null);

/**
 * The conversation a terminal holds, or is resuming (its first report not in yet).
 * @param {Tab} tab
 */
const sessionIn = tab => agentSessionOf(tab)?.agentSession ?? tab.resuming?.session ?? null;

/**
 * The terminal a note belongs to now: its own while it's open, else (not a team's) the open one holding its
 * conversation; null once neither is open.
 * @param {Note} n
 * @param {Iterable<Tab>} tabs the open terminals
 * @returns {Tab | null}
 */
export function chatTabOf(n, tabs) {
  const session = n.team ? null : chatOf(n)?.session ?? null;
  let holding = null;
  for (const tab of tabs) {
    if (n.tabId && tab.id === n.tabId) return tab;
    if (session && !holding && sessionIn(tab) === session) holding = tab;
  }
  return holding;
}

/**
 * Open chat, with what it reaches: the open terminals, Recently closed (asked for when the list may be behind), how a
 * closed terminal is reopened, how a conversation resumes in a new one, and going to a terminal.
 * @param {{ tabs: () => Iterable<Tab>, closed: () => Promise<ClosedEntry[]>, reopen: (entry: any) => Tab | Promise<Tab | null>,
 *   resume: (saved: AgentSessionToResume, where: ResumeWhere) => Tab | null, arrive: (tab: Tab) => void }} deps
 *   resume gives null when it can't be where the conversation was (its server's profile is gone)
 */
export function chatOpener({ tabs, closed, reopen, resume, arrive }) {
  /** Notes whose chat is being brought back: a second click waits for the first. @type {Set<string>} */
  const going = new Set();
  /**
   * Goes to a note's chat, or brings it back; nothing without an open terminal or a kept conversation.
   * @param {Note} n
   * @param {(tab: Tab) => void} [go] how it goes to the terminal, where not as everywhere
   */
  return async function openChat(n, go = arrive) {
    const open = chatTabOf(n, tabs());
    if (open) return go(open);
    const saved = chatOf(n);
    if (!saved || going.has(n.key)) return;
    going.add(n.key);
    try {
      // Reopened while Recently closed was asked for: that one, not another.
      const entry = (await closed()).find(e => e.agentSession === saved.session);
      const now = chatTabOf(n, tabs());
      if (now) return go(now);
      // An agent on a server (ssh typed in a local shell, say) can't resume in a new local terminal: only its own comes back.
      if (!entry && n.remote) return;
      const tab = entry ? await reopen(entry) : resume(saved, { wsId: n.wsId ?? null, name: n.name ?? '', profile: n.profile ?? null });
      if (tab) go(tab);
    } finally {
      going.delete(n.key);
    }
  };
}
