// @ts-check
// The agent a terminal's Chat view shows (js/compact.js): this computer's own as the terminal knows it (tab.agent), or
// for a paired computer's terminal the one that computer says runs in it (js/phonechat.js there, tab.virtual.chat
// here). Only the view reads it from here: to the rest of the app a paired computer's terminal has no agent, so its
// news, sounds and notifications stay that computer's, and nothing here hibernates it or types to it by itself.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { emit, runningAgent, shownAgent, runsClaude, EVENTS } from './store.js';
import { AGENTS } from './agentkinds.js';

/** @typedef {import('./phonechat.js').ChatAgent} ChatAgent */

export { chatAgent } from './chatreport.js';

/** The agent running in the terminal (one of AGENT_KIND), or null. @param {Tab} tab */
export const chatRuns = tab => runningAgent(tab) ?? tab.virtual?.chat?.kind ?? null;

/** The agent the chat is with: the one running there, or, while another takes its place, the one that left. @param {Tab} tab */
export const chatKind = tab => shownAgent(tab) ?? chatRuns(tab);

/** Whether the agent running there has reported (store.js runsClaude). @param {Tab} tab */
export const chatReports = tab => runsClaude(tab) || !!tab.virtual?.chat?.report;

/**
 * The session the view follows: the one the agent reported, or else the one Termilly resumed in it (Codex reports
 * nothing before its first prompt, so a session restored at start would show nothing until then). While another agent
 * takes over, the one whose work it is: the chat changes once, when that agent has it.
 * @param {Tab} tab
 */
export const chatSession = tab => tab.handing?.talk?.session ?? tab.agent?.session ?? tab.start?.resumeSession ?? tab.virtual?.chat?.session ?? null;

/** Whether what's typed reaches the agent: not while a paired computer's terminal has lost its connection. @param {Tab} tab */
export const reachesAgent = tab => !tab.virtual?.lost;

/** Types into the terminal's agent from the view, wherever the terminal is. @param {Tab} tab @param {string} data */
export const typeInChat = (tab, data) => (tab.virtual
  ? send(PAGE.pcInput, { tab: tab.id, data })
  : send(PAGE.input, { id: tab.id, data }));

/** Has the session's lines sent for the view (HOST.compactLines), or with no session no more. @param {Tab} tab @param {string | null} session */
export const followSession = (tab, session) => (tab.virtual
  ? send(PAGE.pcChat, { tab: tab.id, session, agent: chatKind(tab) })
  : send(PAGE.compactWatch, { id: tab.id, session, agent: chatKind(tab) }));

/** What each paired computer's terminal was last told of its agent. @type {WeakMap<Tab, string>} */
const told = new WeakMap();

/**
 * A paired computer says which agent runs in its terminal shown here: null for none, or when it doesn't share it (or
 * is an older Termilly). An agent this version doesn't know has no Chat view.
 * @param {Tab} tab
 * @param {ChatAgent | null | undefined} chat
 */
export function takeChatAgent(tab, chat) {
  if (!tab.virtual) return;
  const known = chat && Object.hasOwn(AGENTS, chat.kind) ? chat : null;
  const says = JSON.stringify(known);
  if ((told.get(tab) ?? JSON.stringify(null)) === says) return;
  told.set(tab, says);
  tab.virtual.chat = known;
  emit(EVENTS.chatAgent, tab);
}
