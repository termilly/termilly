// @ts-check
// The markup of the workspaces' bar and the small bars in Agentic (js/agenticbar.js, css/agenticbar.css).

import { state, tabsOf, mostUrgentActivity, ACTIVITY } from './store.js';
import { escapeHtml, cssColor, tabBadgeHtml, ICONS, BADGE_SIZE } from './ui.js';
import { wsActivityHtml } from './sidebar.js';
import { listActivityOf } from './listactivity.js';
import { familyInFront } from './focusviewrules.js';
import { SIDE_ITEM, SIDE_NAME, isPartOn } from './focussiderules.js';
import { chatSides } from './focussidelayout.js';
import { countsHtml } from './compactchanges.js';
import { totalOf } from './focuschatrules.js';
import { planCount, needsLook } from './focussides.js';
import { openTasks, waitingRows } from './focussidesmore.js';
import { PLACE, LOOK, SPACES, SPACES_NAME, listed } from './agenticbarrules.js';

/** @typedef {import('./focussiderows.js').SideContext} SideContext */
/** @typedef {Omit<SideContext, 'form' | 'all'>} Chat */

/** What a button here does: its act, and after a colon what it's about. */
export const DO = 'data-ag-do';
export const ACT = Object.freeze({ space: 'space', peek: 'peek', add: 'add', spaces: 'spaces', look: 'look', shut: 'shut', open: 'open', keep: 'keep' });
/** A small bar: its item, or SPACES. */
export const SMALL = 'data-ag-small';
/** A workspace in the bar. */
export const SPACE = 'data-ag-space';
/** An edge that sizes the bar. */
export const SIZE = 'data-ag-size';
export const EDGE = Object.freeze({ low: 'low', wide: 'wide', corner: 'corner' });
/** The bar itself, and what of it scrolls. */
export const BAR = 'ag-bar';
/** Its class while it has a size of its own. */
export const SIZED = 'sized';
export const LIST = 'ag-bar-list';

export const NOTHING = 'Nothing now';
/** The workspaces' bar as its small bar, which opens when it's clicked. */
export const AUTO_COMPACT = 'Auto compact';
const NEEDS_DOT = '<i class="ag-dot needs" title="Needs you"></i>';

/** @type {Readonly<Record<string, string>>} */
const ICON = Object.freeze({
  [SIDE_ITEM.activity]: ICONS.agents, [SIDE_ITEM.prompts]: ICONS.prompts, [SIDE_ITEM.plan]: ICONS.tick, [SIDE_ITEM.changes]: ICONS.diff, [SIDE_ITEM.sent]: ICONS.clip, [SIDE_ITEM.branch]: ICONS.git, [SIDE_ITEM.usage]: ICONS.info,
  [SIDE_ITEM.waiting]: ICONS.bell, [SIDE_ITEM.todo]: ICONS.todo, [SIDE_ITEM.notepad]: ICONS.file, [SIDE_ITEM.snippets]: ICONS.snippet, [SIDE_ITEM.schedules]: ICONS.clock,
});

/** @param {number} n */
const some = n => (n ? String(n) : '');
/** Whether Activity has its terminals, which its small bar counts. */
const listsTerminals = () => isPartOn(chatSides(), SIDE_ITEM.terminals);
/** What a small bar says beside its icon; '' for nothing. @type {Readonly<Record<string, (c: Chat) => string>>} */
const VALUE = Object.freeze({
  [SIDE_ITEM.activity]: c => (listsTerminals() ? some(c.family.filter(tab => tab.id !== c.tab.id).length) : ''),
  [SIDE_ITEM.prompts]: c => some(c.prompts.length),
  [SIDE_ITEM.plan]: c => { const count = planCount({ ...c, form: '', all: false }); return count.endsWith(' 0') ? '' : count; },
  [SIDE_ITEM.changes]: c => { const { files, ...counts } = totalOf(state.settings.changes.enabled ? c.tab.changes ?? [] : []); return files ? countsHtml(counts) : ''; },
  [SIDE_ITEM.todo]: c => some(openTasks(c).length),
  [SIDE_ITEM.waiting]: () => some(waitingRows().length),
});

const needs = (/** @type {Tab} */ tab) => listActivityOf(tab)?.kind === ACTIVITY.needs;

/** @param {string} act @param {string} icon @param {string} title @param {string} [cls] */
const tool = (act, icon, title, cls = '') => `<button class="ag-tool${cls}" ${DO}="${act}" title="${title}" aria-label="${title}">${icon}</button>`;

/** @param {Workspace} ws */
const nameHtml = ws => `<span class="ag-ws-icon" style="--ws-color:${cssColor(ws.color)}">${ICONS.workspaces}</span><span class="ag-ws-name">${escapeHtml(ws.name)}</span>`;

/** What a workspace's chat does now, on its card. @param {Workspace} ws @param {Tab | undefined} chat */
const doingOf = (ws, chat) => mostUrgentActivity(tabsOf(ws), listActivityOf)?.title || chat?.agent?.line || '';

/** @param {Workspace} ws @param {string} look */
function spaceHtml(ws, look) {
  const front = ws.id === state.activeId, chat = familyInFront(tabsOf(ws), ws.focusId)?.tab;
  const mark = wsActivityHtml(ws) || (tabsOf(ws).some(tab => tab.attention) ? '<span class="attn"></span>' : ''), badge = chat ? tabBadgeHtml(chat, BADGE_SIZE.tiny) : '';
  const inside = look === LOOK.cards ? `<span class="ag-card-top">${nameHtml(ws)}${mark}${badge}</span><small>${escapeHtml(doingOf(ws, chat))}</small>` : nameHtml(ws) + mark + (look === LOOK.list ? badge : '');
  return `<button class="ag-space${front ? ' front' : ''}" ${DO}="${ACT.space}:${escapeHtml(ws.id)}" ${SPACE}="${escapeHtml(ws.id)}" title="${escapeHtml(ws.name)}" aria-current="${front}">${inside}</button>`;
}

/** Whether the bar is as high as it's dragged: a row is one line, and only its width is the user's. @param {AgenticBar} bar */
const hasHeight = bar => bar.look !== LOOK.row;

/** The edges that size it: at a side of the chat it's as wide as the items there. @param {AgenticBar} bar @param {string} place @param {boolean} peeking */
function edgesHtml(bar, place, peeking) {
  const across = place !== PLACE.left && place !== PLACE.right;
  const edges = !hasHeight(bar) ? across ? [EDGE.wide] : [] : peeking ? [] : across ? Object.values(EDGE) : [EDGE.low];
  return edges.map(edge => `<i class="ag-size ${edge}" ${SIZE}="${edge}" title="Drag to resize, double-click to fit"></i>`).join('');
}

/** Where something floats over the chat. @param {{ x: number, y: number }} spot */
const spotStyle = ({ x, y }) => `left:${x}px;top:${y}px;right:auto;bottom:auto`;

/** @param {AgenticBar} bar @param {string} place @param {boolean} peeking */
function sizeStyle(bar, place, peeking) {
  if (peeking) return '';
  const { width, height, x, y } = bar, free = place === PLACE.free, across = free || place === PLACE.top || place === PLACE.bottom;
  return [hasHeight(bar) && height && `height:${height}px`, across && width && `width:${width}px`, free && x !== undefined && y !== undefined && spotStyle({ x, y })].filter(Boolean).join(';');
}

/** How wide the bar is out of its small bar: a row as wide as the user made it, else as css/agenticbar.css says. @param {AgenticBar} bar */
export const peekWidth = ({ look, width }) => (look === LOOK.row && width ? `${width}px` : '');

/**
 * The workspaces' bar, open where it is, or out of its small bar (peeking).
 * @param {AgenticBar} bar @param {string} place @param {boolean} [peeking]
 */
export function spacesHtml(bar, place, peeking = false) {
  const style = sizeStyle(bar, place, peeking);
  const fold = peeking ? tool(ACT.open, ICONS.restore, 'Keep it open') : tool(ACT.shut, ICONS.minimize, AUTO_COMPACT);
  return `<div class="${BAR} look-${bar.look} at-${place}${bar.height && hasHeight(bar) && !peeking ? ` ${SIZED}` : ''}" role="navigation" aria-label="${SPACES_NAME}"${style ? ` style="${style}"` : ''}><div class="ag-grip"><i></i><b>${SPACES_NAME}</b></div>`
    + `<div class="${LIST}">${listed(bar, state.workspaces, state.activeId).map(ws => spaceHtml(ws, bar.look)).join('')}</div>`
    + `<div class="ag-tools">${tool(ACT.spaces, ICONS.plus, 'Pick workspaces')}${tool(ACT.look, ICONS.more, 'View and place')}${fold}</div>${edgesHtml(bar, place, peeking)}</div>`;
}

/** @param {string} id @param {string} inside @param {string} name @param {string} [cls] @param {{ x?: number, y?: number }} [spot] where it floats */
const smallHtml = (id, inside, name, cls = '', { x, y } = {}) => `<button class="ag-small${cls}"${x === undefined || y === undefined ? '' : ` style="${spotStyle({ x, y })}"`} ${DO}="${ACT.peek}:${id}" ${SMALL}="${id}" title="${name}" aria-label="${name}">${inside}</button>`;

/** The small bar the workspaces collapse to: the one in front, and whether any needs the user. @param {AgenticBar} bar @param {Workspace} ws */
export function smallSpacesHtml(bar, ws) {
  const asked = listed(bar, state.workspaces, state.activeId).some(other => tabsOf(other).some(needs));
  return smallHtml(SPACES, nameHtml(ws) + (asked ? NEEDS_DOT : wsActivityHtml(ws)), SPACES_NAME, ' ag-small-spaces', bar.place === PLACE.free ? bar : {});
}

/** @param {string} id @param {Chat} chat @param {{ x: number, y: number }} [spot] where it floats */
function itemSmallHtml(id, chat, spot) {
  const value = VALUE[id]?.(chat) ?? '', asked = id === SIDE_ITEM.activity && listsTerminals() && needsLook(chat);
  return smallHtml(id, `${ICON[id]}${value ? `<small>${value}</small>` : ''}${asked ? NEEDS_DOT : ''}`, SIDE_NAME[id], '', spot);
}

/** The small bars docked in the chat's title bar. @param {string[]} items @param {Chat} chat */
export const dockHtml = (items, chat) => items.map(id => itemSmallHtml(id, chat)).join('');

/** The small bars that float over the chat. @param {string[]} items @param {Chat} chat @param {AgenticBar['spots']} spots */
export const floatHtml = (items, chat, spots) => items.map(id => itemSmallHtml(id, chat, spots[id])).join('');

/** The small bars over the message box: the workspaces' while it's there, the items', and + at the end. @param {string[]} items @param {Chat} chat @param {string} spaces */
export const shelfHtml = (items, chat, spaces) => `${spaces}${dockHtml(items, chat)}${tool(ACT.add, ICONS.plus, 'Add a small bar', items.length || spaces ? ' ag-add' : '')}`;

/** What a small bar opens. @param {string} id @param {string} html what the item says now @param {boolean} room whether it can stand beside the chat; with nothing to say it wouldn't show there */
export const peekHtml = (id, html, room) => `<div class="ag-peek-head"><b>${SIDE_NAME[id]}</b>${room && html ? tool(`${ACT.keep}:${id}`, ICONS.pin, 'Keep it open beside the chat') : ''}</div><div class="ag-peek-in">${html || `<p>${NOTHING}</p>`}</div>`;

/** The workspaces' part of a place: open, or as its small bar. @param {AgenticBar} bar @param {Workspace} ws @param {string} place */
export const spacesAt = (bar, ws, place) => (bar.gone ? '' : bar.shut ? smallSpacesHtml(bar, ws) : spacesHtml(bar, place));
