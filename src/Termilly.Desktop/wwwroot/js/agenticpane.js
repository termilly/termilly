// @ts-check
// A workspace in Agentic is a balloon in the sidebar (research/mockups/agentic-balloon-history): its name, what its
// chat does, the sub terminals that chat started (js/agenticsubs.js), the time line (js/agentictimeline.js) and its
// agent. Only the workspace in front is open; the others are a line each, with their question when they have one. What
// it shows is ticked in its menu (js/agenticshows.js). The looks are css/agenticballoon.css.

import { state, emit, tabsOf, counted, runningAgent, EVENTS } from './store.js';
import { escapeHtml, cssColor, tabBadgeHtml, formatTime, formatWhen, BADGE_SIZE, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { focusTab } from './panes.js';
import { AGENT_STATE } from './constants.js';
import { agentKind } from './agentkinds.js';
import { startedFamilies, familyInFront, frontOf } from './focusviewrules.js';
import { listActivityOf } from './listactivity.js';
import { terminalsOf } from './closedorigin.js';
import { menuOf, pick, isCompact, chatPrompts, promptsIn, scrollToPrompt } from './compact.js';
import { menuKey } from './compactcard.js';
import { choicesHtml, openSent } from './sentlines.js';
import { branchName } from './gitstatus.js';
import { placeOf } from './worktreeplace.js';
import { conversationIn, stepsOf } from './workspacenews.js';
import { STANDS } from './agenticrules.js';
import { ATTR, isOpen, setFold, foldAttributes } from './agenticparts.js';
import { PART, shows } from './agenticshows.js';
import { lookAgain } from './agenticread.js';
import { subsHtml, closedSubsHtml, standOf, doingNow, needsTitle, subOf, STAND_LABEL } from './agenticsubs.js';
import { timeLineHtml, setTimeLineBy } from './agentictimeline.js';

/** @typedef {import('./agenticrules.js').News} News */
/** @typedef {import('./agenticparts.js').Shown} Shown */
/** A terminal's row as the list draws it, with what's folded under it. @typedef {(tab: Tab, folded: Tab[]) => string} RowHtml */
/**
 * What the sidebar knows of a workspace: whether it's in front, its keys, how many of its team runs wait for the user,
 * and, drawn as the list draws them, a terminal and what isn't one (its Git, To do and Notepad pages, its team runs).
 * @typedef {{ front: boolean, keys: string, waiting: number, rowHtml: RowHtml, rest: () => string }} Look
 */

/** The fold of every question, and how many show before "more". */
const ASKS_ALL = 'asks:all';
const ASKS_SHOWN = 3;

// ---- What needs the user ----

/** What one that needs the user asks, with the buttons that answer it there. @param {Tab} tab */
function askHtml(tab) {
  const menu = menuOf(tab);
  const says = menu?.title ?? (tab.agent?.state === AGENT_STATE.error ? tab.agent.message : listActivityOf(tab)?.title) ?? '';
  const choices = menu ? choicesHtml(menu, ATTR.pick) : '';
  return `<div class="ag-ask" data-of="${escapeHtml(tab.id)}" data-asked="${menu ? escapeHtml(menuKey(menu)) : ''}"><b>${escapeHtml(needsTitle(tab))}</b>${says ? `<span>${escapeHtml(says)}</span>` : ''}`
    + `<span class="ag-acts">${choices || `<button class="btn small" ${ATTR.go}="${escapeHtml(tab.id)}">Look inside</button>`}</span></div>`;
}

/** @param {Workspace} ws @param {Tab[]} asking */
function asksHtml(ws, asking) {
  const cut = asking.length > ASKS_SHOWN && !isOpen({ ws }, ASKS_ALL);
  return asking.slice(0, cut ? ASKS_SHOWN : asking.length).map(askHtml).join('')
    + (cut ? `<button class="ag-fold" ${foldAttributes(ASKS_ALL, false)}>${asking.length - ASKS_SHOWN} more</button>` : '');
}

// ---- What happened ----

/**
 * The news noted of a chat and what it started, also by the terminals they were before they were reopened, and from the
 * workspace one was moved from.
 * @param {Tab} chat @param {Tab[]} kids @returns {News[]}
 */
function notedOf(chat, kids) {
  const own = new Set(terminalsOf(chat)), nowIn = new Map([chat, ...kids].flatMap(t => terminalsOf(t).map(id => [id, t.id])));
  return state.workspaces.flatMap(w => w.news ?? []).filter(one => own.has(one.chat) || nowIn.has(one.tab)).map(one => ({ ...one, tab: nowIn.get(one.tab) ?? one.tab }));
}

// ---- The balloon ----

/** @param {Workspace} ws @param {Tab | undefined} chat */
function placeHtml(ws, chat) {
  const place = chat ? placeOf(chat) : null, branch = place?.branch ?? branchName(place?.repo), files = place?.repo?.changed ?? 0;
  return (branch && shows(ws, PART.branch) ? `<div class="ag-fact">${ICONS.git}<span>${escapeHtml(branch)}</span></div>` : '')
    + (place?.repo && shows(ws, PART.files) ? `<div class="ag-fact">${files ? counted(files, 'changed file') : 'No changes'}</div>` : '');
}

/** What's open under its name. @param {Workspace} ws @param {ReturnType<typeof startedFamilies<Tab>>} families @param {Look} look */
function insideHtml(ws, families, look) {
  const front = frontOf(families, ws.focusId), chat = front?.tab, kids = front?.children ?? [];
  if (!chat) return look.rest();
  const news = notedOf(chat, kids);
  /** @type {Shown} */
  const shown = { ws, chat, news };
  const now = shows(ws, PART.now) ? doingNow(chat) : '';
  return (now ? `<div class="ag-now">${escapeHtml(now)}</div>` : '')
    + (shows(ws, PART.subs) ? subsHtml(shown, kids) : '')
    + (shows(ws, PART.closed) ? closedSubsHtml(shown, kids) : '')
    // The prompts and commits in it are read from the agents' files, so only once it's open.
    + (shows(ws, PART.line) ? timeLineHtml(shown, () => [...news, ...[chat, ...kids].flatMap(stepsOf)]) : '')
    // More chats than one stay in reach.
    + families.filter(f => f.tab.id !== chat.id).map(f => look.rowHtml(f.tab, f.children)).join('')
    + look.rest() + placeHtml(ws, chat);
}

/** Its agent, or its shell. @param {Tab} tab */
const agentName = tab => { const kind = runningAgent(tab); return kind ? agentKind(kind).name : state.profiles.find(p => p.id === tab.profile)?.name ?? ''; };

/** @param {string} stand */
const standHtml = stand => `<small class="${stand}">${STAND_LABEL[stand]}</small>`;

/** The chat's agent and how it stands; a click goes to the chat. @param {Tab} chat @param {string} stand */
const footHtml = (chat, stand) => `<button class="ag-foot" data-tab="${escapeHtml(chat.id)}">${tabBadgeHtml(chat, BADGE_SIZE.tiny)}<span>${escapeHtml(agentName(chat))}</span>${standHtml(stand)}</button>`;

/** When something last happened in it. @param {Workspace} ws */
function lastHtml(ws) {
  const at = Math.max(0, ...(ws.news ?? []).map(one => one.at), ...tabsOf(ws).map(tab => tab.agent?.at ?? 0));
  return at ? `<time title="${escapeHtml(formatWhen(at))}">${escapeHtml(formatTime(at))}</time>` : '';
}

/** @param {Workspace} ws @param {Look} look @param {string} end */
const nameHtml = (ws, { keys }, end) => `<div class="ag-name" data-ws="${escapeHtml(ws.id)}" role="button" tabindex="-1" draggable="true"${keys ? ` title="${keys}"` : ''}>`
  + `${shows(ws, PART.icon) ? `<span class="ag-ws-icon" style="--ws-color:${cssColor(ws.color)}">${ICONS.workspaces}</span>` : ''}<span class="ws-name">${escapeHtml(ws.name)}</span>${end}`
  + `<button class="ag-menu" ${ATTR.menu}="${escapeHtml(ws.id)}" title="More" aria-haspopup="menu" tabindex="-1">${ICONS.more}</button></div>`;

/**
 * A workspace's balloon.
 * @param {Workspace} ws
 * @param {Look} look
 */
export function balloonHtml(ws, look) {
  const tabs = tabsOf(ws), families = startedFamilies(tabs), chat = frontOf(families, ws.focusId)?.tab;
  const stands = new Map(tabs.map(tab => [tab, standOf(tab)])), all = new Set(stands.values());
  const stand = look.waiting || all.has(STANDS.needs) ? STANDS.needs : all.has(STANDS.working) ? STANDS.working : STANDS.idle;
  // The open one's chat asks in the chat itself.
  const asking = tabs.filter(tab => stands.get(tab) === STANDS.needs && !(look.front && tab === chat));
  const end = look.front ? (shows(ws, PART.last) ? lastHtml(ws) : '') : (chat ? tabBadgeHtml(chat, BADGE_SIZE.tiny) : '') + (stand === STANDS.idle ? '' : standHtml(stand));
  const cls = `${look.front ? ' front' : ' small'}${stand === STANDS.needs ? ' asks' : ''}${shows(ws, PART.times) ? ' times' : ''}`;
  return `<div class="ws-item ag-item" data-ws="${escapeHtml(ws.id)}"><div class="balloon${cls}">${nameHtml(ws, look, end)}${asksHtml(ws, asking)}`
    + `${look.front ? `<div class="ag-in">${insideHtml(ws, families, look)}</div>${chat ? footHtml(chat, stand) : ''}` : ''}</div></div>`;
}

// ---- Clicks ----

/** Goes to a terminal, its chat at the prompt that was answered then. @param {Tab} tab @param {number} at */
function goTo(tab, at) {
  focusTab(tab);
  const feed = tab.compact?.el?.querySelector('.cv-feed');
  if (!at || !feed || !isCompact(tab)) return;
  const prompt = chatPrompts(tab).findLast(p => Number(p.line.at) <= at);
  if (prompt) requestAnimationFrame(() => scrollToPrompt(/** @type {HTMLElement} */ (feed), promptsIn(/** @type {HTMLElement} */ (feed))[prompt.at]));
}

/** @param {HTMLElement} el what goes somewhere @param {Workspace} ws */
function go(el, ws) {
  const id = el.getAttribute(ATTR.go) ?? '', tab = state.tabs.get(id);
  if (tab) return goTo(tab, Number(el.dataset.at ?? 0));
  const chat = familyInFront(tabsOf(ws), ws.focusId)?.tab, sent = chat?.sentPrompts?.find(s => s.id === id);
  if (chat && sent) openSent(chat, sent, undefined);
}

/** Opens what a click is on, or folds it. @param {Workspace} ws @param {HTMLElement} fold */
function toggleFold(ws, fold) {
  const key = fold.getAttribute(ATTR.fold) ?? '', open = fold.getAttribute('aria-expanded') !== String(true);
  const tab = open ? state.tabs.get(subOf(key) ?? '') : undefined, talk = tab ? conversationIn(tab) : null;
  if (talk) lookAgain({ ...talk, repo: null });
  setFold(ws.id, key, open);
}

/**
 * A click on what a balloon draws; true when it was. The rest is the list's: the name goes to the workspace, the agent
 * at the bottom to the chat, Reopen opens a closed terminal again.
 * @param {MouseEvent} e
 * @param {{ render: () => void, menu: (ws: Workspace, button: HTMLElement) => void }} list draws the list again, opens a balloon's menu
 */
export function onAgenticClick(e, { render, menu }) {
  const target = targetOf(e);
  const at = (/** @type {string} */ attr) => /** @type {HTMLElement | null} */ (target.closest(`[${attr}]`));
  const ws = state.workspaces.find(w => w.id === /** @type {HTMLElement | null} */ (target.closest('[data-ws]'))?.dataset.ws);
  if (!ws || !target.closest('.balloon')) return false;
  const choice = at(ATTR.pick), goes = at(ATTR.go), changes = at(ATTR.changes), fold = at(ATTR.fold), by = at(ATTR.by), more = at(ATTR.menu);
  if (choice) {
    const ask = /** @type {HTMLElement} */ (choice.closest('.ag-ask')), tab = state.tabs.get(ask.dataset.of ?? '');
    if (tab) pick(tab, choice.getAttribute(ATTR.pick) ?? '', ask.dataset.asked ?? '');
  } else if (goes) go(goes, ws);
  else if (changes) emit(EVENTS.openGit, { folder: state.tabs.get(changes.getAttribute(ATTR.changes) ?? '')?.worktree?.path });
  else if (by) setTimeLineBy(by.getAttribute(ATTR.by));
  else if (more) menu(ws, more);
  else if (fold) {
    toggleFold(ws, fold);
    render();
  } else return false;
  return true;
}
