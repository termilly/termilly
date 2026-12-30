// @ts-check
// Agentic round its chat (research/mockups/agentic-one-group): the workspaces' bar, over the message box, over the chat, at
// a side of it or floating, and the small bars over the message box or docked in the chat's title bar, each of which
// opens an item over the chat. The sidebar is away meanwhile (js/agenticaway.js). js/focuschat.js says what the chat has beside it and draws this with it;
// the looks are css/agenticbar.css's.

import { state, on, activeWs, tabsOf, wsById, EVENTS } from './store.js';
import { patchHtml } from './patchdom.js';
import { find, targetOf } from './dom.js';
import { isCovered } from './panes.js';
import { focusRoom } from './focuslayer.js';
import { isAgenticView } from './workspaceview.js';
import { openPopover, closePopover, isOpen, placeAgain, SIDE } from './popups.js';
import { goToWorkspace, openWorkspaceMenu } from './sidebar.js';
import { chatSides } from './focussidelayout.js';
import { chatWidth } from './focuschatrules.js';
import { itemOf, isPartOn } from './focussiderules.js';
import { itemHtml, ITEM } from './focussideitems.js';
import { wireStripTabs } from './focusstrip.js';
import { agenticBar, setAgenticBar } from './agenticbarstate.js';
import { followSidebar } from './agenticaway.js';
import { PLACE, SPACES, besideBars, smallBars, placeNow, placedAt, isShut, shiftOf, peekSides, isDocked } from './agenticbarrules.js';
import { DO, ACT, SMALL, SPACE, BAR, LIST, shelfHtml, dockHtml, spacesHtml, spacesAt, peekHtml } from './agenticbarhtml.js';
import { openAdd, openSpaces, openLook, openSmall, openAlign, keepBeside, dockSmall, alignIcon } from './agenticbarmenu.js';
import { wireBarDrag, keepBarIn, isSizingBar } from './agenticbardrag.js';

/** @typedef {import('./agenticbarhtml.js').Chat} Chat */
/**
 * A chat with its parts round it: the workspace's width, its view, the feed's side columns, whether they show, and what a click on an item's row does.
 * @typedef {{ ws: Workspace, tab: Tab, width: number, chat: HTMLElement, left: HTMLElement, right: HTMLElement, room: boolean, context: Chat, open: ReadonlySet<string>, onRow: (e: MouseEvent) => void }} Shown
 */
/** What's drawn for a chat, and the last markup of each part. @typedef {{ shelf: HTMLElement, title: HTMLElement, top: HTMLElement, free: HTMLElement, align: HTMLElement, drawn: Map<HTMLElement, string> }} Parts */

/** The class of a workspace shown in Agentic, for the looks. */
const AGENTIC = 'agentic';
const SHIFT_VAR = '--focus-shift';
const SHELF_VAR = '--cv-bars';
/** What's over the prompt box and its Send button, and where the lines are (js/focuschat.js, js/compactcomposer.js, js/compact.js). */
const PICKS_PLACE = '.cv-picks-place';
const FEED_WRAP = '.cv-feed-wrap';
const COMPOSER = '.cv-composer';
const SEND = '.cv-send';
/** What the docked small bars stand before in the title bar (js/header.js). */
const HEADER_BUTTONS = '.pane-actions';
const ALIGN_TITLE = 'Where the message box is';

/** @type {WeakMap<Tab, Parts>} */
const built = new WeakMap();
/** The chat drawn last, the active workspace's. @type {Shown | null} */
let shown = null;
/** What's open out of a small bar. @type {{ el: HTMLElement, id: string } | null} */
let peek = null;

/** @param {Parts} parts @param {HTMLElement} el @param {string} html */
function drawPart({ drawn }, el, html) {
  if (drawn.get(el) === html) return false;
  drawn.set(el, html);
  patchHtml(el, html);
  return true;
}

// ---- Out of a small bar ----

/** What an item says out of its small bar, '' for nothing. @param {Shown} at @param {string} id */
const itemSays = (at, id) => itemHtml(id, peekSides(chatSides(), id), at.context, at.open);

/** What the open one says now. @param {Shown} at @param {string} id */
function peekedHtml(at, id) {
  if (id === SPACES) return spacesHtml(agenticBar(), PLACE.bottom, true);
  return peekHtml(id, itemSays(at, id), at.room);
}

const closePeek = () => { if (peek) closePopover(peek.el); };

/** @param {string} id @param {HTMLElement} from its small bar */
function openPeek(id, from) {
  if (peek && isOpen(peek.el) && peek.id === id) return closePeek();
  if (!shown) return;
  const el = from.ownerDocument.createElement('div');
  el.className = `popover ag-peek${id === SPACES ? ' ag-peek-spaces' : ' focus-beside-rows'}`;
  // An item is told by it (js/focuschat.js's own rows).
  if (id !== SPACES) el.setAttribute(ITEM, id);
  patchHtml(el, peekedHtml(shown, id));
  wirePlace(el);
  // It's outside the workspace, whose own listener has the terminals there.
  wireStripTabs(el);
  openPopover(el, from, { side: from.closest('.ag-top, .ag-title') ? SIDE.below : SIDE.above, dynamic: true, onClose: () => { if (peek?.el === el) peek = null; } });
  peek = { el, id };
  showFront(el);
}

/** Draws again what's open, as its chat goes on; it closes with its small bar. */
function drawPeek() {
  if (!peek || !shown) return;
  const { el, id } = peek;
  if (id === SPACES ? agenticBar().gone || !isShut(agenticBar()) : !smallBars(agenticBar(), chatSides(), shown.room).includes(id)) return closePeek();
  patchHtml(el, peekedHtml(shown, id));
  placeAgain(el);
}

// ---- Clicks ----

/** @type {Readonly<Record<string, (arg: string, button: HTMLElement) => void>>} */
const DOES = Object.freeze({
  [ACT.space]: id => { closePeek(); goToWorkspace(id); },
  [ACT.peek]: (id, button) => openPeek(id, button),
  [ACT.add]: (_, button) => openAdd(!!shown?.room, button),
  [ACT.spaces]: (_, button) => openSpaces(anchorOf(button)),
  [ACT.look]: (_, button) => openLook(!!shown?.room, anchorOf(button)),
  [ACT.shut]: () => setAgenticBar({ shut: true }),
  [ACT.open]: () => { closePeek(); setAgenticBar({ shut: false }); },
  [ACT.keep]: id => { closePeek(); keepBeside(id); },
});

/** A menu closes what its button is in when that's open out of a small bar: it opens from where the button was. @param {HTMLElement} button */
function anchorOf(button) {
  if (!peek?.el.contains(button)) return button;
  const { left, bottom } = button.getBoundingClientRect();
  return { x: left, y: bottom };
}

/** A click on the bars; true when it was one of theirs. @param {MouseEvent} e */
export function clickAgenticBar(e) {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${DO}]`));
  if (!button) return !!targetOf(e).closest(`.${BAR}`);
  const [act, arg = ''] = (button.getAttribute(DO) ?? '').split(/:(.*)/s);
  DOES[act]?.(arg, button);
  return true;
}

/** A right-click: a workspace's own menu, the bar's or a small bar's; true when it was on one. @param {MouseEvent} e */
export function menuAgenticBar(e) {
  const target = targetOf(e), at = { x: e.clientX, y: e.clientY };
  const ws = wsById(target.closest(`[${SPACE}]`)?.getAttribute(SPACE) ?? ''), small = target.closest(`[${SMALL}]`)?.getAttribute(SMALL);
  if (!ws && !small && !target.closest(`.${BAR}`)) return false;
  e.preventDefault();
  e.stopPropagation();
  if (ws) openWorkspaceMenu(ws, at);
  else if (small) openSmall(small, !!shown?.room, small === SPACES || !!shown && !!itemSays(shown, small), at);
  else openLook(!!shown?.room, at);
  return true;
}

/** The wheel goes along a row of workspaces. @param {HTMLElement} el */
const wireWheel = el => el.addEventListener('wheel', e => {
  const list = targetOf(e).closest(`.look-row .${LIST}`);
  if (!list || e.deltaX || list.scrollWidth <= list.clientWidth) return;
  e.preventDefault();
  // Beside the chat the wheel is the feed's otherwise (js/wheelpass.js).
  e.stopPropagation();
  list.scrollLeft += e.deltaY;
}, { passive: false, capture: true });

/** What a place of the bars takes: clicks and the wheel. @param {HTMLElement} el */
function wirePlace(el) {
  // The keyboard stays in the prompt box, and what's reached with Tab keeps it.
  el.addEventListener('mousedown', e => e.preventDefault());
  el.addEventListener('focusin', e => e.stopPropagation());
  el.addEventListener('click', e => {
    if (clickAgenticBar(e)) return;
    shown?.onRow(e);
    // "Show all" makes its list longer.
    drawPeek();
  });
  el.addEventListener('contextmenu', menuAgenticBar);
  wireWheel(el);
}

// ---- Round the chat ----

/** The items a side column shows now, without the bar there; null for none. @param {HTMLElement} side */
function itemsBox(side) {
  const boxes = [...side.querySelectorAll(`[${ITEM}]`)].map(item => item.getBoundingClientRect());
  return boxes.length ? { left: boxes[0].left, right: boxes[0].right, top: boxes[0].top, bottom: boxes[boxes.length - 1].bottom } : null;
}

/** What the bar can be dropped on. @param {Shown} at @param {Parts} parts */
function areaOf({ tab, chat, left, right, room }, { shelf }) {
  const title = tab.view?.header?.getBoundingClientRect();
  const composer = find(chat, COMPOSER).getBoundingClientRect(), over = shelf.getBoundingClientRect(), view = /** @type {HTMLElement} */ (chat.parentElement).getBoundingClientRect();
  const box = { left: composer.left, right: composer.right, top: Math.min(composer.top, over.height ? over.top : composer.top), bottom: composer.bottom };
  // As wide as the chat's room: on hover it's narrower until the mouse is near (css/minimal.css).
  return { view, box, title: title?.height ? { left: view.left, right: view.right, top: title.top, bottom: title.bottom } : null, chat: { left: composer.left, right: composer.right }, left: room ? itemsBox(left) : null, right: room ? itemsBox(right) : null, room };
}

/** @param {Shown} at */
function build({ tab, chat, left, right }) {
  const doc = chat.ownerDocument, body = /** @type {TabView} */ (tab.view).body;
  const [shelf, title, top, free] = ['ag-shelf', 'ag-title', 'ag-top', 'ag-free'].map(className => Object.assign(doc.createElement('div'), { className }));
  const align = Object.assign(doc.createElement('button'), { className: 'cv-tool-btn ag-align', title: ALIGN_TITLE });
  align.setAttribute('aria-label', ALIGN_TITLE);
  /** @type {Parts} */
  const parts = { shelf, title, top, free, align, drawn: new Map() };
  chat.insertBefore(shelf, find(chat, PICKS_PLACE));
  chat.insertBefore(top, find(chat, FEED_WRAP));
  body.append(free);
  const header = tab.view?.header;
  header?.insertBefore(title, header.querySelector(HEADER_BUTTONS));
  const send = find(chat, SEND);
  send.parentElement?.insertBefore(align, send);
  align.addEventListener('mousedown', e => e.preventDefault());
  align.addEventListener('click', () => openAlign(align));
  for (const el of [shelf, title, top, free]) wirePlace(el);
  for (const side of [left, right]) wireWheel(side);
  title.addEventListener('wheel', e => { if (!e.deltaX) title.scrollLeft += e.deltaY; }, { passive: true });
  wireBarDrag([shelf, title, top, free, left, right], {
    isShown: () => shown?.tab === tab,
    area: () => areaOf(/** @type {Shown} */ (shown), parts),
    land: to => setAgenticBar(placedAt(agenticBar(), to)),
    dock: (id, docked) => { closePeek(); dockSmall(id, docked); },
    sized: size => setAgenticBar(size),
  });
  // The feed's lines go on under the shelf, as under the prompt box.
  new ResizeObserver(() => chat.style.setProperty(SHELF_VAR, `${shelf.offsetHeight}px`)).observe(shelf);
  built.set(tab, parts);
  return parts;
}

/** Brings the workspace in front into sight in the bar. @param {HTMLElement} place */
const showFront = place => place.querySelector(`[${SPACE}][aria-current="true"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

/** The bar where it stands in a side column, before or after the items there; '' at the others. @param {Workspace} ws @param {string} side @param {boolean} under */
export function agenticSideHtml(ws, side, under) {
  const bar = agenticBar();
  return isAgenticView(ws) && bar.place === side && bar.under === under ? spacesAt(bar, ws, side) : '';
}

/** The sides a workspace's chat has: in Agentic without the small bars' items. @param {Workspace | null | undefined} ws */
export const sidesIn = ws => (isAgenticView(ws) ? besideBars(agenticBar(), chatSides()) : chatSides());

/** Whether an item is a small bar, or part of one, in the workspace on screen, to draw it as it changes. @param {string} id */
export const isSmallBar = id => !!shown && isPartOn(chatSides(), id) && smallBars(agenticBar(), chatSides(), shown.room).includes(itemOf(id));

/** @param {Shown} at */
function moveChat({ ws, room, width }) {
  const bar = agenticBar(), sides = sidesIn(ws), at = bar.gone ? '' : bar.place;
  const shift = shiftOf(bar.align, { width, chat: chatWidth(state.settings.interface.focusChatWidth), left: room && (at === PLACE.left || !!sides.left.length), right: room && (at === PLACE.right || !!sides.right.length) });
  focusRoom(ws)?.el.style.setProperty(SHIFT_VAR, `${shift}px`);
}

/** Draws the bars round a chat in Agentic, or takes them off one that's in Focus now. @param {Shown} at */
export function drawAgenticBar(at) {
  const { ws, tab } = at, agentic = isAgenticView(ws), el = focusRoom(ws)?.el;
  el?.classList.toggle(AGENTIC, agentic);
  if (!agentic) return void el?.style.removeProperty(SHIFT_VAR);
  moveChat(at);
  if (ws.id !== state.activeId) return;
  const before = shown;
  shown = at;
  if (peek && before?.tab !== tab) closePeek();
  if (isSizingBar()) return;
  const parts = built.get(tab) ?? build(at), bar = agenticBar(), place = placeNow(bar, at.room);
  const spaces = (/** @type {string} */ here) => (place === here ? spacesAt(bar, ws, here) : '');
  const open = spaces(PLACE.bottom), small = isShut(bar), smalls = smallBars(bar, chatSides(), at.room);
  const news = [
    drawPart(parts, parts.top, spaces(PLACE.top)),
    drawPart(parts, parts.free, spaces(PLACE.free)),
    drawPart(parts, parts.title, dockHtml(smalls.filter(id => isDocked(bar, id)), at.context)),
    drawPart(parts, parts.shelf, `${small ? '' : open}<div class="ag-smalls">${shelfHtml(smalls.filter(id => !isDocked(bar, id)), at.context, small ? open : '')}</div>`),
  ];
  drawPart(parts, parts.align, alignIcon(bar.align));
  if (place === PLACE.free) keepBarIn(parts.free);
  if (news.some(Boolean) && before?.ws !== ws) for (const part of [parts.top, parts.free, parts.shelf]) showFront(part);
  drawPeek();
}

/** Whether the workspace on screen shows a chat with the bars round it. @param {string} onPage the class of one that shows a chat */
export function followAgentic(onPage) {
  const ws = activeWs(), el = ws && isAgenticView(ws) && tabsOf(ws).length ? focusRoom(ws)?.el : null;
  const bars = !!el?.classList.contains(onPage) && !isCovered();
  if (!bars) {
    closePeek();
    shown = null;
  }
  followSidebar(bars);
}

let frame = 0;
// A terminal of another workspace changes what the bar says of it; this one's draws its chat, bars and all.
on(EVENTS.tab, (/** @type {Tab} */ tab) => {
  if (!shown || frame || tab.wsId === shown.ws.id) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (!shown || activeWs() !== shown.ws) return;
    const place = placeNow(agenticBar(), shown.room);
    // In a side column it's drawn with the items there.
    if (place === PLACE.left || place === PLACE.right) redraw(shown.ws);
    else drawAgenticBar(shown);
  });
});
/** Draws a workspace's chat again, sides and all. @type {(ws: Workspace) => void} */
let redraw = () => {};
/** @param {(ws: Workspace) => void} draw */
export const onAgenticNews = draw => { redraw = draw; };
