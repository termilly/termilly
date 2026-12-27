// @ts-check
// A chat in Focus (research/mockups/focus-chat, D): in the middle of the page, as wide as Settings say, with what Settings
// say at its left and right (js/focussides.js). The lists take only free room: with too little of it they go, and the
// strip over the chat (js/focuslayer.js) is back. A new chat's prompt box is in the middle, under the workspace's name.
// The looks are css/focuschat.css's.

import { state, on, tabsOf, wsById, EVENTS } from './store.js';
import { escapeHtml } from './ui.js';
import { patchHtml } from './patchdom.js';
import { find, targetOf, BORDER_BOX, POINTER_ENTER } from './dom.js';
import { isCompact, howDrawn, promptsIn, scrollToPrompt, scrollToPart } from './compact.js';
import { shownLines } from './compactshown.js';
import { ownPrompts } from './chatprompts.js';
import { partsOf } from './chatparts.js';
import { typedByTermilly } from './typedbytermilly.js';
import { subHtml } from './emptyworkspace.js';
import { isFocusView } from './workspaceview.js';
import { focusRoom } from './focuslayer.js';
import { familyOf, shownInFocus } from './focusviewrules.js';
import { chatWidth, sidesShown, promptAt } from './focuschatrules.js';
import { contentsHtml, marksHtml, progressHtml, quietHtml, openBeside, PROMPT, PART, READING } from './focussides.js';
import { COMPACT_KIND, SETTING_VALUES } from './constants.js';

const { focusChatSides } = SETTING_VALUES;
/** A workspace whose shown terminal is a chat, one with a list at both sides of it, and one with marks at its left. */
const ON_PAGE = 'on-page';
const WITH_LISTS = 'with-lists';
const WITH_MARKS = 'with-marks';
/** The left side's class while it's the marks. */
const EDGES = 'edges';
const WIDTH_VAR = '--focus-col';
const FEED = '.cv-feed';
const COMPOSER = '.cv-composer';
/** The prompt box's height, which the feed's lines go under (css/focuschat.css). */
const FOOT_VAR = '--cv-foot';
/** What's right over the prompt box: the place its suggestions open from. */
const PICKS_PLACE = '.cv-picks-place';
const INPUT = '.cv-input';

/**
 * What stands beside a chat, and what it shows now.
 * @typedef {{ feed: HTMLElement, head: HTMLElement, left: HTMLElement, right: HTMLElement, drawn: Map<HTMLElement, string>,
 *   prompts: import('./chatprompts.js').OwnPrompt[], parts: import('./chatparts.js').ChatPart[], at: number, frame: number, width: number }} Beside
 */
/** @type {WeakMap<Tab, Beside>} */
const besides = new WeakMap();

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
  const at = Number(row.getAttribute(PROMPT)), part = row.getAttribute(PART);
  if (part !== null) scrollToPart(beside.feed, promptsIn(beside.feed)[beside.prompts[beside.at]?.at], beside.parts[Number(part)]);
  else if (row.hasAttribute(PROMPT)) scrollToPrompt(beside.feed, promptsIn(beside.feed)[at]);
  else openBeside(tab, row);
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
  const beside = { feed: find(chat, FEED), head, left, right, drawn: new Map(), prompts: [], parts: [], at: -1, frame: 0, width: 0 };
  chat.insertBefore(head, find(chat, PICKS_PLACE));
  for (const list of [left, right]) {
    // The keyboard stays in the prompt box. A click on a terminal is js/focusstrip.js's, as in the strip.
    list.addEventListener('mousedown', e => e.preventDefault());
    list.addEventListener('click', e => onClick(tab, targetOf(e)));
    // Reached with Tab, a row keeps the keyboard: the chat's view gives the prompt box what comes to its terminal.
    list.addEventListener('focusin', e => e.stopPropagation());
    body.append(list);
  }
  // The marks' list opens at the prompt being read, and Esc goes from it back to the prompt box.
  for (const opens of [POINTER_ENTER, 'focusin']) left.addEventListener(opens, () => showReading(beside));
  left.addEventListener('keydown', e => { if (e.key === 'Escape') find(chat, INPUT).focus(); });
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
  if (!beside || beside.frame || !hasPrompts(tab)) return;
  beside.frame = requestAnimationFrame(() => {
    beside.frame = 0;
    if (!hasPrompts(tab)) return;
    /** @type {ArrayLike<Element> | null} */
    let drawn = null;
    const at = promptAt(beside.prompts.length, i => {
      drawn ??= promptsIn(beside.feed);
      return (drawn[beside.prompts[i].at]?.getBoundingClientRect().top ?? 0) - beside.feed.getBoundingClientRect().top;
    }, beside.feed);
    if (at === beside.at) return;
    beside.at = at;
    beside.parts = partsRead(tab, beside);
    drawPrompts(beside);
  });
}

/**
 * Whether they're the prompts listed already: while an agent works its chat is drawn several times a second.
 * @param {import('./chatprompts.js').OwnPrompt[]} a
 * @param {import('./chatprompts.js').OwnPrompt[]} b
 */
const samePrompts = (a, b) => a.length === b.length && a.every((prompt, i) => prompt.line === b[i].line && prompt.at === b[i].at);

const sides = () => state.settings.interface.focusChatSides;

/**
 * The parts of the answer to the prompt the feed is at, of the replies its view shows. The marks have none.
 * @param {Tab} tab
 * @param {Beside} beside
 */
function partsRead(tab, beside) {
  const lines = tab.compact?.lines ?? [], prompt = beside.prompts[beside.at]?.line;
  if (!prompt || sides() !== focusChatSides.contents) return [];
  const from = lines.indexOf(prompt), next = lines.findIndex((line, i) => i > from && line.kind === COMPACT_KIND.prompt);
  const turn = lines.slice(from, next < 0 ? undefined : next), how = howDrawn(tab);
  const shown = shownLines(turn, { ...how, live: how.live && next < 0 });
  return partsOf(turn.filter(line => line.kind === COMPACT_KIND.reply && (!shown || shown.has(line))));
}

/** Brings the prompt being read into sight in its list, without scrolling anything else. @param {Beside} beside */
const showReading = beside => beside.left.querySelector(`[${PROMPT}].${READING}`)?.scrollIntoView({ block: 'nearest' });

/** The user's prompts, with the one the feed is at in sight. @param {Beside} beside */
function drawPrompts(beside) {
  const edges = sides() === focusChatSides.edges;
  beside.left.classList.toggle(EDGES, edges);
  if (drawPart(beside, beside.left, edges ? marksHtml(beside.prompts, beside.at) : contentsHtml(beside.prompts, beside.at, beside.parts))) showReading(beside);
}

/** The chat a workspace in Focus shows, if that's what it shows. @param {Workspace} ws */
function chatOf(ws) {
  const tab = shownInFocus(tabsOf(ws), ws.focusId);
  return tab?.compact?.el && isCompact(tab) ? { tab, chat: tab.compact.el } : null;
}

/** Whether the prompts show beside this terminal's chat, as a list or as marks. @param {Tab} tab */
function hasPrompts(tab) {
  const ws = wsById(tab.wsId);
  const shows = ws && isFocusView(ws) && chatOf(ws)?.tab === tab ? focusRoom(ws)?.el.classList : null;
  return !!shows && (shows.contains(WITH_LISTS) || shows.contains(WITH_MARKS));
}

/** What a workspace has room for beside the chat it shows. @param {Tab | undefined} tab @param {number} width */
function sidesOf(tab, width) {
  // The terminal open under the chat covers where they'd stand: the strip is back.
  const chat = tab?.compact?.lines.length && !tab.compact.drawer;
  return chat ? sidesShown(width, state.settings.interface) : { left: false, right: false };
}

/** Draws what a workspace in Focus has around its chat. @param {Workspace | null | undefined} ws */
function draw(ws) {
  const room = ws && isFocusView(ws) ? focusRoom(ws) : null;
  if (!ws || !room) return;
  const shown = chatOf(ws);
  const { left, right } = sidesOf(shown?.tab, room.width);
  room.el.classList.toggle(ON_PAGE, !!shown);
  room.el.classList.toggle(WITH_LISTS, right);
  room.el.classList.toggle(WITH_MARKS, left && sides() === focusChatSides.edges);
  if (!shown) return;
  const { tab, chat } = shown;
  const beside = besides.get(tab) ?? build(tab, chat);
  if (tab.compact?.fresh) drawPart(beside, beside.head, `<h3 class="ew-title">${escapeHtml(ws.name)}</h3><div class="ew-sub">${subHtml(ws)}</div>`);
  if (!left) {
    // Shown again, they find the feed somewhere else.
    beside.width = 0;
    return;
  }
  const prompts = ownPrompts(tab.compact?.lines ?? [], text => typedByTermilly(tab, text));
  if (!samePrompts(beside.prompts, prompts)) {
    beside.prompts = prompts;
    followFeed(tab);
  }
  beside.parts = partsRead(tab, beside);
  drawPrompts(beside);
  if (right) drawPart(beside, beside.right, (sides() === focusChatSides.edges ? quietHtml : progressHtml)(tab, familyOf(tabsOf(ws), tab.id)));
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
// The workspace's name, its folder and its branch, over a new chat; the branch and its pull request, beside one.
for (const event of [EVENTS.workspaces, EVENTS.gitChanged, EVENTS.sidebar]) on(event, drawAll);
on(EVENTS.settings, () => {
  setWidth();
  drawAll();
});
setWidth();
