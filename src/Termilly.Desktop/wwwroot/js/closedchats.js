// @ts-check
// The conversations of search's closed agents (js/palette.js): what each was about (its last prompt), the
// conversation in the preview, and whether it has the searched words. The host reads them from the agents' own files, as it
// does for Conversations (js/paletteconversations.js).

import { PAGE, HOST } from './protocol.js';
import { request, onHost } from './host.js';
import { state, isSshProfile } from './store.js';
import { agentKind } from './agentkinds.js';
import { isAgentProfile } from './newkinds.js';
import { SPEAKER } from './constants.js';
import { escapeHtml } from './ui.js';
import { savedAgentSession } from './agentsession.js';
import { markWords, turnsHtml, turnBefore } from './paletteconversations.js';

/** What's used of a closed terminal (palette.js HistoryEntry). @typedef {{ profile: string, agentSession?: string, agentKind?: string, agentFolder?: string | null }} HistoryEntry */
/**
 * A closed agent's conversation, as the host found it (ClosedConversation).
 * @typedef {{ info: import('./paletteconversations.js').ConversationInfo, lastPrompt: string, turns: number, found: boolean,
 *   snippets: import('./paletteconversations.js').ConversationSnippet[] }} ClosedConversation
 */
/**
 * What's known of a closed terminal's conversation: which agent's it is, the conversation once found, and else why not.
 * @typedef {{ kind: string, known: ClosedConversation | null, missing: Missing | null }} ClosedChat
 */

/** Why a conversation isn't shown: in its row, and in the preview. @typedef {{ row: string, note: string }} Missing */
/** @type {Missing} */
const ON_SERVER = Object.freeze({ row: 'conversation is on the server', note: 'This conversation is on the server.' });
/** @type {Missing} */
const NOT_FOUND = Object.freeze({ row: 'conversation not found on this computer', note: 'This conversation wasn’t found on this computer.' });

/** @type {Missing} */
const NOT_KEPT = Object.freeze({ row: 'conversation not kept', note: 'This conversation wasn’t kept.' });

/** The same in a sentence. @param {HistoryEntry} entry */
export const missingNote = entry => (onServer(entry) ? ON_SERVER : NOT_FOUND).note;

/** Why a closed terminal's conversation can't be read here. @param {HistoryEntry} entry */
export const missingHere = entry => (onServer(entry) ? ON_SERVER : NOT_FOUND).row;

/** The last search asked (its sessions and text), and how many were: only the newest one's answer is taken. */
let askedFor = '';
let asked = 0;
let answered = 0;
/** The text the answer is for, and whether one missing from it is really not there. */
let answeredText = '';
let ready = false;
/** @type {Map<string, ClosedConversation>} */
let chats = new Map();
let redraw = () => {};

/** @param {string} agent @param {string} session */
const keyOf = (agent, session) => `${agent} ${session}`;

/** Whether a closed terminal's shell was on a server: its agent's files are there. @param {HistoryEntry} entry */
export const onServer = entry => isSshProfile(state.profiles.find(p => p.id === entry.profile));

// The transcripts were read again: what's shown is asked again.
onHost(HOST.conversationsChanged, () => {
  if (!askedFor) return;
  askedFor = '';
  redraw();
});

/**
 * Asks the host for the closed terminals' conversations, when they or the text changed, and draws again once it answers.
 * @param {HistoryEntry[]} entries
 * @param {string} text
 * @param {() => void} drawAgain
 */
export function askClosedChats(entries, text, drawAgain) {
  redraw = drawAgain;
  const kept = entries.filter(entry => !onServer(entry)).flatMap(entry => savedAgentSession(entry) ?? []);
  const sessions = kept.map(saved => ({ agent: saved.kind, session: saved.session }));
  // OpenCode is asked for its conversations folder by folder.
  const folders = [...new Set(kept.flatMap(saved => saved.folder ?? []))];
  const key = JSON.stringify([text, sessions]);
  if (key === askedFor) return;
  askedFor = key;
  const number = ++asked;
  if (!sessions.length) {
    answered = number;
    return;
  }
  request(PAGE.conversationsClosed, { sessions, folders, text }).then(m => {
    if (number !== asked) return;
    answered = number;
    answeredText = text;
    ready = !!m.ready;
    chats = new Map((m.found ?? []).map((/** @type {ClosedConversation} */ c) => [keyOf(c.info.agent, c.info.session), c]));
    drawAgain();
  });
}

/** Whether a search of them is on its way. */
export const closedChatsSearching = () => answered !== asked;

/** Forgets the answer (the search window closed). */
export function forgetClosedChats() {
  askedFor = '';
  answered = ++asked;
  answeredText = '';
  ready = false;
  chats = new Map();
}

/**
 * What's known of a closed terminal's conversation, for a text; null when it kept none.
 * @param {HistoryEntry} entry
 * @param {string} text
 * @returns {ClosedChat | null}
 */
export function closedChatOf(entry, text) {
  const saved = savedAgentSession(entry);
  if (!saved) return null;
  const known = chats.get(keyOf(saved.kind, saved.session)) ?? null;
  return {
    kind: saved.kind,
    // An answer for the text before the last keys says what it's about, not whether it has these words.
    known: known && answeredText !== text ? { ...known, found: false, snippets: [] } : known,
    missing: known ? null : onServer(entry) ? ON_SERVER : ready ? NOT_FOUND : null,
  };
}

/** Whether a closed terminal's saved lines show anything. @param {string[]} lines */
export const hasOutput = lines => lines.some(line => line.trim());

/**
 * What a closed agent says when it kept neither a conversation nor any output; null for one that did, or for a shell.
 * @param {{ entry: HistoryEntry, profile: SessionProfile | undefined, lines: string[] }} closed
 */
export const missingChat = ({ entry, profile, lines }) => (!savedAgentSession(entry) && (entry.agentKind || (profile && isAgentProfile(profile)))
  && !hasOutput(lines) ? NOT_KEPT : null);

/** @param {string} text */
const wordsOf = text => text.split(/\s+/).filter(Boolean);

/**
 * A row's line: the turn with the words, or the agent, its last prompt (the conversation's title when the words are in
 * that) and how many prompts there were.
 * @param {ClosedChat} chat
 * @param {string} text
 */
export function closedChatLineHtml({ kind, known, missing }, text) {
  const words = wordsOf(text);
  const snippet = known?.snippets[0];
  if (snippet) return `${snippet.who === SPEAKER.you ? 'You: ' : ''}${markWords(snippet.text, words)}`;
  const about = known ? markWords((known.found && known.info.title) || known.lastPrompt, known.found ? words : []) : missing?.row ?? '';
  return [escapeHtml(agentKind(kind).name), about, known ? promptsText(known) : ''].filter(Boolean).join(' · ');
}

/** @param {ClosedConversation} known */
export const promptsText = known => `${known.info.prompts} prompt${known.info.prompts === 1 ? '' : 's'}`;

/**
 * The preview's conversation: from just before the first turn with the words, or from its beginning.
 * @param {ClosedChat} chat
 * @param {string} text
 * @param {() => void} drawAgain
 */
export function closedChatHtml({ known, missing }, text, drawAgain) {
  if (!known) return `<div class="pv-note">${missing?.note ?? 'Loading…'}</div>`;
  const hit = known.snippets[0];
  return turnsHtml(known.info, hit ? turnBefore(hit.turn) : 0, wordsOf(text), drawAgain);
}
