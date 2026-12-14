// @ts-check
// Search's Conversations (palette.js): past conversations with the agents, read by the host from where each agent
// keeps them (ConversationIndex.cs): Claude Code's projects folder, Codex's sessions, Copilot's session state and
// OpenCode's database. Each is found by its words, narrowed with agent:, in:, branch:, since:, me: and said:, shown
// turn by turn, and resumed in a new terminal. Sessions Termilly started (team members, workers, reviews) are left out
// unless the user asks for them.

import { PAGE, HOST } from './protocol.js';
import { request, onHost } from './host.js';
import { state, wsById, resumeAgentCommand } from './store.js';
import { agentKind } from './agentkinds.js';
import { AGENT_KIND } from './constants.js';
import { badgeHtml, escapeHtml, formatWhen } from './ui.js';
import { focusedTab, newTab } from './panes.js';
import { resumeWhenReopened } from './snapshot.js';

/**
 * A conversation as search lists it (ConversationInfo).
 * @typedef {{ agent: string, session: string, title: string | null, folder: string | null, branch: string | null,
 *   model: string | null, startedAt: number | null, lastAt: number | null, background: boolean, prompts: number }} ConversationInfo
 */
/** @typedef {{ who: string, text: string, turn: number }} ConversationSnippet */
/** @typedef {{ who: string, text: string, at: number | null }} ConversationTurn */
/**
 * A conversation search found: what it is, the turns with the words, and how many turns had them.
 * @typedef {{ kind: 'conversations', info: ConversationInfo, snippets: ConversationSnippet[], matches: number }} ConversationResult
 */
/**
 * What the host is asked (ConversationQuery).
 * @typedef {{ text: string, agent: string | null, in: string | null, branch: string | null, sinceDays: number | null,
 *   who: string | null, background: boolean, here: string | null, limit: number }} ConversationQuery
 */

/** Who said a turn (Speaker.cs). */
const SPEAKER = Object.freeze({ you: 'you', agent: 'agent' });
/** The narrowing words: a word with nothing after its colon still counts (me: alone means "in my prompts"). */
const WORD = Object.freeze({ agent: 'agent', in: 'in', branch: 'branch', since: 'since', me: 'me', said: 'said' });
const NARROWING = new RegExp(`^(${Object.values(WORD).join('|')}):(.*)$`);
/** since:7d, since:2w, or a number of days. */
const SINCE = /^(\d+)([dw]?)$/;
const DAYS_IN = Object.freeze({ d: 1, w: 7, '': 1 });
/** How many the All view lists, and the Conversations view. */
export const CONVERSATIONS_IN_ALL = 5;
const MOST_LISTED = 100;
/** Turns the preview shows before the first one with the words, and in all. */
const TURNS_BEFORE = 2;
const TURNS_SHOWN = 12;
/** A turn longer than this is cut in the preview. */
const TURN_CHARACTERS = 1200;

/** Whether Termilly's own sessions are listed too (the Conversations view's switch). */
let withOwn = false;
/** The last query asked, its answer, and whether the host had read the transcripts by then. */
let askedFor = '';
/** @type {ConversationResult[]} */
let found = [];
let foundTotal = 0;
let ready = true;
/** @type {() => void} */
let redraw = () => {};
/** Each conversation's turns, once read for the preview. @type {Map<string, ConversationTurn[] | null>} */
const turns = new Map();

const keyOf = (/** @type {ConversationInfo} */ info) => `${info.agent} ${info.session}`;

// The transcripts changed (or were read for the first time): what's shown is asked again.
onHost(HOST.conversationsChanged, () => {
  askedFor = '';
  turns.clear();
  redraw();
});

/** @param {boolean} on */
export function showOwnConversations(on) {
  withOwn = on;
  askedFor = '';
}

export const showsOwnConversations = () => withOwn;

/** Whether the host is still reading the transcripts for the first time. */
export const conversationsLoading = () => !ready;

/** How many matched in all, beyond those listed. */
export const conversationsTotal = () => foundTotal;

/**
 * What a search's text asks: its words, and what narrows it (agent:codex in:termilly since:7d me:login).
 * @param {string} text
 * @param {number} limit
 * @returns {ConversationQuery}
 */
export function conversationQuery(text, limit) {
  /** @type {ConversationQuery} */
  const q = { text: '', agent: null, in: null, branch: null, sinceDays: null, who: null, background: withOwn, here: hereFolder(), limit };
  const words = [];
  for (const token of text.trim().split(/\s+/).filter(Boolean)) {
    const m = NARROWING.exec(token.toLowerCase());
    if (!m) { words.push(token); continue; }
    const [, word, value] = m;
    if (word === WORD.me || word === WORD.said) {
      q.who = word === WORD.me ? SPEAKER.you : SPEAKER.agent;
      if (value) words.push(token.slice(word.length + 1));
    } else if (word === WORD.since) {
      const s = SINCE.exec(value);
      q.sinceDays = s ? Number(s[1]) * DAYS_IN[/** @type {'d' | 'w' | ''} */ (s[2])] : null;
    } else if (word === WORD.agent) {
      q.agent = AGENT_KIND.all.find(kind => kind.startsWith(value) || agentKind(kind).short.toLowerCase().startsWith(value)) ?? value;
    } else {
      q[/** @type {'in' | 'branch'} */ (word)] = value || null;
    }
  }
  q.text = words.join(' ');
  return q;
}

/** The folder the user is in: their conversations there come first. */
function hereFolder() {
  const tab = focusedTab();
  return tab?.lastCwd ?? wsById(state.activeId)?.cwd ?? null;
}

/**
 * The conversations matching a search, as last answered; asks the host when the search changed, and draws again
 * once it answers.
 * @param {string} text
 * @param {number} limit
 * @param {() => void} drawAgain
 * @returns {ConversationResult[]}
 */
export function conversationsFound(text, limit, drawAgain) {
  redraw = drawAgain;
  const query = conversationQuery(text, Math.min(limit, MOST_LISTED));
  const key = JSON.stringify(query);
  if (key !== askedFor) {
    askedFor = key;
    request(PAGE.conversationsSearch, { query }).then(m => {
      if (askedFor !== key) return;
      found = (m.results?.hits ?? []).map((/** @type {any} */ h) => ({ kind: 'conversations', info: h.info, snippets: h.snippets ?? [], matches: h.matches ?? 0 }));
      foundTotal = m.results?.total ?? found.length;
      ready = !!m.ready;
      drawAgain();
    });
  }
  return found;
}

/** Forgets the last answer, so the next search asks again (the search window closed). */
export function forgetConversations() {
  askedFor = '';
  found = [];
}

/** The searched words, lower-case, without the narrowing ones. @param {string} text */
export const searchedWords = text => conversationQuery(text, 1).text.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * Escapes text and marks each of the words in it.
 * @param {string} text
 * @param {string[]} words lower-case
 */
export function markWords(text, words) {
  if (!words.length) return escapeHtml(text);
  const pattern = new RegExp(words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
  let out = '';
  let i = 0;
  for (const m of text.matchAll(pattern)) {
    out += escapeHtml(text.slice(i, m.index)) + `<mark>${escapeHtml(m[0])}</mark>`;
    i = /** @type {number} */ (m.index) + m[0].length;
  }
  return out + escapeHtml(text.slice(i));
}

/** The agent's badge. @param {string} kind */
const agentBadge = kind => badgeHtml({ icon: agentKind(kind).icon }, undefined, agentKind(kind).name);

/** A folder's last part, where it's shown short. @param {string | null} folder */
const folderName = folder => folder?.split(/[\\/]/).filter(Boolean).pop() ?? '';

/**
 * A conversation's row: its title, where and when, and a turn with the words.
 * @param {ConversationResult} r
 * @param {string} text
 */
export function conversationRowHtml(r, text) {
  const words = searchedWords(text);
  const first = r.snippets[0];
  const line = first ? `<div class="res-line2">${first.who === SPEAKER.you ? 'You: ' : ''}${markWords(first.text, words)}</div>` : '';
  const where = r.info.background ? `Termilly · ${folderName(r.info.folder)}` : folderName(r.info.folder);
  return `${agentBadge(r.info.agent)}
    <div class="res-main"><div class="res-line1"><span class="res-title">${markWords(r.info.title ?? r.info.session, words)}</span></div>${line}</div>
    <div class="res-right">${r.info.lastAt ? escapeHtml(formatWhen(r.info.lastAt)) : ''}<span class="res-folder">${escapeHtml(where)}</span></div>`;
}

/**
 * The preview: the conversation turn by turn, from just before the first turn with the words.
 * @param {ConversationResult} r
 * @param {string} text
 */
export function conversationPreviewHtml(r, text) {
  const words = searchedWords(text);
  const info = r.info;
  const meta = [
    `<b>${escapeHtml(agentKind(info.agent).name)}</b>`,
    info.folder ? escapeHtml(info.folder) : '',
    info.branch ? escapeHtml(info.branch) : '',
    info.model ? escapeHtml(info.model) : '',
    info.lastAt ? escapeHtml(formatWhen(info.lastAt)) : '',
    `${info.prompts} prompt${info.prompts === 1 ? '' : 's'}`,
  ].filter(Boolean).join('<span class="dot-sep">·</span>');
  return `
    <div class="pv-head"><div class="pv-title">${agentBadge(info.agent)}${markWords(info.title ?? info.session, words)}</div>
      <div class="pv-meta">${meta}</div></div>
    ${turnsHtml(r, words)}
    <div class="pv-actions">
      <button class="btn primary" data-act="go">Resume in a new terminal <kbd>Enter</kbd></button>
      <button class="btn" data-act="copy">Copy resume command</button>
    </div>`;
}

/**
 * The turns, once read (the preview is drawn again when they come).
 * @param {ConversationResult} r
 * @param {string[]} words
 */
function turnsHtml(r, words) {
  const key = keyOf(r.info);
  if (!turns.has(key)) {
    turns.set(key, null);
    request(PAGE.conversationsRead, { agent: r.info.agent, session: r.info.session }).then(m => {
      turns.set(key, m.conversation?.turns ?? []);
      redraw();
    });
  }
  const all = turns.get(key);
  if (!all) return '<div class="pv-note">Loading…</div>';
  if (!all.length) return '<div class="pv-note">This conversation is no longer there.</div>';
  const from = Math.max(0, (r.snippets[0]?.turn ?? 0) - TURNS_BEFORE);
  return `<div class="pv-chat">${all.slice(from, from + TURNS_SHOWN).map(t => {
    const said = t.text.length > TURN_CHARACTERS ? t.text.slice(0, TURN_CHARACTERS) + '…' : t.text;
    const who = t.who === SPEAKER.you ? 'You' : agentKind(r.info.agent).short;
    return `<div class="pv-turn ${t.who}"><div class="pv-who">${who}</div><div class="pv-said">${markWords(said, words)}</div></div>`;
  }).join('')}</div>`;
}

/** What resumes it, typed at a shell. @param {ConversationResult} r */
export const resumeCommand = r => resumeAgentCommand(r.info.session, r.info.agent) ?? '';

/**
 * Resumes the conversation in a new terminal, in its folder, in the workspace for that folder when there is one.
 * @param {ConversationResult} r
 */
export function resumeConversation(r) {
  const folder = r.info.folder;
  const same = (/** @type {string | null | undefined} */ a) => !!a && !!folder && a.replace(/[\\/]+$/, '').toLowerCase() === folder.replace(/[\\/]+$/, '').toLowerCase();
  const ws = state.workspaces.find(w => same(w.cwd)) ?? wsById(state.activeId);
  return newTab({
    wsId: ws?.id ?? state.activeId,
    setUp: t => resumeWhenReopened(t, { session: r.info.session, kind: r.info.agent, folder }),
  });
}
