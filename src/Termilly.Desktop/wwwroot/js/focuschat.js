// @ts-check
// A chat in Focus (research/mockups/focus-chat, D): in the middle of the page, as wide as Settings say, with the user's
// prompts at its left, and at its right the terminals of its family and the files its agent changed. The lists take only
// free room: with too little of it they go, and the strip over the chat (js/focuslayer.js) is back. A new chat's prompt
// box is in the middle, under the workspace's name. The looks are css/focuschat.css's.

import { state, on, emit, tabsOf, wsById, tabTitle, activityOf, EVENTS, ACTIVITY } from './store.js';
import { escapeHtml, tabBadgeHtml, activityHtml } from './ui.js';
import { patchHtml } from './patchdom.js';
import { find, targetOf, BORDER_BOX } from './dom.js';
import { isCompact, promptsIn, scrollToPrompt } from './compact.js';
import { ownPrompts } from './chatprompts.js';
import { clockOf } from './compactlines.js';
import { typedByTermilly } from './typedbytermilly.js';
import { withoutTasksNote } from './todomention.js';
import { withoutMergedNote } from './nextpromptrules.js';
import { changeWhat, LIST_LIMIT } from './changes.js';
import { showChange } from './preview.js';
import { subHtml } from './emptyworkspace.js';
import { isFocusView } from './workspaceview.js';
import { focusRoom, FOCUS_TAB } from './focuslayer.js';
import { familyOf, shownInFocus } from './focusviewrules.js';
import { chatWidth, listsFit, promptAt, familyLists } from './focuschatrules.js';

/** A workspace whose shown terminal is a chat, and one with lists beside it. */
const ON_PAGE = 'on-page';
const WITH_LISTS = 'with-lists';
const WIDTH_VAR = '--focus-col';
const FEED = '.cv-feed';
const COMPOSER = '.cv-composer';
/** The prompt box's height, which the feed's lines go under (css/focuschat.css). */
const FOOT_VAR = '--cv-foot';
/** What's right over the prompt box: the place its suggestions open from. */
const PICKS_PLACE = '.cv-picks-place';
/** The prompt the feed is at. */
const READING = 'reading';
/** What a row does: goes to a prompt (its place among the feed's), or shows a file's change (its place in the list) or all. */
const PROMPT = 'data-beside-prompt';
const FILE = 'data-beside-file';
const ALL_FILES = 'data-beside-all';
/** A long prompt's tooltip ends here. */
const TITLE_CHARS = 400;

/**
 * What stands beside a chat, and what it shows now.
 * @typedef {{ feed: HTMLElement, head: HTMLElement, left: HTMLElement, right: HTMLElement, drawn: Map<HTMLElement, string>,
 *   prompts: import('./chatprompts.js').OwnPrompt[], at: number, frame: number, width: number }} Beside
 */
/** @type {WeakMap<Tab, Beside>} */
const besides = new WeakMap();

/** @param {string} heading @param {string[]} rows */
const listHtml = (heading, rows) => (rows.length ? `<p class="ew-cap">${heading}</p>${rows.join('')}` : '');
/** @param {string} name */
const nameHtml = name => `<span class="beside-name">${escapeHtml(name)}</span>`;

/** @param {Beside} beside */
function promptsHtml(beside) {
  return listHtml('Your prompts', beside.prompts.map(({ line, at }, i) => {
    const text = withoutMergedNote(withoutTasksNote(line.text));
    return `<button class="beside-row${i === beside.at ? ` ${READING}` : ''}" ${PROMPT}="${at}" title="${escapeHtml(text.slice(0, TITLE_CHARS))}">${nameHtml(text.replace(/\s+/g, ' ').trim())}`
      + `${line.at == null ? '' : `<small>${escapeHtml(clockOf(line.at))}</small>`}</button>`;
  }));
}

/** @param {Tab} tab */
function terminalHtml(tab) {
  const activity = activityOf(tab);
  return `<button class="beside-row${activity?.kind === ACTIVITY.needs ? ' needs' : ''}" ${FOCUS_TAB}="${escapeHtml(tab.id)}" title="${escapeHtml(tabTitle(tab))}">`
    + `${tabBadgeHtml(tab)}${nameHtml(tabTitle(tab))}${tab.attention ? '<span class="attn"></span>' : ''}${activityHtml(activity)}</button>`;
}

/** A changed file's lines added and removed, only the counts there are; else what kind of change it is. @param {import('./changes.js').ChangedFile} file */
function countsHtml(file) {
  const counts = [file.added && `<span class="cv-add">+${file.added}</span>`, file.removed && `<span class="cv-del">-${file.removed}</span>`].filter(Boolean);
  return counts.length ? counts.join(' ') : changeWhat(file);
}

/** The files its agent changed, newest first, as the list on its header has them (js/changes.js). @param {Tab} tab */
function filesHtml(tab) {
  /** @type {import('./changes.js').ChangedFile[]} */
  const files = state.settings.changes.enabled ? tab.changes ?? [] : [];
  const rows = files.slice(0, LIST_LIMIT).map((file, i) => `<button class="beside-row" ${FILE}="${i}" title="${escapeHtml(file.path)}">`
    + `${nameHtml(file.display.split(/[\\/]/).at(-1) ?? '')}<small>${countsHtml(file)}</small></button>`);
  if (files.length > LIST_LIMIT) rows.push(`<button class="beside-row" ${ALL_FILES}>${nameHtml(`Show all ${files.length} files`)}</button>`);
  return listHtml('Changed files', rows);
}

/** @param {Workspace} ws @param {Tab} tab */
const rightHtml = (ws, tab) => familyLists(familyOf(tabsOf(ws), tab.id), tab.id).map(list => listHtml(list.heading, list.tabs.map(terminalHtml))).join('') + filesHtml(tab);

/** Draws one of the parts when it changed; true when it did. @param {Beside} beside @param {HTMLElement} el @param {string} html */
function drawPart(beside, el, html) {
  if (beside.drawn.get(el) === html) return false;
  beside.drawn.set(el, html);
  patchHtml(el, html);
  return true;
}

/** @param {Tab} tab @param {Element} target what was clicked */
function onClick(tab, target) {
  const row = target.closest('button');
  const beside = besides.get(tab);
  if (!row || !beside) return;
  if (row.hasAttribute(PROMPT)) scrollToPrompt(beside.feed, promptsIn(beside.feed)[Number(row.getAttribute(PROMPT))]);
  else if (row.hasAttribute(ALL_FILES)) emit(EVENTS.openAgentChanges, { tab });
  else if (row.hasAttribute(FILE)) {
    const file = tab.changes?.[Number(row.getAttribute(FILE))];
    if (file) showChange(tab, file.path);
  }
}

/** Keeps its prompt box's height on the chat's view. @param {HTMLElement} chat */
function watchFoot(chat) {
  const composer = find(chat, COMPOSER);
  new ResizeObserver(() => {
    // Hidden, it has none: it's told of again when it shows.
    if (composer.offsetHeight) chat.style.setProperty(FOOT_VAR, `${composer.offsetHeight}px`);
  }).observe(composer, { box: BORDER_BOX });
}

/** @param {Tab} tab @param {HTMLElement} chat its view */
function build(tab, chat) {
  const doc = chat.ownerDocument, body = /** @type {TabView} */ (tab.view).body;
  const [head, left, right] = ['focus-new', 'focus-beside left', 'focus-beside right'].map(name => Object.assign(doc.createElement('div'), { className: name }));
  /** @type {Beside} */
  const beside = { feed: find(chat, FEED), head, left, right, drawn: new Map(), prompts: [], at: -1, frame: 0, width: 0 };
  chat.insertBefore(head, find(chat, PICKS_PLACE));
  for (const list of [left, right]) {
    // The keyboard stays in the prompt box. A click on a terminal is js/focusstrip.js's, as in the strip.
    list.addEventListener('mousedown', e => e.preventDefault());
    list.addEventListener('click', e => onClick(tab, targetOf(e)));
    body.append(list);
  }
  beside.feed.addEventListener('scroll', () => followFeed(tab), { passive: true });
  watchFoot(chat);
  besides.set(tab, beside);
  return beside;
}

/**
 * Marks the prompt the feed is at, on the next frame: a scroll tells of itself many times. Not at each redraw while an
 * agent works: new lines come under what's read, and at the feed's end they scroll it.
 * @param {Tab} tab
 */
function followFeed(tab) {
  const beside = besides.get(tab);
  if (!beside || beside.frame || !hasLists(tab)) return;
  beside.frame = requestAnimationFrame(() => {
    beside.frame = 0;
    if (!hasLists(tab)) return;
    /** @type {ArrayLike<Element> | null} */
    let drawn = null;
    const at = promptAt(beside.prompts.length, i => {
      drawn ??= promptsIn(beside.feed);
      return (drawn[beside.prompts[i].at]?.getBoundingClientRect().top ?? 0) - beside.feed.getBoundingClientRect().top;
    }, beside.feed);
    if (at === beside.at) return;
    beside.at = at;
    drawPrompts(beside);
  });
}

/**
 * Whether they're the prompts listed already: while an agent works its chat is drawn several times a second.
 * @param {import('./chatprompts.js').OwnPrompt[]} a
 * @param {import('./chatprompts.js').OwnPrompt[]} b
 */
const samePrompts = (a, b) => a.length === b.length && a.every((prompt, i) => prompt.line === b[i].line && prompt.at === b[i].at);

/** The user's prompts, with the one the feed is at in sight. @param {Beside} beside */
function drawPrompts(beside) {
  if (drawPart(beside, beside.left, promptsHtml(beside))) beside.left.querySelector(`.${READING}`)?.scrollIntoView({ block: 'nearest' });
}

/** The chat a workspace in Focus shows, if that's what it shows. @param {Workspace} ws */
function chatOf(ws) {
  const tab = shownInFocus(tabsOf(ws), ws.focusId);
  return tab?.compact?.el && isCompact(tab) ? { tab, chat: tab.compact.el } : null;
}

/** Whether the lists show beside this terminal's chat. @param {Tab} tab */
function hasLists(tab) {
  const ws = wsById(tab.wsId);
  return !!ws && isFocusView(ws) && chatOf(ws)?.tab === tab && !!focusRoom(ws)?.el.classList.contains(WITH_LISTS);
}

/** Draws what a workspace in Focus has around its chat. @param {Workspace | null | undefined} ws */
function draw(ws) {
  const room = ws && isFocusView(ws) ? focusRoom(ws) : null;
  if (!ws || !room) return;
  const shown = chatOf(ws);
  // The terminal open under the chat covers where they'd stand: the strip is back.
  const lists = !!shown && !!shown.tab.compact?.lines.length && !shown.tab.compact.drawer && listsFit(room.width, state.settings.interface.focusChatWidth);
  room.el.classList.toggle(ON_PAGE, !!shown);
  room.el.classList.toggle(WITH_LISTS, lists);
  if (!shown) return;
  const { tab, chat } = shown;
  const beside = besides.get(tab) ?? build(tab, chat);
  if (tab.compact?.fresh) drawPart(beside, beside.head, `<h3 class="ew-title">${escapeHtml(ws.name)}</h3><div class="ew-sub">${subHtml(ws)}</div>`);
  if (!lists) {
    // Shown again, they find the feed somewhere else.
    beside.width = 0;
    return;
  }
  const prompts = ownPrompts(tab.compact?.lines ?? [], text => typedByTermilly(tab, text));
  if (!samePrompts(beside.prompts, prompts)) {
    beside.prompts = prompts;
    drawPrompts(beside);
    followFeed(tab);
  }
  drawPart(beside, beside.right, rightHtml(ws, tab));
  // Just shown, or at another width, where the feed's lines wrap elsewhere.
  if (beside.width !== room.width) {
    beside.width = room.width;
    followFeed(tab);
  }
}

/** @param {Tab} tab */
const drawFor = tab => draw(wsById(tab.wsId));
const drawAll = () => { for (const ws of state.workspaces) draw(ws); };
const setWidth = () => document.body.style.setProperty(WIDTH_VAR, `${chatWidth(state.settings.interface.focusChatWidth)}px`);

for (const event of [EVENTS.chatDrawn, EVENTS.tab, EVENTS.changes]) on(event, drawFor);
on(EVENTS.focusShown, draw);
// The workspace's name, its folder and its branch, over a new chat.
for (const event of [EVENTS.workspaces, EVENTS.gitChanged]) on(event, drawAll);
on(EVENTS.settings, () => {
  setWidth();
  drawAll();
});
setWidth();
