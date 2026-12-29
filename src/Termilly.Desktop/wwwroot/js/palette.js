// @ts-check
// Master search (Ctrl+Shift+F): open tabs, closed sessions, workspaces and commands in one list,
// matching names, tags, workspace, shell and terminal output.

import { PAGE, HOST } from './protocol.js';
import { send, onHost, request } from './host.js';
import {
  state, on, emit, wsById, tabsOf, tabTitle, profileOf, ensureTag, isSshProfile, EVENTS, DEFAULT_TAB_TITLE,
} from './store.js';
import { closeAll, anyOpen, showMenu } from './popups.js';
import { badgeHtml, tabBadgeHtml, tagChipHtml, escapeHtml, highlight, snippet, formatWhen, ICONS, BADGE_SIZE } from './ui.js';
import { sharedLines } from './scrollback.js';
import { bufferLines, lastLines } from './terminals.js';
import { focusTab, focusedTab, switchWorkspace, newTab, restoreFocus } from './panes.js';
import { formatDuration } from './commands.js';
import { ensureActiveWorkspace, createWorkspace, freeName } from './workspaces.js';
import { fuzzyMatch, highlightPositions } from './fuzzy.js';
import { pickFolder } from './dialogs.js';
import { probeFolder, offerLayout, applyLayout } from './layouts.js';
import { notesFor } from './notes.js';
import { byId, targetOf, TITLEBAR_ID } from './dom.js';
import { searchLayer, searchShade, searchField, searchingLine, searchBox, openSearchField, restSearchField, searchesInBar } from './searchfield.js';
import { formIcon } from './titlebaricon.js';
import { toggleWrap } from './preview.js';
import { fileMatches, fileRowHtml, filePreviewHtml, openFile, copyFilePath, fileMenu, stillLooking } from './palettefiles.js';
import { systemClipboard } from './sysclipboard.js';
import { revealPrintedInView, showTerminalScreen } from './compact.js';
import { printedText, isCopy } from './printedline.js';
import { toastHere, TOAST } from './toasts.js';
import { typingPause } from './typingpause.js';
import { savedAgentSession } from './agentsession.js';
import { resumeWhenReopened } from './snapshot.js';
import { isAgentEntry } from './closedagents.js';
import { keptTerminals } from './closedorigin.js';
import { KIND } from './searchkinds.js';
import { groupsOf } from './searchgrouprules.js';
import { groupsShown, rowsShown, headHtml, moreHtml, byButtonHtml, showByMenu, drawSide, SEARCH_SIDE, onGroupClick, onSidePick, onJoinedChange, resetGroups, joinedToTiles, groupedBy, BY_BUTTON } from './searchgroups.js';
import { SETTING_VALUES } from './constants.js';
import { BAR_BUTTON } from './windowgrip.js';
import {
  conversationsFound, conversationRowHtml, conversationPreviewHtml, resumeConversation, resumeCommand, forgetConversations, keepTurnsScrolled,
  showOwnConversations, showsOwnConversations, conversationsLoading, conversationsTotal, conversationsCurrent, conversationsSearching, conversationsBusy, sameConversation, whenAnswered,
  CONVERSATIONS_IN_ALL, CONVERSATIONS_LISTED,
} from './paletteconversations.js';
import { askClosedChats, closedChatOf, closedChatLineHtml, closedChatHtml, promptsText, closedChatsSearching, forgetClosedChats, missingChat, hasOutput } from './closedchats.js';

/** @typedef {import('./searchresults.js').HistoryEntry} HistoryEntry */
/** @typedef {import('./searchresults.js').RanEntry} RanEntry */
/** @typedef {import('./searchresults.js').PaletteCommand} PaletteCommand */
/** @typedef {import('./searchresults.js').Query} Query */
/** @typedef {import('./searchresults.js').Lines} Lines */
/** @typedef {import('./searchresults.js').OutputHit} OutputHit */
/** @typedef {import('./searchresults.js').NoHit} NoHit */
/** @typedef {import('./searchresults.js').TextMatch} TextMatch */
/** @typedef {import('./searchresults.js').OpenResult} OpenResult */
/** @typedef {import('./searchresults.js').ClosedResult} ClosedResult */
/** @typedef {import('./searchresults.js').WorkspaceResult} WorkspaceResult */
/** @typedef {import('./searchresults.js').CommandResult} CommandResult */
/** @typedef {import('./searchresults.js').RanResult} RanResult */
/** @typedef {import('./searchresults.js').Place} Place */
/** @typedef {import('./searchresults.js').GoResult} GoResult */
/** @typedef {import('./searchresults.js').PaletteResult} PaletteResult */

const layer = searchLayer;
/** The title bar's search box, or the search window's own field (js/searchfield.js). */
const input = searchField;
/** The search window's class while its results wait for a search of the text as typed. */
const STALE = 'pal-stale';
// While a search waits, the results shown are for the text before the last keys: they take no hover, click or button.
/** Whether typing waits for a pause, and whether past conversations are still coming: either shows the searching line. */
let typingWaits = false;
let conversationsComing = false;
const showSearchingLine = () => { searchingLine.hidden = !typingWaits && !conversationsComing; };
const pause = typingPause({ run: () => run(), show: on => { typingWaits = on; showSearchingLine(); layer.classList.toggle(STALE, on); } });
const filtersEl = byId('pal-filters');
const resultsEl = byId('pal-results');
const previewEl = byId('pal-preview');

/** The palette's views (its filter chips): everything, or one kind of result; or the closed terminals that ran an agent. */
export const PALETTE_VIEW = Object.freeze({ all: 'all', closedAgents: 'closedAgents', ...KIND });
/** The kinds of place "Go to" offers, and its row that makes a new workspace. */
const PLACE = Object.freeze({ workspace: 'workspace', folder: 'folder', ssh: 'ssh', closed: 'closed', new: 'new' });
/** What a terminal's search matched on, and how that ranks (lower is better; with no text, all rank the same). */
const MATCHED_ON = Object.freeze({ name: 'name', tag: 'tag', note: 'note', workspace: 'workspace', output: 'output', conversation: 'conversation' });
const RANK = Object.freeze({ name: 0, tag: 1, note: 1.5, workspace: 2, output: 2.5, conversation: 2.5, noText: 3 });
/** Added to the rank of a terminal in a workspace other than the active one. */
const OTHER_WORKSPACE_RANK = 0.1;
/** The preview's buttons, by their data-act. */
const ACT = Object.freeze({ go: 'go', copy: 'copy', forget: 'forget', wrap: 'wrap', openFile: 'openfile' });
/** The command history's narrowing words: how a command ended, and the folder it ran in ("in:<folder text>"). */
const FAILED_WORDS = ['failed', 'fail'];
const OK_WORDS = ['ok', 'succeeded'];
const IN_FOLDER = 'in:';
/** A result's row. */
const RESULT_ROW = '.res';
/** An open terminal's state, in its row and preview. */
const RUNNING_LABEL = 'running';
/** How many output lines the preview shows, and how many of them come before the matching one. */
const PREVIEW_LINES = 22;
const PREVIEW_BEFORE = 9;
/** How many rows above a match the terminal scrolls to, so the match shows with some context. */
const SCROLL_CONTEXT_ROWS = 3;

const FILTERS = [
  [PALETTE_VIEW.all, 'All'], [PALETTE_VIEW.open, 'Open'], [PALETTE_VIEW.closed, 'Recently closed'],
  [PALETTE_VIEW.conversations, 'Conversations'], [PALETTE_VIEW.workspaces, 'Workspaces'], [PALETTE_VIEW.files, 'Files'],
];
/** The views whose results have a workspace, an agent and a day to be listed under. */
const GROUPED = new Set(/** @type {string[]} */ ([PALETTE_VIEW.all, PALETTE_VIEW.open, PALETTE_VIEW.closed, PALETTE_VIEW.closedAgents, PALETTE_VIEW.conversations, PALETTE_VIEW.files]));
const BY = SETTING_VALUES.searchGroups;
/** What the view's results are listed under. */
const listedBy = () => (GROUPED.has(filter) ? groupedBy() : BY.status);
/** The views opened by their own keys, named where the chips are (they have no chip). */
const OWN_VIEWS = { [PALETTE_VIEW.ran]: 'Command history', [PALETTE_VIEW.go]: 'Go to', [PALETTE_VIEW.closedAgents]: 'Recently closed Agents' };
/** @type {Record<string, number>} */
const LIMITS = { open: 40, closed: 40, conversations: CONVERSATIONS_LISTED, workspaces: 12, commands: 12, go: 60, ran: 200, files: 300 };
/** How many of a terminal's matching lines are listed under it (the newest); the preview steps through the rest. */
const MOST_HITS = 50;
/** How many files the All view lists (the Files chip lists them all). */
const FILES_IN_ALL = 8;

/** @type {string} */
let filter = PALETTE_VIEW.all;
/** @type {PaletteResult[]} */
let results = [];
let selected = 0;
/** The view and text the results were last drawn for. */
let searchedBefore = '';
/** @type {HistoryEntry[]} */
let history = [];
let historyStale = true;
/** @type {Map<string, Lines>} */
let lineCache = new Map();
let loadingOutput = false;
let askedCommands = false;
/** @type {Map<HistoryEntry, string[]>} */
const closedOutput = new Map();
/** @param {HistoryEntry} entry */
const kept = entry => closedOutput.get(entry) ?? entry.lines ?? [];

/** @param {HistoryEntry} entry */
async function readClosed(entry) {
  if (!entry.outputCount || closedOutput.has(entry)) return kept(entry);
  return (await request(PAGE.historyOutput, { id: entry.id }))?.lines ?? null;
}

/** Output is only needed when looking through text or printed paths. The selected
 * terminal's preview can show its tail while the rest of the search runs.
 * @param {Map<string, Lines>} cache
 * @param {Tab[]} tabs
 * @param {HistoryEntry[]} entries
 */
async function loadOutput(cache, tabs, entries) {
  loadingOutput = true;
  const cancelled = () => cache !== lineCache || !!layer.hidden;
  await new Promise(resolve => setTimeout(resolve, 0));
  for (const tab of tabs) {
    if (cancelled()) return;
    if (!cache.has(tab.id)) {
      const lines = await sharedLines(tab.view?.term, state.settings.terminal.scrollback, cancelled);
      if (cancelled()) return;
      cache.set(tab.id, lines);
    }
  }
  if (cancelled()) return;
  if (entries.length && tabs.length) pause.refresh();
  for (const entry of entries) {
    if (cancelled()) return;
    const lines = await readClosed(entry);
    if (cancelled()) return;
    closedOutput.set(entry, lines ?? []);
  }
  loadingOutput = false;
  pause.refresh();
}
/** @type {() => PaletteCommand[]} */
let commands = () => [];

/**
 * Supplies the app commands the palette can run: [{ label, hint, keywords, run }].
 * @param {() => PaletteCommand[]} fn
 */
export function setCommands(fn) {
  commands = fn;
}

/**
 * Commands run in terminals (CommandHistory.cs), newest first; asked for when the "Command history" view opens.
 * @type {RanEntry[]}
 */
let ranHistory = [];
onHost(HOST.historyCommands, m => {
  ranHistory = Array.isArray(m.entries) ? m.entries : [];
  if (!layer.hidden && filter === PALETTE_VIEW.ran) pause.refresh();
});

on(EVENTS.history, () => { historyStale = true; });
onHost(HOST.history, m => {
  closedOutput.clear();
  if (loadingOutput) {
    lineCache = new Map(lineCache);
    loadingOutput = false;
  }
  history = Array.isArray(m.entries) ? m.entries : [];
  historyStale = false;
  if (!layer.hidden) pause.refresh();
});

export const isPaletteOpen = () => !layer.hidden;

/** Opens the palette on the "Go to" picker (Ctrl+Shift+O). */
export const openGoTo = () => openPalette({ filter: PALETTE_VIEW.go });
/** Opens the palette on the command history (Ctrl+Shift+H). */
export const openCommandHistory = () => openPalette({ filter: PALETTE_VIEW.ran });

/** @param {{ filter?: string, query?: string }} [options] */
export function openPalette({ filter: initialFilter = PALETTE_VIEW.all, query = '' } = {}) {
  closeAll();
  filter = initialFilter;
  resetGroups();
  openSearchField();
  // Typed in the box, it's there already: set again, it would break off a letter being composed.
  if (input.value !== query) input.value = query;
  lineCache = new Map();
  loadingOutput = false;
  askedCommands = false;
  closedOutput.clear();
  layer.hidden = false;
  if (historyStale) send(PAGE.historyList);
  pause.runNow();
  if (document.activeElement === input) return;
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

export function closePalette() {
  if (layer.hidden) return;
  layer.hidden = true;
  conversationsComing = false;
  pause.cancel();
  lineCache = new Map();
  loadingOutput = false;
  closedOutput.clear();
  results = [];
  resultsEl.innerHTML = '';
  previewEl.innerHTML = '';
  clearTimeout(earlierTimer);
  earlierFor = '';
  earlierFound = new Map();
  forgetConversations();
  forgetClosedChats();
  restSearchField();
  restoreFocus();
}

// ---- Query and matching ----

/**
 * Splits "tag:prod ws:infra migrat" into filters and free text (all lower-case).
 * @param {string} text
 */
function parseQuery(text) {
  /** @type {Query} */
  const q = { text: '', tag: null, ws: null, shell: null };
  const free = [];
  for (const token of text.trim().toLowerCase().split(/\s+/).filter(Boolean)) {
    const m = /^(tag|ws|shell):(.*)$/.exec(token);
    if (m) q[/** @type {'tag' | 'ws' | 'shell'} */ (m[1])] = m[2];
    else free.push(token);
  }
  q.text = free.join(' ');
  return q;
}

// ---- Earlier output: what left the terminals' scrollback (js/earlier.js), searched by the host ----

/** How long typing pauses before the host is asked. */
const EARLIER_WAIT_MS = 150;
/** Between a terminal's earlier output and its scrollback (EarlierOutput.cs Gap, which also parts its runs). */
const EARLIER_GAP = '⋯';
/** The text the earlier output was searched for, and per terminal what it found: the lines around its matches. */
let earlierFor = '';
/** @type {Map<string, string[]>} */
let earlierFound = new Map();
let earlierTimer = 0;

/**
 * Asks the host which earlier output has the text (once typing pauses); the results come again when it answers.
 * @param {string} text
 */
function searchEarlier(text) {
  if (text === earlierFor) return;
  clearTimeout(earlierTimer);
  if (!text) {
    earlierFor = '';
    earlierFound = new Map();
    return;
  }
  earlierTimer = setTimeout(async () => {
    const m = await request(PAGE.earlierSearch, { query: text });
    if (layer.hidden || parseQuery(input.value).text !== text) return;
    earlierFor = text;
    earlierFound = new Map((m?.hits ?? []).map((/** @type {{ id: string, lines: string[] }} */ h) => [h.id, h.lines]));
    pause.refresh();
  }, EARLIER_WAIT_MS);
}

/**
 * A terminal's lines with what its earlier output matched before them (those rows aren't in the terminal any more).
 * @param {string | null | undefined} id Whose earlier output.
 * @param {Lines} lines
 * @returns {Lines}
 */
function withEarlier(id, lines) {
  const found = id ? earlierFound.get(id) : undefined;
  if (!found?.length) return lines;
  /** @type {Lines} */
  const all = [...found, EARLIER_GAP, ...lines];
  if (lines.rows) all.rows = [...new Array(found.length + 1), ...lines.rows];
  return all;
}

/** @type {WeakMap<string[], {text: string, hits: number[]}>} */
const matches = new WeakMap();

/**
 * Every matching line (indexes, oldest first).
 * @param {string[]} lines
 * @param {string} text
 */
function matchLines(lines, text) {
  const previous = matches.get(lines);
  if (previous?.text === text) return previous.hits;
  if (previous && text.startsWith(previous.text)) {
    const hits = previous.hits.filter(i => lines[i].toLowerCase().includes(text));
    matches.set(lines, { text, hits });
    return hits;
  }
  /** @type {number[]} */
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].toLowerCase().includes(text)) hits.push(i);
  }
  matches.set(lines, { text, hits });
  return hits;
}

/**
 * @param {Query} q
 * @param {{ tags: string[], wsName: string | null | undefined, shell: string[] }} source
 */
function passesFilters(q, { tags, wsName, shell }) {
  if (q.tag && !tags.some(t => t.includes(/** @type {string} */ (q.tag)))) return false;
  if (q.ws && !(wsName ?? '').toLowerCase().includes(q.ws)) return false;
  if (q.shell && !shell.some(s => s.toLowerCase().includes(/** @type {string} */ (q.shell)))) return false;
  return true;
}

/**
 * How a source matched, ranked (lower is better): name, then tag, then workspace, then output only.
 * Output matches are always looked up, so a result found by name can still show its matching lines. It starts on
 * the newest one (the output just seen, not the prompt the shell printed when it started); the preview steps through them.
 * @param {Query} q
 * @param {{ title: string, tags: string[], wsName: string | null | undefined, lines: string[],
 *   note: string | null | undefined }} source
 * @returns {TextMatch | null}
 */
function textMatch(q, { title, tags, wsName, lines, note }) {
  if (!q.text) return { rank: RANK.noText };
  const hits = lines?.length ? matchLines(lines, q.text) : [];
  const hit = /** @type {OutputHit | NoHit} */ (hits.length
    ? { hits, at: hits.length - 1, line: hits[hits.length - 1], count: hits.length, inOutput: true }
    : {});
  if (title.toLowerCase().includes(q.text)) return { rank: RANK.name, on: MATCHED_ON.name, ...hit };
  if (tags.some(t => t.includes(q.text))) return { rank: RANK.tag, on: MATCHED_ON.tag, ...hit };
  if ((note ?? '').toLowerCase().includes(q.text)) return { rank: RANK.note, on: MATCHED_ON.note, ...hit };
  if ((wsName ?? '').toLowerCase().includes(q.text)) return { rank: RANK.workspace, on: MATCHED_ON.workspace, ...hit };
  if (hit.inOutput) return { rank: RANK.output, on: MATCHED_ON.output, ...hit };
  return null;
}

// ---- "Go to": workspaces, recent folders, closed sessions and SSH hosts in one fuzzy list ----

const FOLDER_ICON = '<svg viewBox="0 0 16 16"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z"/></svg>';
/** Ties go to the kind of place people jump to most. */
const TYPE_BONUS = { workspace: 1.5, folder: 1, ssh: 0.5, closed: 0 };
/** @param {string} dir */
const basename = dir => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

/** @param {string} text */
function goPlaces(text) {
  /** @type {Place[]} */
  const places = [];
  for (const ws of state.workspaces) {
    const n = tabsOf(ws).length;
    places.push({ type: PLACE.workspace, label: ws.name, sub: ws.cwd ?? `${n} terminal${n === 1 ? '' : 's'}`, ws });
  }
  const open = new Set(state.workspaces.map(w => (w.cwd ?? '').toLowerCase()));
  for (const dir of state.recentDirs) {
    if (!open.has(dir.toLowerCase())) places.push({ type: PLACE.folder, label: basename(dir), sub: dir, dir });
  }
  for (const profile of state.profiles.filter(p => isSshProfile(p))) {
    places.push({ type: PLACE.ssh, label: profile.name, sub: `SSH · ${profile.description}`, profile });
  }
  for (const entry of history) {
    places.push({ type: PLACE.closed, label: entry.name ?? DEFAULT_TAB_TITLE, sub: `closed ${formatWhen(entry.closedAt)} · ${entry.wsName ?? ''}`, entry });
  }

  /** @type {GoResult[]} */
  const scored = [];
  for (const place of places) {
    const byLabel = fuzzyMatch(text, place.label);
    const bySub = byLabel ? null : fuzzyMatch(text, place.sub);
    const m = byLabel ?? bySub;
    if (!m) continue;
    scored.push({ kind: KIND.go, ...place, positions: byLabel?.positions ?? [], score: m.score + (byLabel ? 2 : 0) + TYPE_BONUS[place.type] });
  }
  if (text.trim()) scored.sort((a, b) => /** @type {number} */ (b.score) - /** @type {number} */ (a.score));
  scored.push({ kind: KIND.go, type: PLACE.new, label: 'New workspace from folder', sub: 'Pick a folder; the workspace takes its name', positions: [] });
  return scored;
}

// ---- "Command history": every command a terminal with shell integration ran ----

/** Narrowing words for the command history: "failed" (or "ok"), "in:<folder text>"; the rest matches the command.
 * @param {string} text
 */
function ranQuery(text) {
  /** @type {{ words: string[], failed: boolean | null, in: string | null }} */
  const q = { words: [], failed: null, in: null };
  for (const token of text.trim().toLowerCase().split(/\s+/).filter(Boolean)) {
    if (FAILED_WORDS.includes(token)) q.failed = true;
    else if (OK_WORDS.includes(token)) q.failed = false;
    else if (token.startsWith(IN_FOLDER)) q.in = token.slice(IN_FOLDER.length);
    else q.words.push(token);
  }
  return q;
}

/**
 * @param {string} text
 * @returns {RanResult[]}
 */
function ranResults(text) {
  const q = ranQuery(text);
  return ranHistory.filter(e => {
    const failed = e.exitCode !== null && e.exitCode !== undefined && e.exitCode !== 0;
    if (q.failed !== null && failed !== q.failed) return false;
    if (q.in && !(e.cwd ?? '').toLowerCase().includes(q.in)) return false;
    const hay = (e.command ?? '').toLowerCase();
    return q.words.every(w => hay.includes(w));
  }).map(entry => ({ kind: KIND.ran, entry, words: q.words }));
}

/** @param {RanEntry} e */
function ranDetail(e) {
  return [
    e.exitCode === null || e.exitCode === undefined ? 'exit ?' : `exit ${e.exitCode}`,
    typeof e.durationMs === 'number' ? formatDuration(e.durationMs) : '',
    e.cwd ?? '',
    [e.terminal, e.workspace].filter(Boolean).join(' · '),
    e.host ? `on ${e.host}` : '', // synced from another PC
  ].filter(Boolean).join('  ·  ');
}

/**
 * Puts a command at the prompt of the focused terminal, without running it.
 * @param {string} command
 */
function insertCommand(command) {
  const tab = focusedTab();
  if (!tab) return;
  send(PAGE.input, { id: tab.id, data: command.replace(/\r?\n/g, '\r') });
  focusTab(tab);
}

/**
 * The open terminals a query finds (in their names, tags, workspace, output and notes); the active workspace's first.
 * @param {Query} q
 * @returns {OpenResult[]}
 */
function openMatches(q) {
  /** @type {OpenResult[]} */
  const found = [];
  for (const ws of state.workspaces) {
    for (const tab of tabsOf(ws)) {
      const profile = profileOf(tab);
      const lines = withEarlier(tab.id, lineCache.get(tab.id) ?? []);
      if (!passesFilters(q, { tags: tab.tags, wsName: ws.name, shell: [profile?.name ?? '', profile?.icon ?? ''] })) continue;
      const m = textMatch(q, { title: tabTitle(tab), tags: tab.tags, wsName: ws.name, lines, note: notesFor(tab).map(n => n.text).join('\n') });
      if (m) found.push({ kind: KIND.open, tab, ws, lines, match: m, rank: m.rank + (ws.id === state.activeId ? 0 : OTHER_WORKSPACE_RANK) });
    }
  }
  return found;
}

/**
 * The closed terminals in history a query finds. An agent's shows its conversation, and is found by what was said in it;
 * not in All, which lists those as past conversations.
 * @param {Query} q
 * @returns {ClosedResult[]}
 */
function closedMatches(q) {
  /** @type {ClosedResult[]} */
  const found = [];
  const agents = filter === PALETTE_VIEW.closedAgents;
  const entries = agents ? history.filter(isAgentEntry) : history;
  const chatText = searchesClosedChats() ? q.text : '';
  askClosedChats(entries, chatText, drawAgain);
  for (const entry of entries) {
    const profile = state.profiles.find(p => p.id === entry.profile);
    const lines = withEarlier(entry.earlier, kept(entry));
    const chat = closedChatOf(entry, chatText);
    if (!passesFilters(q, { tags: entry.tags ?? [], wsName: entry.wsName, shell: [profile?.name ?? '', profile?.icon ?? ''] })) continue;
    const m = textMatch(q, { title: entry.name ?? '', tags: entry.tags ?? [], wsName: entry.wsName, lines, note: entry.note?.text })
      ?? (chat?.known?.found ? { rank: RANK.conversation, on: MATCHED_ON.conversation } : null);
    if (m) found.push({ kind: KIND.closed, entry, profile, lines, match: m, rank: m.rank, chat });
  }
  return found;
}

/** The Files view's results: what the open terminals printed (drawn again as the paths in it are looked up). */
/**
 * What a closed terminal's paths are looked up from, as an open one's are: a stand-in tab with its id, shell and folder.
 * @param {HistoryEntry} entry
 * @returns {Tab}
 */
const standIn = entry => /** @type {Tab} */ (/** @type {unknown} */ ({ id: entry.id, profile: entry.profile, cwd: entry.cwd ?? null, wsId: entry.wsId ?? null, tags: [] }));

/**
 * The files, folders and web addresses the terminals printed, open and closed ones (drawn again as the paths in them
 * are looked up).
 * @param {string} text
 */
const filesFound = text => fileMatches([
  ...[...state.tabs.values()].filter(t => !t.virtual).map(tab => ({ tab, lines: lineCache.get(tab.id) ?? [] })),
  ...history.filter(e => !e.noHistory && kept(e).length).map(entry => ({ tab: standIn(entry), lines: kept(entry), entry })),
], text, () => { if (!layer.hidden && (filter === PALETTE_VIEW.files || filter === PALETTE_VIEW.all)) pause.refresh(); });

/** How long a reopened terminal takes to show its old output and scroll to it, before the line is found in it (ms). */
const REOPENED_AFTER_MS = 2200;

/**
 * Goes to where a file, folder or web address was printed: its terminal (a closed one reopened), scrolled to the line
 * with it selected, so Ctrl+click and the rest work from there.
 * @param {import('./palettefiles.js').FileResult} r
 */
async function goToPrinted(r) {
  if (!r.entry) {
    focusTab(r.tab);
    showMatch(r.tab, r.lines, r.index, r.text);
    return;
  }
  const tab = await reopen(r.entry);
  if (!tab) return;
  setTimeout(() => {
    const lines = bufferLines(tab);
    let at = lines.length - 1;
    while (at >= 0 && !lines[at].includes(r.line.trim())) at--;
    if (at >= 0) showMatch(tab, lines, at, r.text);
  }, REOPENED_AFTER_MS);
}

/** Whether the view looks for the text in the closed agents' conversations. */
const searchesClosedChats = () => filter === PALETTE_VIEW.closed || filter === PALETTE_VIEW.closedAgents;

/**
 * Whether the view asks the host for past conversations: the Conversations view always, All when there's text to look for.
 * @param {Query} q
 */
const asksConversations = q => filter === PALETTE_VIEW.conversations
  || (filter === PALETTE_VIEW.all && !!q.text && !q.tag && !q.ws && !q.shell);

function prepareSearch() {
  if (filter === PALETTE_VIEW.ran && !askedCommands) {
    askedCommands = true;
    send(PAGE.historyCommands);
  }
  const files = filter === PALETTE_VIEW.files;
  const text = !!parseQuery(input.value).text;
  const open = files || (text && (filter === PALETTE_VIEW.all || filter === KIND.open));
  const closed = files || (text && (filter === PALETTE_VIEW.all || searchesClosedChats()));
  if (!open && !closed && loadingOutput) {
    lineCache = new Map(lineCache);
    loadingOutput = false;
  }
  if (!loadingOutput && (open || closed)) {
    const tabs = open ? [...state.tabs.values()].filter(t => !lineCache.has(t.id)) : [];
    const entries = closed ? history.filter(e => e.outputCount && !closedOutput.has(e) && (filter !== PALETTE_VIEW.closedAgents || isAgentEntry(e))) : [];
    if (tabs.length || entries.length) loadOutput(lineCache, tabs, entries);
  }
}

/** @returns {{ q: Query, groups: Record<string, PaletteResult[]> }} */
function search() {
  prepareSearch();
  if (filter === PALETTE_VIEW.go) return { q: parseQuery(''), groups: { go: goPlaces(input.value) } };
  if (filter === PALETTE_VIEW.ran) return { q: parseQuery(''), groups: { ran: ranResults(input.value) } };
  if (filter === PALETTE_VIEW.files) return { q: parseQuery(''), groups: { files: filesFound(input.value) } };
  if (filter === PALETTE_VIEW.conversations) return { q: parseQuery(''), groups: { conversations: conversationsFound(input.value, LIMITS.conversations, drawAgain) } };
  const q = parseQuery(input.value);
  searchEarlier(q.text);
  /**
   * @type {{ open: OpenResult[], closed: ClosedResult[], workspaces: WorkspaceResult[],
   *   commands: CommandResult[], files: import('./palettefiles.js').FileResult[],
   *   conversations: import('./paletteconversations.js').ConversationResult[] }}
   */
  const groups = { open: [], closed: [], workspaces: [], commands: [], files: [], conversations: [] };
  /** @param {string} kind */
  const want = kind => filter === PALETTE_VIEW.all || filter === kind || (kind === KIND.closed && filter === PALETTE_VIEW.closedAgents);

  if (want(KIND.open)) groups.open = openMatches(q);
  if (want(KIND.closed)) groups.closed = closedMatches(q);
  // The files, folders and web addresses printed, when there's text to look for (the Files chip lists them all).
  if (filter === PALETTE_VIEW.all && q.text && !q.tag && !q.ws && !q.shell) groups.files = filesFound(q.text);
  // Past conversations with the agents, when there's text to look for (the Conversations chip lists them all).
  if (asksConversations(q)) groups.conversations = conversationsFound(q.text, CONVERSATIONS_IN_ALL, drawAgain);

  const hasFilter = q.tag || q.ws || q.shell;
  if (want(KIND.workspaces) && !hasFilter) {
    for (const ws of state.workspaces) {
      if (!q.text || ws.name.toLowerCase().includes(q.text) || (ws.note?.text ?? '').toLowerCase().includes(q.text)) groups.workspaces.push({ kind: KIND.workspaces, ws });
    }
  }

  if (want(KIND.commands) && !hasFilter && (q.text || filter === PALETTE_VIEW.commands)) {
    for (const cmd of commands()) {
      const hay = `${cmd.label} ${cmd.keywords ?? ''}`.toLowerCase();
      if (!q.text || q.text.split(' ').every(word => hay.includes(word))) groups.commands.push({ kind: KIND.commands, cmd });
    }
  }

  // Better matches first; ties keep their natural order (workspace order, newest closed first).
  groups.open.sort((a, b) => a.rank - b.rank);
  groups.closed.sort((a, b) => a.rank - b.rank);
  return { q, groups };
}

// ---- Rendering ----

/**
 * A result's row around its parts, picked when it's the selected one.
 * @param {number} index
 * @param {string} inner
 */
const resultRow = (index, inner) => `<div class="res${index === selected ? ' sel' : ''}" data-index="${index}" role="option">
      ${inner}
    </div>`;

/**
 * A workspace's tile: its first letter in its colour.
 * @param {Workspace} ws
 */
const wsTile = ws => `<span class="ws-tile" style="--c:${ws.color}">${escapeHtml([...ws.name][0]?.toUpperCase() ?? '?')}</span>`;

/**
 * The conversation a closed agent's row and preview show; null for its saved output: when only that has the words, or
 * when the conversation isn't here to read (Recently closed Agents says why it isn't).
 * @param {OpenResult | ClosedResult} r
 */
function chatShown(r) {
  if (r.kind !== KIND.closed || !r.chat || r.hit) return null;
  if (r.chat.missing && filter !== PALETTE_VIEW.closedAgents && hasOutput(r.lines)) return null;
  return r.chat.known?.found || !r.match.inOutput ? r.chat : null;
}

/** An open or closed terminal: its name, tags and workspace, and a line of its output when the search found one there.
 * @param {OpenResult | ClosedResult} r
 * @param {Query} q
 */
function terminalRowHtml(r, q) {
  const isOpen = r.kind === KIND.open;
  const title = isOpen ? tabTitle(r.tab) : r.entry.name;
  const tags = isOpen ? r.tab.tags : r.entry.tags ?? [];
  const wsName = isOpen ? r.ws.name : r.entry.wsName;
  const profile = isOpen ? profileOf(r.tab) : r.profile;
  const chat = chatShown(r);
  const detail = chat ? closedChatLineHtml(chat, q.text) : r.match.inOutput
    ? snippet(r.lines[r.match.line], q.text)
    : r.match.on ? `matched ${r.match.on}` : isOpen ? escapeHtml(profile?.name ?? '') : r.entry.noHistory ? 'output not kept' : missingChat(r)?.row ?? `${r.entry.outputCount ?? r.lines.length} lines kept`;
  const right = isOpen
    ? `<span class="state">${RUNNING_LABEL}</span>${r.match.count ? `${r.match.count} match${r.match.count === 1 ? '' : 'es'}` : ''}`
    : `<span class="state closed">closed</span>${r.entry.closedBy ? `from ${escapeHtml(r.entry.closedBy)}, ` : ''}${escapeHtml(formatWhen(r.entry.closedAt))}`;
  return `${badgeHtml(profile, BADGE_SIZE.large)}
      <div class="res-main">
        <div class="res-line1"><span class="res-title">${highlight(title, r.match.on === MATCHED_ON.name ? q.text : '')}</span>
          ${tags.slice(0, 3).map(t => tagChipHtml(t, { mini: true })).join('')}
          ${listedBy() === BY.workspace ? '' : `<span class="res-where">· ${escapeHtml(wsName ?? '')}</span>`}</div>
        <div class="res-line2">${detail}</div>
      </div>
      <div class="res-right">${right}</div>`;
}

/**
 * A terminal's matching lines, as rows under it in the output's order (the newest MOST_HITS), each a result of its
 * own: Up and Down walk every match in every terminal. Only when there are two or more (one shows in its row).
 * @param {OpenResult | ClosedResult} r
 * @param {Query} q
 * @param {PaletteResult[]} into where the rows' results go, after the terminal's
 */
function hitRowsHtml(r, q, into) {
  const hits = r.match.hits ?? [];
  if (hits.length < 2) return '';
  const from = Math.max(0, hits.length - MOST_HITS);
  let html = from ? `<div class="res-more">${from} older match${from === 1 ? '' : 'es'}${chatShown(r) ? '' : ': step through them in the preview'}</div>` : '';
  for (let at = from; at < hits.length; at++) {
    const index = into.length;
    into.push(/** @type {OpenResult | ClosedResult} */ ({ ...r, hit: true, match: { ...r.match, at, line: hits[at] } }));
    html += `<div class="res res-hit${index === selected ? ' sel' : ''}" data-index="${index}" role="option"><span class="res-hit-line">${snippet(r.lines[hits[at]], q.text)}</span></div>`;
  }
  return html;
}

/**
 * How many output lines matched, in how many terminals, above the list; empty when none did.
 * @param {Record<string, PaletteResult[]>} groups
 */
function totalHtml(groups) {
  const found = [...(groups[KIND.open] ?? []), ...(groups[KIND.closed] ?? [])]
    .map(r => /** @type {OpenResult | ClosedResult} */ (r).match.count ?? 0).filter(Boolean);
  const n = found.reduce((sum, count) => sum + count, 0);
  return n ? `<div class="res-total">${n} match${n === 1 ? '' : 'es'} in ${found.length} terminal${found.length === 1 ? '' : 's'}</div>` : '';
}

/**
 * A command from the history: how it ended, where and when it ran.
 * @param {RanResult} r
 */
function ranRowHtml(r) {
  const e = r.entry;
  const failed = e.exitCode !== null && e.exitCode !== undefined && e.exitCode !== 0;
  return `<span class="ran-mark ${failed ? 'fail' : 'ok'}"></span>
      <div class="res-main"><div class="res-line1"><span class="res-title mono">${highlight(e.command ?? '', r.words[0] ?? '')}</span></div>
        <div class="res-line2">${escapeHtml(ranDetail(e))}</div></div>
      <div class="res-right"><span class="state${failed ? ' closed' : ''}">${failed ? 'failed' : 'ok'}</span>${escapeHtml(formatWhen(e.at))}</div>`;
}

/** A place "Go to" offers: a workspace, a folder, a closed terminal, an SSH host, or a new workspace.
 * @param {GoResult} r
 */
function goRowHtml(r) {
  const icon = r.type === PLACE.workspace ? wsTile(r.ws)
    : r.type === PLACE.folder || r.type === PLACE.new ? `<span class="cmd-icon">${r.type === PLACE.new ? ICONS.plus : FOLDER_ICON}</span>`
    : r.type === PLACE.ssh ? badgeHtml(r.profile, BADGE_SIZE.large)
    : badgeHtml(state.profiles.find(p => p.id === r.entry.profile), BADGE_SIZE.large);
  return `${icon}
      <div class="res-main"><div class="res-line1"><span class="res-title">${highlightPositions(r.label, r.positions, escapeHtml)}</span></div>
        <div class="res-line2">${escapeHtml(r.sub)}</div></div>
      <div class="res-right">${r.type === 'new' ? '' : `<span class="state${r.type === 'closed' ? ' closed' : ''}">${r.type}</span>`}</div>`;
}

/**
 * @param {WorkspaceResult} r
 * @param {Query} q
 */
function workspaceRowHtml(r, q) {
  const n = tabsOf(r.ws).length;
  return `${wsTile(r.ws)}
      <div class="res-main"><div class="res-line1"><span class="res-title">${highlight(r.ws.name, q.text)}</span></div>
        <div class="res-line2">${n} terminal${n === 1 ? '' : 's'}${r.ws.id === state.activeId ? ' · current' : ''}</div></div>`;
}

/**
 * @param {CommandResult} r
 * @param {Query} q
 */
const commandRowHtml = (r, q) => `<span class="cmd-icon">${r.cmd.icon ?? ICONS.plus}</span>
    <div class="res-main"><div class="res-line1"><span class="res-title">${highlight(r.cmd.label, q.text)}</span></div></div>
    <div class="res-right"><span class="res-keys">${r.cmd.hint ?? ''}</span></div>`;

/**
 * Draws one kind of result. Each gets the kind of result it's listed for, so the table holds them as taking any.
 * @typedef {(r: any, q: Query) => string} RowHtml
 */
/**
 * How each kind of result is drawn; anything else is a command.
 * @type {Record<string, RowHtml>}
 */
const ROW_HTML = { open: terminalRowHtml, closed: terminalRowHtml, ran: ranRowHtml, go: goRowHtml, workspaces: workspaceRowHtml, files: r => fileRowHtml(r, input.value),
  conversations: r => conversationRowHtml(r, input.value) };

/**
 * @param {PaletteResult} r
 * @param {number} index
 * @param {Query} q
 */
const rowHtml = (r, index, q) => resultRow(index, (ROW_HTML[r.kind] ?? /** @type {RowHtml} */ (commandRowHtml))(r, q));

/** The Conversations view's switch: Termilly's own sessions (team members, workers, reviews) listed too. */
const OWN_SWITCH = 'data-own-conversations';
/** The footer's narrowing words: the Conversations view has its own. */
const narrowEl = byId('pal-narrow');
const TERMINAL_WORDS = '<code>tag:</code> <code>ws:</code> <code>shell:</code> narrow';
const CONVERSATION_WORDS = '<code>agent:</code> <code>in:</code> <code>branch:</code> <code>since:7d</code> <code>me:</code> <code>said:</code> narrow';
const ownSwitchHtml = () => `<button class="fchip fown" role="switch" aria-checked="${showsOwnConversations()}" ${OWN_SWITCH}
  title="Also list sessions Termilly started: team members, workers and reviews">Termilly’s own<span class="switch"><span></span></span></button>`;

/**
 * How many of a kind matched: the conversations the host found in all, of which only the best are listed.
 * @param {string} kind
 * @param {PaletteResult[]} list
 */
const countOf = (kind, list) => (kind === KIND.conversations && list.length ? conversationsTotal() : list.length);

/** Draws the results again when an answer comes, while the search window is open. */
const drawAgain = () => { if (!layer.hidden) pause.refresh(); };

/** @type {Record<string, string>} */
const PLACEHOLDERS = {
  go: 'Go to a workspace, folder, closed terminal or SSH host',
  ran: 'Search commands you ran · failed · in:folder',
  files: 'Files, folders and web addresses in the output · a name, or a pattern like *.txt',
  closedAgents: 'Search closed agents, their workspaces and conversations',
  conversations: 'Search past agent conversations · agent: in: branch: since:7d me: said:',
  default: 'Search terminals, closed sessions, output and commands',
};

/** How many of a kind of result the view lists: Recently closed Agents lists them all. @param {string} kind */
const limitOf = kind => (kind === KIND.files && filter === PALETTE_VIEW.all ? FILES_IN_ALL
  : kind === KIND.conversations && filter === PALETTE_VIEW.all ? CONVERSATIONS_IN_ALL
  : filter === PALETTE_VIEW.closedAgents ? Infinity : LIMITS[kind]);

/** Whether two terminals' rows are the same line of them, or both the terminal's own. @param {OpenResult | ClosedResult} a @param {OpenResult | ClosedResult} b */
const sameLine = (a, b) => a.hit === b.hit && (!a.hit || a.match.line === b.match.line);

/** Whether two rows are the same conversation, terminal or file: what stays selected as answers come and groups fold. @param {PaletteResult} a @param {PaletteResult} b */
const sameResult = (a, b) => (a.kind === KIND.conversations && b.kind === KIND.conversations && sameConversation(a, b))
  || (a.kind === KIND.closed && b.kind === KIND.closed && a.entry.id === b.entry.id && sameLine(a, b))
  || (a.kind === KIND.open && b.kind === KIND.open && a.tab === b.tab && sameLine(a, b))
  || (a.kind === KIND.workspaces && b.kind === KIND.workspaces && a.ws === b.ws)
  || (a.kind === KIND.commands && b.kind === KIND.commands && a.cmd.label === b.cmd.label)
  || (a.kind === KIND.files && b.kind === KIND.files && a.tab.id === b.tab.id && a.text === b.text);

/**
 * The rows of some results, which go into results, each terminal's matching lines under it.
 * @param {PaletteResult[]} shown
 * @param {Query} q
 */
function rowsHtml(shown, q) {
  let html = '';
  for (const r of shown) {
    html += rowHtml(r, results.length, q);
    results.push(r);
    if (r.kind === KIND.open || r.kind === KIND.closed) html += hitRowsHtml(r, q, results);
  }
  return html;
}

/** A view of one kind of thing that has no groups (Go to, Command history, Workspaces). @param {import('./searchgrouprules.js').Group} group @param {Query} q */
const plainGroupHtml = (group, q) => `<div class="res-group">${escapeHtml(group.title)}<span>${group.count}</span></div>${rowsHtml(group.rows.slice(0, limitOf(group.kind ?? '')), q)}`;

/**
 * The results under their headings; each one listed goes into results.
 * @param {import('./searchgrouprules.js').Group[]} groups
 * @param {Query} q
 * @param {PaletteResult} [picked] the one selected so far
 */
function groupsHtml(groups, q, picked) {
  if (!GROUPED.has(filter)) return groups.map(group => plainGroupHtml(group, q)).join('');
  const keeps = picked && ((/** @type {PaletteResult} */ r) => sameResult(r, 'hit' in picked ? { ...picked, hit: undefined } : picked));
  let html = '';
  for (const group of groupsShown(groups)) {
    const shown = rowsShown(group, { first: group.kind ? limitOf(group.kind) : filter === PALETTE_VIEW.closedAgents ? Infinity : undefined, keeps });
    html += headHtml(group) + rowsHtml(shown, q) + moreHtml(group, shown.length);
  }
  return html;
}

/**
 * The filters over the list, each with how many it has, and what the list is by.
 * @param {Record<string, PaletteResult[]>} groups
 */
function filtersHtml(groups) {
  /** @type {Record<string, number>} */
  const counts = {};
  for (const [kind, list] of Object.entries(groups)) counts[kind] = countOf(kind, list);
  counts.all = Object.values(counts).reduce((n, count) => n + count, 0);
  const ownView = /** @type {Record<string, string>} */ (OWN_VIEWS)[filter];
  return (ownView ? `<span class="fview">${ownView}</span>` : '') + FILTERS.map(([id, label]) =>
    `<button class="fchip${id === filter ? ' on' : ''}" data-filter="${id}">${label}${id === filter || counts[id] ? ` <span>${counts[id] ?? 0}</span>` : ''}</button>`).join('')
    + (filter === PALETTE_VIEW.conversations ? ownSwitchHtml() : '') + (GROUPED.has(filter) ? byButtonHtml() : '');
}

function run() {
  input.placeholder = PLACEHOLDERS[filter] ?? PLACEHOLDERS.default;
  const { q, groups } = search();
  const wasSelected = searchedBefore === `${filter} ${input.value}` ? results[selected] : undefined;
  searchedBefore = `${filter} ${input.value}`;
  results = [];
  const looking = filter === PALETTE_VIEW.files ? stillLooking() : 0;
  const reading = filter === PALETTE_VIEW.conversations && conversationsLoading() && !groups.conversations?.length;
  // A search on its way isn't "Nothing matches" yet.
  const closedChatsComing = searchesClosedChats() && closedChatsSearching();
  const waiting = loadingOutput || closedChatsComing || (filter === PALETTE_VIEW.conversations && conversationsSearching());
  // The line runs while more conversations may come, as it does while typing waits.
  conversationsComing = loadingOutput || closedChatsComing || (asksConversations(q) && conversationsBusy());
  showSearchingLine();
  narrowEl.innerHTML = filter === PALETTE_VIEW.conversations ? CONVERSATION_WORDS : TERMINAL_WORDS;
  let html = looking ? `<div class="res-total">Looking up ${looking} path${looking === 1 ? '' : 's'} the terminals printed</div>`
    : reading ? '<div class="res-total">Reading the agents’ conversations…</div>' : q.text ? totalHtml(groups) : '';
  const listed = groupsOf(groups, { by: listedBy(), kinds: Object.values(KIND), searching: !!input.value.trim(), countOf });
  html += groupsHtml(listed, q, wasSelected);
  drawSide(GROUPED.has(filter) ? listed : null);
  if (!groupsShown(listed).length) {
    html += `<div class="res-empty">${looking || reading || waiting ? '' : input.value.trim() ? 'Nothing matches' : 'Nothing here yet'}</div>`;
  }
  // More conversations came for the same search (a first read lists them as it goes): the one selected stays selected,
  // wherever it moved, so Enter resumes the one the user picked.
  const stillThere = wasSelected ? results.findIndex(r => sameResult(r, wasSelected)) : -1;
  selected = stillThere >= 0 ? stillThere : Math.min(selected, Math.max(0, results.length - 1));
  resultsEl.innerHTML = html;
  markSelected();

  filtersEl.innerHTML = filtersHtml(groups);
  renderPreview(q);
}

function markSelected() {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (resultsEl.querySelectorAll(RESULT_ROW))) {
    el.classList.toggle('sel', Number(el.dataset.index) === selected);
  }
  resultsEl.querySelector('.res.sel')?.scrollIntoView({ block: 'nearest' });
}

/** @param {Query} [q] */
function renderPreview(q = parseQuery(input.value)) {
  const r = results[selected];
  if (!r) {
    previewEl.innerHTML = '<div class="pv-empty">Type to search names, tags, folders and output.<br>Narrow with <code>tag:</code> <code>ws:</code> <code>shell:</code></div>';
    return;
  }
  if (r.kind === KIND.open || r.kind === KIND.closed) {
    const isOpen = r.kind === KIND.open;
    if (isOpen && !r.lines.length && !lineCache.has(r.tab.id)) r.lines = lastLines(r.tab, PREVIEW_LINES);
    const chat = chatShown(r);
    const missing = isOpen ? null : missingChat(r);
    // Nothing is drawn until the conversation is read: a "Loading…" note would pull the buttons up and back down.
    if (chat && !chat.known && !chat.missing) {
      previewEl.innerHTML = '';
      return;
    }
    const title = isOpen ? tabTitle(r.tab) : r.entry.name;
    const tags = isOpen ? r.tab.tags : r.entry.tags ?? [];
    const profile = isOpen ? profileOf(r.tab) : r.profile;
    const meta = [
      `Workspace <b>${escapeHtml(isOpen ? r.ws.name : r.entry.wsName ?? '?')}</b>`,
      escapeHtml(profile?.name ?? ''),
      isOpen ? RUNNING_LABEL : `closed ${escapeHtml(formatWhen(r.entry.closedAt))}`,
      chat?.known ? promptsText(chat.known) : r.match.count === 1 ? '1 matching line' : '',
    ].filter(Boolean).join('<span class="dot-sep">·</span>');
    // A match's own row shows that match; its terminal's row steps through them all.
    const stepper = !chat && !r.hit && /** @type {number} */ (r.match.count) > 1 ? `<span class="pv-step">
        <button class="pv-step-btn" data-step="-1" title="Older match">${ICONS.chevronLeft}</button>
        <span>match ${/** @type {number} */ (r.match.at) + 1} of ${r.match.count}</span>
        <button class="pv-step-btn" data-step="1" title="Newer match">${ICONS.chevronRight}</button></span>` : '';
    // Long output lines scroll sideways, or wrap: the same choice as the change preview's and the Git window's Wrap.
    const wrap = !!state.settings.changes.wrap;
    const wrapButton = !chat && !missing && r.lines.length ? `<span class="seg pv-seg"><button class="${wrap ? 'on' : ''}" data-act="${ACT.wrap}" title="Wrap long lines">Wrap</button></span>` : '';

    let body;
    if (chat) {
      body = closedChatHtml(chat, q.text, drawAgain);
    } else if (!isOpen && r.entry.noHistory) {
      body = '<div class="pv-note">Output wasn\'t kept for this session.</div>';
    } else if (missing) {
      body = `<div class="pv-note">${missing.note}</div>`;
    } else if (!r.lines.length) {
      body = '<div class="pv-note">No output yet.</div>';
    } else {
      const center = r.match.inOutput ? r.match.line : r.lines.length - 1;
      const from = Math.max(0, center - PREVIEW_BEFORE);
      const to = Math.min(r.lines.length, from + PREVIEW_LINES);
      body = `<pre class="pv-term${wrap ? ' wrap' : ''}">${r.lines.slice(from, to).map((line, i) =>
        `<span class="pv-line${from + i === r.match.line ? ' hit' : ''}">${highlight(line, r.match.inOutput ? q.text : '') || ' '}</span>`).join('')}</pre>`;
    }
    previewEl.innerHTML = `
      <div class="pv-head"><div class="pv-title">${badgeHtml(profile)}${escapeHtml(title)} ${tags.map(t => tagChipHtml(t)).join('')}</div>
        <div class="pv-meta">${meta}<span class="pv-tools">${stepper}${wrapButton}</span></div></div>
      ${body}
      <div class="pv-actions">
        <button class="btn primary" data-act="go">${isOpen ? 'Go to terminal' : 'Reopen'} <kbd>Enter</kbd></button>
        ${isOpen ? '' : '<button class="btn" data-act="forget">Remove from history</button>'}
      </div>`;
    keepTurnsScrolled(previewEl);
    return;
  }
  if (r.kind === KIND.files) {
    previewEl.innerHTML = filePreviewHtml(r);
    return;
  }
  if (r.kind === KIND.conversations) {
    previewEl.innerHTML = conversationPreviewHtml(r, input.value);
    keepTurnsScrolled(previewEl);
    return;
  }
  if (r.kind === KIND.ran) {
    const e = r.entry;
    previewEl.innerHTML = `
      <div class="pv-head"><div class="pv-title mono">${escapeHtml(e.command)}</div>
        <div class="pv-meta">${escapeHtml(ranDetail(e))}<span class="dot-sep">·</span>${escapeHtml(formatWhen(e.at))}</div></div>
      <div class="pv-actions"><button class="btn primary" data-act="go">Put at the prompt <kbd>Enter</kbd></button>
        <button class="btn" data-act="copy">Copy</button></div>`;
    return;
  }
  if (r.kind === KIND.go) {
    const action = { workspace: 'Switch to workspace', folder: 'Open as a workspace', ssh: 'Connect in a new terminal', closed: 'Reopen', new: 'Choose a folder' }[r.type];
    const note = r.type === PLACE.folder ? 'Opens a new workspace here, named after the folder.'
      : r.type === PLACE.ssh ? 'Opens in the current workspace.'
      : r.type === PLACE.closed ? 'Same shell, name and tags, with its saved output.' : '';
    previewEl.innerHTML = `
      <div class="pv-head"><div class="pv-title">${escapeHtml(r.label)}</div><div class="pv-meta">${escapeHtml(r.sub)}</div></div>
      ${note ? `<div class="pv-note">${note}</div>` : ''}
      <div class="pv-actions"><button class="btn primary" data-act="go">${action} <kbd>Enter</kbd></button>
        ${r.type === PLACE.closed ? '<button class="btn" data-act="forget">Remove from history</button>' : ''}</div>`;
    return;
  }
  if (r.kind === KIND.workspaces) {
    const tabs = tabsOf(r.ws);
    previewEl.innerHTML = `
      <div class="pv-head"><div class="pv-title"><span class="ws-tile" style="--c:${r.ws.color}">${escapeHtml([...r.ws.name][0]?.toUpperCase() ?? '?')}</span>${escapeHtml(r.ws.name)}</div>
        <div class="pv-meta">${tabs.length} terminal${tabs.length === 1 ? '' : 's'}${r.ws.cwd ? `<span class="dot-sep">·</span>${escapeHtml(r.ws.cwd)}` : ''}</div></div>
      <div class="pv-list">${tabs.map(t => `<div class="pv-tab">${tabBadgeHtml(t)}${escapeHtml(tabTitle(t))} ${t.tags.map(x => tagChipHtml(x, { mini: true })).join('')}</div>`).join('') || '<div class="pv-note">No terminals</div>'}</div>
      <div class="pv-actions"><button class="btn primary" data-act="go">Switch to workspace <kbd>Enter</kbd></button></div>`;
    return;
  }
  previewEl.innerHTML = `
    <div class="pv-head"><div class="pv-title">${escapeHtml(r.cmd.label)}</div>${r.cmd.hint ? `<div class="pv-meta">${r.cmd.hint}</div>` : ''}</div>
    <div class="pv-actions"><button class="btn primary" data-act="go">Run <kbd>Enter</kbd></button></div>`;
}

// ---- Actions ----

/** @param {PaletteResult} [r] */
function activate(r = results[selected]) {
  if (!r) return;
  // A conversation's row from before the last keys waits for the answer, and the row selected then is opened.
  if (r.kind === KIND.conversations && !conversationsCurrent()) {
    whenAnswered(() => activate());
    return;
  }
  const searched = input.value; // closing empties it
  closePalette();
  if (r.kind === KIND.open) {
    focusTab(r.tab);
    if (r.match.inOutput) showMatch(r.tab, r.lines, r.match.line, searched);
  } else if (r.kind === KIND.closed) {
    reopen(r.entry);
  } else if (r.kind === KIND.workspaces) {
    switchWorkspace(r.ws.id);
  } else if (r.kind === KIND.go) {
    goTo(r);
  } else if (r.kind === KIND.files) {
    goToPrinted(r);
  } else if (r.kind === KIND.conversations) {
    resumeConversation(r);
  } else if (r.kind === KIND.ran) {
    insertCommand(r.entry.command);
  } else {
    r.cmd.run();
  }
}

/** Moves the selected result to its older (-1) or newer (1) matching line in the output, wrapping around.
 * @param {number} by
 */
function stepMatch(by) {
  // Only terminals have matches; for any other row match is missing and this returns.
  const r = /** @type {OpenResult | ClosedResult | undefined} */ (results[selected]);
  const m = r?.match;
  if (!m?.hits || m.hits.length < 2) return;
  m.at = (m.at + by + m.hits.length) % m.hits.length;
  m.line = m.hits[m.at];
  const row = resultsEl.querySelector(`.res[data-index="${selected}"] .res-line2`);
  const q = parseQuery(input.value);
  if (row) row.innerHTML = snippet(/** @type {OpenResult | ClosedResult} */ (r).lines[m.line], q.text);
  renderPreview(q);
}

/**
 * Scrolls an open terminal to a matching line and selects the match in it; an agent's terminal in the Chat view
 * has its view scrolled instead (the terminal is hidden under it), to the same match counted from the newest.
 * @param {Tab} tab
 * @param {Lines} lines
 * @param {number} line
 * @param {string} query
 */
function showMatch(tab, lines, line, query) {
  const text = parseQuery(query).text;
  const printed = printedText(lines[line] ?? '');
  const newer = lines.slice(line + 1).filter(l => isCopy(printedText(l), printed)).length;
  if (revealPrintedInView(tab, printed, newer)) return;
  // Earlier output: search keeps it, the terminal doesn't have it any more.
  if (lines.rows?.[line] === undefined) {
    toastHere({ text: GONE_FROM_TERMINAL, state: TOAST.done });
    return;
  }
  // A line the agent view doesn't have: the terminal's own screen shows it, once it's drawn.
  if (showTerminalScreen(tab)) afterDrawn(() => scrollToMatch(tab, lines, line, text));
  else scrollToMatch(tab, lines, line, text);
}

/** Said when a line search found has left the terminal (its earlier output). */
const GONE_FROM_TERMINAL = 'That line is no longer in the terminal';

/**
 * Runs once the page has drawn twice: a terminal just shown has its size then, and the layout has put back what it
 * showed before (its end), which a scroll made sooner would lose.
 * @param {() => void} fn
 */
const afterDrawn = fn => requestAnimationFrame(() => requestAnimationFrame(fn));

/**
 * Scrolls the terminal to a line of its output and selects the words searched for in it.
 * @param {Tab} tab
 * @param {Lines} lines
 * @param {number} line
 * @param {string} text the words searched for
 */
function scrollToMatch(tab, lines, line, text) {
  const term = tab.view?.term;
  const row = lines.rows?.[line];
  if (!term || row === undefined) return;
  term.scrollToLine(Math.max(0, row - SCROLL_CONTEXT_ROWS));
  const col = text ? lines[line].toLowerCase().indexOf(text) : -1;
  if (col >= 0) term.select(col % term.cols, row + Math.floor(col / term.cols), text.length);
}

/**
 * Acts on a "Go to" place.
 * @param {GoResult} place
 */
async function goTo(place) {
  if (place.type === PLACE.workspace) switchWorkspace(place.ws.id);
  else if (place.type === PLACE.closed) reopen(place.entry);
  else if (place.type === PLACE.ssh) newTab({ wsId: ensureActiveWorkspace().id, profile: place.profile.id });
  else if (place.type === PLACE.folder) openFolder(place.dir);
  else if (place.type === PLACE.new) {
    const dir = await pickFolder(state.recentDirs[0] ?? null);
    if (dir) openFolder(dir);
  }
}

/** Switches to the workspace for a folder, or opens a new one there named after it (with its layout, if it has one).
 * @param {string} dir
 */
async function openFolder(dir) {
  const existing = state.workspaces.find(w => (w.cwd ?? '').toLowerCase() === dir.toLowerCase());
  if (existing) {
    switchWorkspace(existing.id);
    return;
  }
  const found = await probeFolder(dir);
  if (found && await offerLayout(found)) applyLayout({ ...found.layout, name: found.layout.name ?? basename(dir), cwd: found.layout.cwd ?? dir }, { warnings: found.warnings });
  else createWorkspace({ name: freeName(basename(dir)), cwd: dir });
}

/** Reopens a closed session: same shell, name and tags, in its workspace if it still exists, with the
 *  saved output shown above the new prompt, and its agent's conversation resumed. The history entry is used up.
 * @param {HistoryEntry} entry
 * @returns {Promise<Tab | null>}
 */
export async function reopen(entry) {
  if (entry.outputCount) {
    const lines = await readClosed(entry);
    if (!lines?.length) {
      emit(EVENTS.history);
      return null;
    }
    entry = { ...entry, lines };
  }
  for (const tag of entry.tags ?? []) ensureTag(tag);
  const ws = showWorkspace(entry.wsId);
  const agent = savedAgentSession(entry);
  const tab = newTab({
    wsId: ws.id,
    profile: entry.profile,
    name: entry.customName ?? null,
    tags: entry.tags ?? [],
    note: entry.note ?? null,
    tasks: entry.tasks,
    restore: entry.lines?.length ? { lines: entry.lines, closedAt: entry.closedAt } : undefined,
    setUp: agent ? t => {
      t.startedBy = entry.startedBy ?? null;
      t.wasTerminals = keptTerminals(entry);
      resumeWhenReopened(t, agent);
    } : undefined,
    reopened: agent ? { agent: agent.kind, worktree: entry.worktree ?? null } : undefined,
  });
  // Its earlier output comes along.
  if (entry.earlier) send(PAGE.earlierMove, { from: entry.earlier, to: tab.id });
  forget({ ...entry, earlier: null });
  return tab;
}

/**
 * Its workspace, shown, if it still exists; else the one in front.
 * @param {string | null | undefined} wsId
 */
function showWorkspace(wsId) {
  const ws = (wsId ? wsById(wsId) : null) ?? ensureActiveWorkspace();
  if (ws.id !== state.activeId) switchWorkspace(ws.id);
  return ws;
}

/**
 * A conversation brought back in a new terminal, in its workspace and its shell (a server's), when the terminal it was
 * in is gone from Recently closed (the notification center's Open chat): it resumes as a reopened one does. Null when
 * that shell is gone: a server's conversation can't resume here.
 * @param {import('./agentsession.js').AgentSessionToResume} saved
 * @param {import('./inboxchat.js').ResumeWhere} where
 * @returns {Tab | null}
 */
export function resumeChat(saved, { wsId, name, profile }) {
  if (profile && !state.profiles.some(p => p.id === profile)) return null;
  const ws = showWorkspace(wsId);
  return newTab({ wsId: ws.id, profile: profile ?? undefined, name: name || null, setUp: t => resumeWhenReopened(t, saved) });
}

/** @param {HistoryEntry} entry */
function forget(entry) {
  send(PAGE.historyDelete, { id: entry.id });
  if (entry.earlier) send(PAGE.earlierDelete, { id: entry.earlier });
  history = history.filter(e => e.id !== entry.id);
  // The sidebar's Recently closed group lists them too (js/closedterminals.js).
  emit(EVENTS.history);
}

// ---- Events ----

input.addEventListener('input', () => {
  if (layer.hidden) return openPalette({ query: input.value });
  selected = 0;
  pause.typed();
});

/**
 * A key in the title bar's box before a search is open (Tab went there): Enter or the arrow down opens it, Esc leaves.
 * @param {KeyboardEvent} e
 */
function keyAtRest(e) {
  if (e.key === 'Enter' || e.key === 'ArrowDown') openPalette();
  else if (e.key === 'Escape') restoreFocus();
  else return;
  e.preventDefault();
}

/** The keys that act on the results: a search still waiting for a pause in typing runs before them. */
const ON_RESULTS = new Set(['ArrowDown', 'ArrowUp', 'Enter']);

input.addEventListener('keydown', e => {
  e.stopPropagation(); // keep app shortcuts out while typing
  if (e.isComposing) return; // Enter and Esc are the input method's: they take or drop the word being composed
  if (layer.hidden) return keyAtRest(e);
  if (ON_RESULTS.has(e.key)) pause.flush();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!results.length) return;
    selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
    markSelected();
    renderPreview();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    activate();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closePalette();
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const i = FILTERS.findIndex(([id]) => id === filter);
    filter = FILTERS[(i + (e.shiftKey ? -1 : 1) + FILTERS.length) % FILTERS.length][0];
    resetGroups();
    selected = 0;
    pause.runNow();
  }
});

filtersEl.addEventListener('mousedown', e => e.preventDefault()); // keep focus in the input
filtersEl.addEventListener('click', e => {
  if (targetOf(e).closest(`[${OWN_SWITCH}]`)) {
    showOwnConversations(!showsOwnConversations());
    pause.runNow();
    return;
  }
  const by = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${BY_BUTTON}]`));
  if (by) return showByMenu(by, () => { selected = 0; pause.runNow(); }, () => input.focus());
  const chip = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-filter]'));
  if (!chip) return;
  filter = /** @type {string} */ (chip.dataset.filter);
  resetGroups();
  selected = 0;
  pause.runNow();
});

/** Shows the row under the pointer in the preview. @param {MouseEvent} e */
function selectPressed(e) {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(RESULT_ROW));
  if (!row || Number(row.dataset.index) === selected) return;
  selected = Number(row.dataset.index);
  markSelected();
  renderPreview();
}

resultsEl.addEventListener('mousedown', e => e.preventDefault());
// A click shows the row in the preview; a double-click opens it, as Enter does.
resultsEl.addEventListener('click', e => (onGroupClick(e) ? run() : selectPressed(e)));
onJoinedChange(drawAgain);
onSidePick(() => {
  selected = 0;
  run();
  input.focus();
});
// A right-click on a file, folder or web address selects it, as a click does, and shows what can be done with it.
resultsEl.addEventListener('contextmenu', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(RESULT_ROW));
  const r = row ? results[Number(row.dataset.index)] : null;
  if (r?.kind !== KIND.files) return;
  e.preventDefault();
  selectPressed(e);
  const file = /** @type {import('./palettefiles.js').FileResult} */ (r);
  showMenu(fileMenu(file, closePalette), { x: e.clientX, y: e.clientY }, { refocus: () => input.focus() });
});
resultsEl.addEventListener('dblclick', e => {
  if (targetOf(e).closest(RESULT_ROW)) activate();
});

previewEl.addEventListener('mousedown', e => {
  if (targetOf(e).closest('button')) e.preventDefault();
});
previewEl.addEventListener('click', e => {
  const step = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-step]'))?.dataset.step;
  if (step) stepMatch(Number(step));
  const act = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-act]'))?.dataset.act;
  if (act === ACT.go) activate();
  else if (act === ACT.openFile && results[selected]?.kind === KIND.files) {
    closePalette();
    openFile(/** @type {import('./palettefiles.js').FileResult} */ (results[selected]));
  }
  else if (act === ACT.wrap) {
    toggleWrap();
    renderPreview();
    input.focus();
  }
  else if (act === ACT.copy && (results[selected]?.kind === KIND.ran || results[selected]?.kind === KIND.files || results[selected]?.kind === KIND.conversations)) {
    const r = results[selected];
    if (r.kind === KIND.files) copyFilePath(/** @type {import('./palettefiles.js').FileResult} */ (r));
    else systemClipboard().writeText(r.kind === KIND.ran ? r.entry.command : resumeCommand(/** @type {import('./paletteconversations.js').ConversationResult} */ (r)));
    input.focus();
  }
  else if (act === ACT.forget) {
    forget(/** @type {{ entry: HistoryEntry }} */ (results[selected]).entry); // a closed terminal, or one in Go to
    run();
    input.focus();
  }
});

layer.addEventListener('mousedown', e => {
  if (e.target === layer) closePalette();
});
searchShade.addEventListener('mousedown', closePalette);
searchBox.addEventListener('click', () => {
  if (layer.hidden) openPalette();
});
// Under the title bar, a press elsewhere in the bar closes it too, and does what it does there.
// Joined to the tiles, their empty room and the list of groups are the search's own: the keyboard stays in the box.
for (const place of [byId(TITLEBAR_ID), formIcon]) place.addEventListener('mousedown', e => {
  if (!searchesInBar() || searchBox.contains(targetOf(e))) return;
  if (place !== formIcon && joinedToTiles() && (targetOf(e).closest(SEARCH_SIDE) || !targetOf(e).closest(BAR_BUTTON))) e.preventDefault();
  else closePalette();
}, true);

// A click in it takes the focus from the search box: it goes back, so the arrows, Enter and typing go on working. Not
// with text selected in the preview, which is there to be copied.
layer.addEventListener('click', () => {
  if (!layer.hidden && (document.getSelection()?.isCollapsed ?? true)) input.focus();
});

/** An open dialog (js/dialogs.js): it's on the page only while it's open. */
const OPEN_DIALOG = '.modal-layer > .dialog';

// Esc closes it wherever the focus is: in its preview, nowhere, or in a terminal that took it meanwhile (so the Esc
// doesn't stop an agent there). A menu or a dialog open over it has its own Esc.
window.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.isComposing || layer.hidden || anyOpen() || document.querySelectorAll(OPEN_DIALOG).length) return;
  const dialog = targetOf(e).closest?.('.modal-layer');
  if (dialog && dialog !== layer) return;
  e.preventDefault();
  e.stopPropagation();
  closePalette();
}, true);
