// @ts-check
// Search's Conversations (palette.js): past conversations with the agents, read by the host from where each agent
// keeps them (ConversationIndex.cs): Claude Code's projects folder, Codex's sessions, Copilot's session state and
// OpenCode's database. Each is found by its words, narrowed with agent:, in:, branch:, since:, me: and said:, shown
// turn by turn, and resumed in a new terminal. Sessions Termilly started (team members, workers, reviews) are left out
// unless the user asks for them.

import { KIND } from './searchkinds.js';
import { PAGE, HOST } from './protocol.js';
import { request, onHost, platform, PLATFORM, mac } from './host.js';
import { state, wsById, resumeAgentCommand, isSshProfile, defaultProfile } from './store.js';
import { agentKind, SESSION_ID } from './agentkinds.js';
import { AGENT_KIND, SPEAKER } from './constants.js';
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

/** The narrowing words: a word with nothing after its colon still counts (me: alone means "in my prompts"). */
const WORD = Object.freeze({ agent: 'agent', in: 'in', branch: 'branch', since: 'since', me: 'me', said: 'said' });
const NARROWING = new RegExp(`^(${Object.values(WORD).join('|')}):(.*)$`);
/** since:7d, since:2w, or a number of days. */
const SINCE = /^(\d+)([dw]?)$/;
const DAYS_IN = Object.freeze({ d: 1, w: 7, '': 1 });
/** How many the All view lists, and the Conversations view. */
export const CONVERSATIONS_IN_ALL = 5;
export const CONVERSATIONS_LISTED = 100;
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
/** Each search asked is numbered: only the newest one's answer is taken, and the rows are its. */
let asked = 0;
let answered = -1;
let ready = true;
/** @type {() => void} */
let redraw = () => {};
/**
 * The turns read for the preview, by conversation and the turn they start at (turns is null while they come).
 * @type {Map<string, { turns: ConversationTurn[] | null }>}
 */
const turns = new Map();
/** Where the user scrolled each preview's turns to, by what turnsHtml showed, while the search window is open. @type {Map<string, number>} */
const scrolledTo = new Map();
/** The turns the preview was last drawn with, for keepTurnsScrolled; null when it showed none. @type {string | null} */
let turnsDrawn = null;

const keyOf = (/** @type {ConversationInfo} */ info) => `${info.agent} ${info.session}`;

/** Whether two conversation rows are the same conversation. @param {ConversationResult} a @param {ConversationResult} b */
export const sameConversation = (a, b) => keyOf(a.info) === keyOf(b.info);

// The transcripts changed (or were read for the first time): what's shown is asked again. While the first read goes
// on, the turns already read for a preview stay: only more conversations came.
onHost(HOST.conversationsChanged, m => {
  askedFor = '';
  if (!m.stillReading) turns.clear();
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

/** Whether the list shown is for the search as typed: until the host answers, its rows can't be opened. */
export const conversationsCurrent = () => answered === asked;

/** What runs once the search on its way is answered (Enter pressed before it was). @type {(() => void) | null} */
let afterAnswer = null;

/** Runs <fn> once the rows are the answer to the search as typed: now, or when it comes. @param {() => void} fn */
export function whenAnswered(fn) {
  if (answered === asked) fn();
  else afterAnswer = fn;
}

/** Whether a search is on its way: the list isn't empty yet, only waiting. */
export const conversationsSearching = () => answered !== asked;

/** Whether more may still come: a search is on its way, or the host is still reading the transcripts. */
export const conversationsBusy = () => conversationsSearching() || conversationsLoading();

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
  const query = conversationQuery(text, Math.min(limit, CONVERSATIONS_LISTED));
  const key = JSON.stringify(query);
  if (key !== askedFor) {
    askedFor = key;
    const number = ++asked;
    request(PAGE.conversationsSearch, { query }).then(m => {
      if (number !== asked) return;
      found = (m.results?.hits ?? []).map((/** @type {any} */ h) => ({ kind: KIND.conversations, info: h.info, snippets: h.snippets ?? [], matches: h.matches ?? 0 }));
      foundTotal = m.results?.total ?? found.length;
      ready = !!m.ready;
      answered = number;
      drawAgain();
      const waiting = afterAnswer;
      afterAnswer = null;
      waiting?.();
    });
  }
  // Until the answer comes the last rows stay, so the list doesn't flash empty; they can't be opened meanwhile
  // (conversationsCurrent), or Enter would resume one that no longer matches.
  return found;
}

/** Forgets the last answer, so the next search asks again (the search window closed). */
export function forgetConversations() {
  askedFor = '';
  asked++;
  afterAnswer = null;
  found = [];
  turns.clear();
  scrolledTo.clear();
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
    ${turnsHtml(info, turnBefore(r.snippets[0]?.turn ?? 0), words, redraw)}
    <div class="pv-actions">
      <button class="btn primary" data-act="go">Resume in a new terminal <kbd>Enter</kbd></button>
      <button class="btn" data-act="copy">Copy resume command</button>
    </div>`;
}

/** Where the preview starts, to show a turn with what came just before it. @param {number} turn */
export const turnBefore = turn => Math.max(0, turn - TURNS_BEFORE);

/**
 * A conversation's turns from one on, once read (the preview is drawn again when they come).
 * @param {ConversationInfo} info
 * @param {number} from
 * @param {string[]} words marked in them
 * @param {() => void} drawAgain
 */
export function turnsHtml(info, from, words, drawAgain) {
  redraw = drawAgain;
  const key = `${keyOf(info)} ${from}`;
  if (!turns.has(key)) {
    const reading = { turns: null };
    turns.set(key, reading);
    request(PAGE.conversationsRead, { agent: info.agent, session: info.session, from, count: TURNS_SHOWN }).then(m => {
      if (turns.get(key) !== reading) return; // the conversation changed since, and was asked for again
      turns.set(key, { turns: m.turns ?? [] });
      redraw();
    });
  }
  const read = turns.get(key)?.turns;
  turnsDrawn = read?.length ? key : null;
  if (!read) return '<div class="pv-note">Loading…</div>';
  if (!read.length) return '<div class="pv-note">This conversation is no longer there.</div>';
  return `<div class="pv-chat">${read.map(t => {
    const said = t.text.length > TURN_CHARACTERS ? t.text.slice(0, TURN_CHARACTERS) + '…' : t.text;
    const who = t.who === SPEAKER.you ? 'You' : agentKind(info.agent).short;
    return `<div class="pv-turn ${t.who}"><div class="pv-who">${who}</div><div class="pv-said">${markWords(said, words)}</div></div>`;
  }).join('')}</div>`;
}

/**
 * Puts the preview's turns, just drawn, where the user last scrolled them, or at their top; and remembers where they go.
 * @param {HTMLElement} preview
 */
export function keepTurnsScrolled(preview) {
  const key = turnsDrawn;
  turnsDrawn = null;
  const chat = key ? preview.querySelector('.pv-chat') : null;
  if (!key || !chat) return;
  chat.scrollTop = scrolledTo.get(key) ?? 0;
  chat.addEventListener('scroll', () => scrolledTo.set(key, chat.scrollTop));
}

/** Whether it can be resumed: its session is one the agent's resume takes, and nothing more. @param {ConversationResult} r */
const resumable = r => SESSION_ID.test(r.info.session) && AGENT_KIND.all.includes(r.info.agent);

/** What resumes it, typed at a shell. @param {ConversationResult} r */
export const resumeCommand = r => (resumable(r) ? resumeAgentCommand(r.info.session, r.info.agent) ?? '' : '');

/** A shell on this computer: the default one, unless that connects to a server; null when there's none. */
const localProfile = () => {
  const preferred = defaultProfile();
  if (!isSshProfile(state.profiles.find(p => p.id === preferred))) return preferred;
  return state.profiles.find(p => !isSshProfile(p) && !p.startCommand)?.id ?? null;
};

/** Whether two folders are the same; Windows and the Mac ignore case, Linux doesn't. @param {string | null | undefined} a @param {string | null | undefined} b */
const sameFolder = (a, b) => {
  if (!a || !b) return false;
  const trim = (/** @type {string} */ f) => f.replace(/[\\/]+$/, '');
  return platform === PLATFORM.windows || mac ? trim(a).toLowerCase() === trim(b).toLowerCase() : trim(a) === trim(b);
};

/**
 * Resumes the conversation in a new terminal, in its folder, in the workspace for that folder when there is one.
 * @param {ConversationResult} r
 */
export function resumeConversation(r) {
  const profile = localProfile();
  if (!resumable(r) || !profile) return null;
  const folder = r.info.folder;
  const ws = state.workspaces.find(w => sameFolder(w.cwd, folder)) ?? wsById(state.activeId);
  return newTab({
    profile,
    wsId: ws?.id ?? state.activeId,
    setUp: t => resumeWhenReopened(t, { session: r.info.session, kind: r.info.agent, folder }),
  });
}
