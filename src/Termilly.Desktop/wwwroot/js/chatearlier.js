// @ts-check
// The part of a chat another agent had before its work was handed over (js/handover.js): each agent keeps its own session,
// so the chat shows the ones before over the one that runs now. They're kept as they were drawn, and after a restart read
// from their files again (Features/CompactSessions.cs).

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { emit, persist, EVENTS } from './store.js';
import { ownLines } from './nextpromptrules.js';

/** @typedef {import('./compactlines.js').CompactLine} CompactLine */
/** @typedef {import('./chatsummary.js').Talk & { turns: number, since?: number }} HandedTalk turns: how far it went; since: when the chat's own part of it starts */

/** How an earlier line's key starts: two sessions may use the same ones. */
const EARLIER = 'earlier:';
/** The most conversations a chat keeps over its own. */
const MOST_TALKS = 10;

/** The lines of each earlier session, by terminal; an empty list while they're read. @type {WeakMap<Tab, Map<string, CompactLine[]>>} */
const known = new WeakMap();

/** @param {Tab} tab */
function linesOf(tab) {
  const lines = known.get(tab) ?? new Map();
  known.set(tab, lines);
  return lines;
}

/**
 * Where an earlier agent's line comes from: its agent, session and key there; null for a line of the chat's own.
 * @param {Tab} tab
 * @param {string} key
 */
export function earlierSource(tab, key) {
  const talk = tab.handed?.talks.find(one => key.startsWith(`${EARLIER}${one.session}:`));
  return talk ? { agent: talk.agent, session: talk.session, key: key.slice(`${EARLIER}${talk.session}:`.length) } : null;
}

/** Whether a line is an earlier agent's. @param {CompactLine} line */
export const isEarlier = line => line.key.startsWith(EARLIER);

/** @param {HandedTalk} talk @param {CompactLine[]} lines */
const asEarlier = (talk, lines) => (talk.since ? ownLines(lines, talk.since) : lines)
  // Nothing of it runs or asks any more.
  .map(line => ({ ...line, key: `${EARLIER}${talk.session}:${line.key}`, done: true }));

/**
 * The lines before a session's own: none for one the work wasn't handed to (after a /clear).
 * @param {Tab} tab
 * @param {string | null} session
 * @returns {CompactLine[]}
 */
export function earlierLines(tab, session) {
  const { handed } = tab;
  if (!handed || (handed.session && handed.session !== session)) return [];
  const talks = handed.talks.filter(talk => talk.session !== session);
  const lines = linesOf(tab);
  for (const talk of talks) if (!lines.has(talk.session)) void read(tab, talk);
  return talks.flatMap(talk => lines.get(talk.session) ?? []);
}

/** @param {Tab} tab @param {HandedTalk} talk */
async function read(tab, talk) {
  const lines = linesOf(tab);
  lines.set(talk.session, []);
  const reply = await request(PAGE.compactSession, { agent: talk.agent, session: talk.session });
  lines.set(talk.session, asEarlier(talk, reply.lines));
  emit(EVENTS.chatEarlier, tab);
}

/**
 * The conversations that go on over the next agent's: none once the chat they stood over was cleared.
 * @param {Tab} tab
 * @param {string | null | undefined} session the one that makes place
 */
const carried = ({ handed }, session) => (handed && (!handed.session || handed.session === session) ? handed.talks : []);

/** An agent without a conversation makes place: only what stood over it goes on. @param {Tab} tab */
export function passEarlierOn(tab) {
  if (tab.handed) tab.handed = { talks: carried(tab, tab.agent?.session), session: null };
}

/**
 * Keeps a conversation over the one that comes: its agent makes place for another.
 * @param {Tab} tab
 * @param {HandedTalk} talk
 * @param {CompactLine[] | null} lines as the chat shows them; null when it doesn't
 */
export function keepEarlier(tab, talk, lines) {
  if (lines) linesOf(tab).set(talk.session, asEarlier(talk, lines.filter(line => !isEarlier(line))));
  tab.handed = { talks: [...carried(tab, talk.session), talk].slice(-MOST_TALKS), session: null };
  persist();
}

/**
 * The work was handed over: the new agent's session is the one they stand over.
 * @param {Tab} tab
 */
export function noteHandedSession(tab) {
  const session = tab.agent?.session;
  if (!tab.handed || tab.handed.session || !session || tab.handed.talks.some(talk => talk.session === session)) return;
  tab.handed.session = session;
  persist();
}
