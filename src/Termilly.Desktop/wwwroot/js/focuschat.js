// @ts-check
// A chat in Focus (research/mockups/focus-chat, D): in the middle of the page, as wide as Settings say, with what the user
// has at its left and right (js/focussideitems.js). The sides take only free room: with too little of it they go, and the
// strip over the chat (js/focuslayer.js) is back. A new chat's prompt box is in the middle, under the workspace's name.
// The looks are css/focuschat.css's.

import { state, on, tabsOf, wsById, EVENTS } from './store.js';
import { escapeHtml } from './ui.js';
import { patchHtml } from './patchdom.js';
import { onHost } from './host.js';
import { HOST } from './protocol.js';
import { find, targetOf, BORDER_BOX, POINTER_ENTER } from './dom.js';
import { hasCodeBeside } from './chatcode.js';
import { SENT_ASKS, isCompact, howDrawn, promptsIn, scrollToPrompt, scrollToPart } from './compact.js';
import { shownLines } from './compactshown.js';
import { ownPrompts } from './chatprompts.js';
import { partsOf } from './chatparts.js';
import { typedByTermilly } from './typedbytermilly.js';
import { subHtml } from './emptyworkspace.js';
import { isFocusView, isAgenticView } from './workspaceview.js';
import { familyOf, shownInFocus } from './focusviewrules.js';
import { chatWidth, sidesShown, promptAt } from './focuschatrules.js';
import { marksHtml, openBeside, PROMPT, PART, READING } from './focussides.js';
import { clickMore } from './focussidesmore.js';
import { sideHtml, itemHtml, ITEM, SECTION, MENU, ADD } from './focussideitems.js';
import { openItemMenu, openAddMenu } from './focussidesmenu.js';
import { passWheel } from './wheelpass.js';
import { wireSidesDrag, pressSide } from './focussidesdrag.js';
import { pinsHtml, liveBeside } from './pinnedprompts.js';
import { clickPin, hasPin, openPinMenu, wirePins } from './pinnedpromptswire.js';
import { COUNT_MS, writeTimes } from './sincetimes.js';
import { chatSides, setChatSides } from './focussidelayout.js';
import { CHAT_SIDE, SIDE_ITEM, FORM, sideOf, formOf, withFolded, showsAnswerParts, listsTerminals } from './focussiderules.js';
import { SHOW_ALL, FOLD } from './focussiderows.js';
import { rowsOf } from './sidebargrouprows.js';
import { GROUP } from './sidebargrouprules.js';
import { FOCUS_TAB, focusRoom } from './focuslayer.js';
import { besideOwner, inItsChat, moveTo, standings } from './besideowner.js';
import { placeStrip } from './focusstripplace.js';
import { drawAgenticBar, followAgentic, onAgenticNews, agenticSideHtml, sidesIn, isSmallBar, clickAgenticBar, menuAgenticBar } from './agenticbar.js';
import { makeSmall } from './agenticbarmenu.js';
import { COMPACT_KIND } from './constants.js';

/** A workspace whose shown terminal is a chat, one with a side at both its left and right, and one with only marks at its left. */
const ON_PAGE = 'on-page';
const WITH_LISTS = 'with-lists';
const WITH_MARKS = 'with-marks';
/** A chat's view while its terminals are listed beside it: its own lines leave out what those say (css/sentprompts.css). */
const WITH_TERMINALS = 'with-terminals';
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
 * What stands beside a chat, and what it shows now; open: the items whose long list is, and the pinned prompts shown whole; counting: writes how long their agents have worked; list: where and how the prompts' list was last drawn; pane: where its sides stand now, which can be a terminal's it started (js/besideowner.js); chat and tab: the one shown there.
 * @typedef {{ feed: HTMLElement, head: HTMLElement, left: HTMLElement, right: HTMLElement, drawn: Map<HTMLElement, string>,
 *   prompts: import('./chatprompts.js').OwnPrompt[], parts: import('./chatparts.js').ChatPart[], at: number, frame: number, width: number, open: Set<string>, counting: number, list: string, pane: object | null, chat: HTMLElement, tab: Tab }} Beside
 */
/** @type {WeakMap<Tab, Beside>} */
const besides = new WeakMap();
/** Notes in which pane a chat's sides stand. */
const standIn = standings((/** @type {Beside} */ { left, right }) => { left.remove(); right.remove(); });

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
  if (!row || !beside || clickPin(pinner(tab, beside, row), row, key => showAll(tab, beside, key))) return;
  const at = Number(row.getAttribute(PROMPT)), part = row.getAttribute(PART);
  if (part !== null) {
    const read = beside.prompts[beside.at]?.at, to = beside.parts[Number(part)];
    inItsChat(tab, () => scrollToPart(beside.feed, promptsIn(beside.feed)[read], to));
  } else if (row.hasAttribute(PROMPT)) inItsChat(tab, () => scrollToPrompt(beside.feed, promptsIn(beside.feed)[at]));
  else if (row.hasAttribute(SHOW_ALL)) showAll(tab, beside, row.getAttribute(SHOW_ALL) ?? '');
  else if (row.hasAttribute(FOLD)) setChatSides(withFolded(chatSides(tab), row.getAttribute(FOLD) ?? ''), tab);
  else if (row.hasAttribute(MENU)) openItemMenu(row.getAttribute(MENU) ?? '', showsNow(tab, beside), row, tab, smallOf(tab));
  else if (row.hasAttribute(ADD)) openAddMenu(sideNamed(row.getAttribute(ADD)), showsNow(tab, beside), row, tab);
  else if (!clickMore(tab, row)) openBeside(tab, row);
}

/** Whose pin an element is in: the chat's the sides stand beside, or their own. @param {Tab} tab @param {Beside} beside @param {Element} target */
const pinner = (tab, beside, target) => (hasPin(beside.tab, target) ? beside.tab : tab);

/** What makes an item a small bar, in Agentic. @param {Tab} tab */
const smallOf = tab => (isAgenticView(wsById(tab.wsId)) ? makeSmall : undefined);

/** @param {string | null} name */
const sideNamed = name => (name === CHAT_SIDE.left ? CHAT_SIDE.left : CHAT_SIDE.right);

/** Opens an item's long list or a pinned prompt's words, or closes them. @param {Tab} tab @param {Beside} beside @param {string} id */
function showAll(tab, beside, id) {
  if (!beside.open.delete(id)) beside.open.add(id);
  drawSides(tab, beside);
}

/** Whether an item has something to say beside this chat, for the menus. @param {Tab} tab @param {Beside} beside @returns {(id: string) => boolean} */
const showsNow = (tab, beside) => id => {
  const chat = contextOf(tab, beside);
  return !!chat && !!itemHtml(id, chatSides(tab), chat);
};

/** A right-click on a side: an item's menu, or Add's beside them; a terminal's is js/focusstrip.js's. @param {Tab} tab @param {import('./focussiderules.js').Side} side @param {MouseEvent} e */
function onMenu(tab, side, e) {
  const beside = besides.get(tab), target = targetOf(e), at = { x: e.clientX, y: e.clientY };
  if (!beside || target.closest(`[${FOCUS_TAB}]`)) return;
  e.preventDefault();
  e.stopPropagation();
  const whose = pinner(tab, beside, target);
  if (openPinMenu(whose, target, whose === tab ? beside.feed : find(beside.chat, FEED), at)) return;
  const id = target.closest(`[${SECTION}]`)?.getAttribute(SECTION) ?? target.closest(`[${ITEM}]`)?.getAttribute(ITEM);
  if (id) openItemMenu(id, showsNow(tab, beside), at, tab, smallOf(tab));
  else if (!beside.left.classList.contains(EDGES)) openAddMenu(side, showsNow(tab, beside), at, tab);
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
  const doc = chat.ownerDocument;
  const [head, left, right] = ['focus-new', 'focus-beside left', 'focus-beside right'].map(name => Object.assign(doc.createElement('div'), { className: name }));
  /** @type {Beside} */
  const beside = { feed: find(chat, FEED), head, left, right, drawn: new Map(), prompts: [], parts: [], at: -1, frame: 0, width: 0, open: new Set(), counting: 0, list: '', pane: null, chat, tab };
  chat.insertBefore(head, find(chat, PICKS_PLACE));
  for (const [list, side] of /** @type {const} */ ([[left, CHAT_SIDE.left], [right, CHAT_SIDE.right]])) {
    // The keyboard stays in the prompt box. A click on a terminal is js/focusstrip.js's, as in the strip.
    list.addEventListener('mousedown', pressSide);
    list.addEventListener('contextmenu', e => { if (!menuAgenticBar(e)) onMenu(tab, side, e); });
    list.addEventListener('click', e => { if (!clickAgenticBar(e)) onClick(tab, targetOf(e)); });
    // Reached with Tab, a row keeps the keyboard: the chat's view gives the prompt box what comes to its terminal.
    list.addEventListener('focusin', e => e.stopPropagation());
    // The marks' list opens at the prompt being read, and Esc goes from it back to the prompt box.
    for (const opens of [POINTER_ENTER, 'focusin']) list.addEventListener(opens, () => { if (withMarks(tab)) showReading(beside); });
    list.addEventListener('keydown', e => { if (e.key === 'Escape') find(beside.chat, INPUT).focus(); });
  }
  // They lie over the feed's empty room, where the wheel is the feed's.
  passWheel([left, right], () => find(beside.chat, FEED));
  wireSidesDrag({ left, right }, tab);
  wirePins(tab, chat, { left, right }, () => beside.tab);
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
  if (!beside || beside.frame || !isRead(tab)) return;
  beside.frame = requestAnimationFrame(() => {
    beside.frame = 0;
    if (!isRead(tab)) return;
    /** @type {ArrayLike<Element> | null} */
    let drawn = null;
    const at = promptAt(beside.prompts.length, i => {
      drawn ??= promptsIn(beside.feed);
      return (drawn[beside.prompts[i].at]?.getBoundingClientRect().top ?? 0) - beside.feed.getBoundingClientRect().top;
    }, beside.feed);
    if (at === beside.at) return;
    beside.at = at;
    drawSides(tab, beside);
    showReading(beside);
  });
}

/**
 * Whether they're the prompts listed already: while an agent works its chat is drawn several times a second.
 * @param {import('./chatprompts.js').OwnPrompt[]} a
 * @param {import('./chatprompts.js').OwnPrompt[]} b
 */
const samePrompts = (a, b) => a.length === b.length && a.every((prompt, i) => prompt.line === b[i].line && prompt.at === b[i].at);

/** Whether the prompts are marks, in a side or at the window's edge. @param {Tab} tab */
const withMarks = tab => formOf(chatSides(tab), SIDE_ITEM.timeline) === FORM.marks;

/** The prompt the feed is at and all that came of it, up to the next one. @param {Tab} tab @param {Beside} beside */
function turnRead(tab, beside) {
  const lines = tab.compact?.lines ?? [], prompt = beside.prompts[beside.at]?.line;
  if (!prompt) return { turn: [], last: false };
  const from = lines.indexOf(prompt), next = lines.findIndex((line, i) => i > from && line.kind === COMPACT_KIND.prompt);
  return { turn: lines.slice(from, next < 0 ? undefined : next), last: next < 0 };
}

/**
 * The parts of the answer to the prompt the feed is at, of the replies its view shows. The marks have none, nor do prompts
 * that don't show.
 * @param {Tab} tab
 * @param {Beside} beside
 */
function partsRead(tab, beside) {
  const sides = chatSides(tab);
  if (!showsAnswerParts(sides) || !(sideOf(sides, SIDE_ITEM.timeline) || isSmallBar(SIDE_ITEM.timeline))) return [];
  const { turn, last } = turnRead(tab, beside), how = howDrawn(tab);
  const shown = shownLines(turn, { ...how, live: how.live && last });
  return partsOf(turn.filter(line => line.kind === COMPACT_KIND.reply && (!shown || shown.has(line))));
}

/** Brings the prompt being read into sight in its list, without scrolling anything else. @param {Beside} beside */
function showReading(beside) {
  for (const side of [beside.left, beside.right]) side.querySelector(`[${PROMPT}].${READING}`)?.scrollIntoView({ block: 'nearest' });
}

/** What the items beside a chat are drawn from; null once its workspace is gone. @param {Tab} tab @param {Beside} beside */
function contextOf(tab, beside) {
  const ws = wsById(tab.wsId);
  return ws ? { tab, ws, family: familyOf(tabsOf(ws), tab.id), prompts: beside.prompts, at: beside.at, parts: beside.parts, turn: () => turnRead(tab, beside).turn, redraw: drawSoon } : null;
}

/** Both sides, or only the marks at the window's edge. @param {Tab} tab @param {Beside} beside */
function drawSides(tab, beside) {
  beside.parts = partsRead(tab, beside);
  if (beside.left.classList.contains(EDGES)) return void drawPart(beside, beside.left, marksHtml(tab, beside.prompts, beside.at));
  const chat = contextOf(tab, beside);
  if (!chat) return;
  const { ws } = chat, sides = sidesIn(ws, tab);
  // What a terminal it started pinned stands under its own.
  const pins = (/** @type {import('./focussiderules.js').Side} */ side) => [...new Set([tab, beside.tab])].map(one => pinsHtml(one, side, beside.open, SENT_ASKS)).join('');
  for (const side of [CHAT_SIDE.left, CHAT_SIDE.right]) drawPart(beside, beside[side], agenticSideHtml(ws, side, false) + pins(side) + sideHtml(side, sides, chat, beside.open) + agenticSideHtml(ws, side, true));
  beside.chat.classList.toggle(WITH_TERMINALS, listsTerminals(sides));
  countTimes(tab, beside);
  // Somewhere else, or with more in it, the list may no longer have the prompt being read in sight.
  const side = sideOf(sides, SIDE_ITEM.timeline);
  const list = side ? [side, sides[side].indexOf(SIDE_ITEM.activity), sides.folded, formOf(sides, SIDE_ITEM.timeline), beside.prompts.length, beside.parts.length].join() : '';
  if (list === beside.list) return;
  beside.list = list;
  showReading(beside);
}

/** Writes how long the pinned prompts' agents have worked, now and each second while they show. @param {Tab} tab @param {Beside} beside */
function countTimes(tab, beside) {
  clearTimeout(beside.counting);
  if (!state.tabs.has(tab.id) || !hasPrompts(tab) || beside.left.classList.contains(EDGES)) return;
  const running = [beside.left, beside.right].filter(writeTimes);
  if (running.length) beside.counting = window.setTimeout(() => countTimes(tab, beside), COUNT_MS);
}

/** The terminal whose sides stand beside the chat a workspace shows. @param {Workspace} ws */
function besideIn(ws) {
  const shown = isFocusView(ws) ? chatOf(ws) : null;
  return shown ? besideOwner(ws, shown.tab) : undefined;
}

/** The chat a workspace in Focus shows, if that's what it shows. @param {Workspace} ws */
function chatOf(ws) {
  const tab = shownInFocus(tabsOf(ws), ws.focusId);
  return tab?.compact?.el && isCompact(tab) ? { tab, chat: tab.compact.el } : null;
}

/** Whether this terminal's sides show, beside its chat or one it started. @param {Tab} tab */
function hasPrompts(tab) {
  const ws = wsById(tab.wsId);
  const shows = ws && besideIn(ws) === tab ? focusRoom(ws)?.el.classList : null;
  return !!shows && (shows.contains(WITH_LISTS) || shows.contains(WITH_MARKS));
}

/** Whether this terminal's own chat is the one beside its sides: out of sight, its feed says nothing of what's read. @param {Tab} tab */
const isRead = tab => hasPrompts(tab) && besides.get(tab)?.chat === tab.compact?.el;

/** What a workspace has room for beside the chat it shows. @param {Tab | undefined} tab @param {Tab | undefined} owner whose sides they are @param {number} width */
function sidesOf(tab, owner, width) {
  // The terminal open under the chat, or a script beside it, covers where they'd stand: the strip is back.
  const chat = tab?.compact?.lines.length && !tab.compact.drawer && !hasCodeBeside(tab.compact.el);
  return chat ? sidesShown(width, state.settings.interface.focusChatWidth, sidesIn(wsById(tab?.wsId ?? ''), owner)) : { lists: false, marks: false };
}

/** The user's prompts, and in Agentic, where the small bars have them without the sides, the last as the one read. @param {Tab} tab @param {Beside} beside @param {boolean} follow whether its feed is there to be followed */
function readPrompts(tab, beside, follow) {
  const prompts = ownPrompts(tab.compact?.lines ?? [], text => typedByTermilly(tab, text));
  if (samePrompts(beside.prompts, prompts)) return;
  beside.prompts = prompts;
  if (follow) followFeed(tab);
  else beside.at = prompts.length - 1;
}

/** Draws a workspace's chat, then what in Agentic takes the sidebar's place. @param {Workspace | null | undefined} ws */
function draw(ws) {
  drawChat(ws);
  if (ws?.id === state.activeId) followAgentic(ON_PAGE);
}

/** The bars round a chat in Agentic (js/agenticbar.js). @param {Workspace} ws @param {Tab} tab whose they are @param {{ tab: Tab, chat: HTMLElement }} shown @param {Beside} beside @param {{ lists: boolean, width: number }} room */
function drawBars(ws, tab, { tab: { view }, chat }, beside, { lists, width }) {
  const { left, right, open } = beside, context = contextOf(tab, beside);
  if (context && view) drawAgenticBar({ ws, tab, view, chat, left, right, room: lists, context, open, width, onRow: e => onClick(tab, targetOf(e)) });
}

/** The sides of the chat a workspace shows, in its pane; back: whether they just came there. @param {{ tab: Tab, chat: HTMLElement }} shown @param {Tab} owner */
function standBeside({ tab, chat }, owner) {
  const beside = besides.get(owner) ?? build(owner, /** @type {HTMLElement} */ (owner.compact?.el));
  const { body } = /** @type {TabView} */ (tab.view), back = standIn(beside, body);
  if (back) for (const side of [beside.left, beside.right]) moveTo(body, side);
  Object.assign(beside, { chat, tab });
  return { beside, back };
}

/** Draws what a workspace in Focus has around its chat. @param {Workspace | null | undefined} ws */
function drawChat(ws) {
  const room = ws && isFocusView(ws) ? focusRoom(ws) : null;
  if (!ws || !room) return;
  const shown = chatOf(ws), owner = shown ? besideOwner(ws, shown.tab) : undefined;
  const { lists, marks } = sidesOf(shown?.tab, owner, room.width);
  room.el.classList.toggle(ON_PAGE, !!shown);
  room.el.classList.toggle(WITH_LISTS, lists);
  room.el.classList.toggle(WITH_MARKS, marks);
  placeStrip(ws, room.el, lists ? owner : undefined, owner === shown?.tab);
  if (!shown || !owner) return;
  const { tab, chat } = shown, own = besides.get(tab) ?? build(tab, chat);
  if (tab.compact?.fresh) drawPart(own, own.head, `<h3 class="ew-title">${escapeHtml(ws.name)}</h3><div class="ew-sub">${subHtml(ws)}</div>`);
  const { beside, back } = standBeside(shown, owner);
  if (lists || marks || isAgenticView(ws)) readPrompts(owner, beside, (lists || marks) && owner === tab);
  drawBars(ws, owner, shown, beside, { lists, width: room.width });
  if (!lists && !marks) {
    // Shown again, they find the feed somewhere else.
    beside.width = 0;
    beside.list = '';
    return;
  }
  beside.left.classList.toggle(EDGES, marks);
  drawSides(owner, beside);
  // Just shown, or at another width, where the feed's lines wrap elsewhere.
  if (owner === tab && (back || beside.width !== room.width)) {
    beside.width = room.width;
    followFeed(tab);
  }
}

/** @param {Tab} tab */
const drawFor = tab => draw(wsById(tab.wsId));
const drawAll = () => { for (const ws of state.workspaces) draw(ws); };
const setWidth = () => document.body.style.setProperty(WIDTH_VAR, `${chatWidth(state.settings.interface.focusChatWidth)}px`);

/** The workspaces whose chat is to be drawn on the next frame. @type {Set<Workspace>} */
const toDraw = new Set();
/** Draws these once, however much changed until then. @param {Workspace[]} workspaces */
function drawNext(workspaces) {
  const asked = toDraw.size > 0;
  for (const ws of workspaces) toDraw.add(ws);
  if (asked || !toDraw.size) return;
  requestAnimationFrame(() => {
    const now = [...toDraw];
    toDraw.clear();
    now.forEach(draw);
  });
}
const drawSoon = () => drawNext(state.workspaces);

for (const event of [EVENTS.chatDrawn, EVENTS.changes, EVENTS.draft, EVENTS.sentPrompts]) on(event, drawFor);
// A pinned prompt's agent did something: its own chat isn't drawn while out of sight.
onHost(HOST.compactLines, m => {
  const chat = liveBeside(state.tabs.get(m.id)), ws = chat && wsById(chat.wsId);
  const owner = ws && besideIn(ws);
  if (owner && hasPrompts(owner) && (owner === chat || chatOf(ws)?.tab === chat)) drawNext([ws]);
  // Its own chat isn't the one shown, whose lines draw the sides.
  const tab = state.tabs.get(m.id), at = tab && wsById(tab.wsId);
  if (at && besideIn(at) === tab && chatOf(at)?.tab !== tab) drawNext([at]);
});
on(EVENTS.claudeUsage, (/** @type {Tab} */ tab) => {
  const ws = wsById(tab.wsId);
  if (ws && (sideOf(chatSides(tab), SIDE_ITEM.usage) || isSmallBar(SIDE_ITEM.usage)) && besideIn(ws) === tab) drawSoon();
});
/** Whether an item stands beside a chat on a workspace's page, or is a small bar there, to draw it as it changes. @param {string} item */
const isShown = item => isSmallBar(item) || state.workspaces.some(ws => isFocusView(ws) && !!sideOf(chatSides(besideIn(ws)), item));

/** What waited for the user when the chats were last drawn for it. */
let waited = '';
on(EVENTS.tab, (/** @type {Tab} */ tab) => {
  drawFor(tab);
  if (!isShown(SIDE_ITEM.waiting)) {
    // Shown again, it is drawn with what waits then.
    waited = '';
    return;
  }
  // One in another workspace may wait for the user now, or no longer.
  const waiting = JSON.stringify(rowsOf(GROUP.waiting));
  if (waiting === waited) return;
  waited = waiting;
  drawSoon();
});
on(EVENTS.focusShown, draw);
onAgenticNews(draw);
// A page or a tool covers the chat, or no longer does.
for (const event of [EVENTS.teamPage, EVENTS.newWorkspacePage, EVENTS.settingsPage, EVENTS.layerShown]) on(event, () => followAgentic(ON_PAGE));
// The workspace's name, its folder and its branch, over a new chat; the branch and its pull request, beside one.
for (const event of [EVENTS.workspaces, EVENTS.gitChanged, EVENTS.sidebar, EVENTS.chatSides]) on(event, drawAll);
/** What the items from the rest of Termilly follow, by item. */
const FOLLOWED = Object.freeze({
  [SIDE_ITEM.waiting]: [EVENTS.teams, EVENTS.computers, EVENTS.inbox, EVENTS.tabClosed], [SIDE_ITEM.todo]: [EVENTS.todo, EVENTS.teams], [SIDE_ITEM.notepad]: [EVENTS.notepad],
  [SIDE_ITEM.snippets]: [EVENTS.snippets, EVENTS.cwd], [SIDE_ITEM.schedules]: [EVENTS.schedules, EVENTS.scheduleClock], [SIDE_ITEM.timeline]: [EVENTS.scheduleClock],
});
for (const [item, events] of Object.entries(FOLLOWED)) for (const event of events) on(event, () => { if (isShown(item)) drawSoon(); });
on(EVENTS.settings, () => {
  setWidth();
  drawAll();
});
setWidth();
