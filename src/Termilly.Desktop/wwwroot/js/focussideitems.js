// @ts-check
// A side of a chat in Focus as markup (js/focuschat.js places it): its items in the user's order, each under its heading
// with its menu's button, and Add at the end. An item with nothing to say now isn't there, and keeps its place.

import { escapeHtml, ICONS } from './ui.js';
import { SIDE_ITEM, SIDE_NAME, formOf, offOf } from './focussiderules.js';
import { contentsHtml, planHtml, planCount, changesHtml, terminalsHtml, terminalsCount, branchHtml } from './focussides.js';
import { attachmentsHtml } from './focusattachments.js';
import { timeLineBesideHtml } from './focustimeline.js';
import { usageHtml, waitingHtml, todoHtml, notepadHtml, snippetsHtml, schedulesHtml } from './focussidesmore.js';

/** @typedef {import('./focussiderows.js').SideContext} SideContext */

/** An item's section, the button of its menu, a side's Add, and what an item is dragged by (js/focussidesdrag.js). */
export const ITEM = 'data-beside-item';
export const MENU = 'data-beside-menu';
export const ADD = 'data-beside-add';
export const HANDLE = 'beside-handle';

/** @type {Readonly<Record<string, (c: SideContext) => string>>} */
const DRAWN = Object.freeze({
  [SIDE_ITEM.contents]: contentsHtml, [SIDE_ITEM.plan]: planHtml, [SIDE_ITEM.changes]: changesHtml, [SIDE_ITEM.sent]: attachmentsHtml, [SIDE_ITEM.terminals]: terminalsHtml, [SIDE_ITEM.branch]: branchHtml, [SIDE_ITEM.usage]: usageHtml,
  [SIDE_ITEM.waiting]: waitingHtml, [SIDE_ITEM.todo]: todoHtml, [SIDE_ITEM.notepad]: notepadHtml, [SIDE_ITEM.snippets]: snippetsHtml, [SIDE_ITEM.schedules]: schedulesHtml, [SIDE_ITEM.timeline]: timeLineBesideHtml,
});

/**
 * What an item says now, '' for nothing.
 * @param {string} id
 * @param {ChatSides} sides
 * @param {Omit<SideContext, 'form' | 'all'>} chat
 * @param {ReadonlySet<string>} [open] the items, and the groups of one, whose long list is open
 */
export const itemHtml = (id, sides, chat, open) => DRAWN[id]({ ...chat, form: formOf(sides, id), off: offOf(sides, id), page: sides.page, all: !!open?.has(id), open });

/** What a heading counts: the plan's steps, and in Agentic its terminals (css/agenticbar.css). @param {string} id @param {Omit<SideContext, 'form' | 'all'>} chat @param {string} form */
function headCount(id, chat, form) {
  const c = { ...chat, form, all: false };
  if (id === SIDE_ITEM.plan) return ` ${planCount(c)}`;
  return id === SIDE_ITEM.terminals ? `<span class="beside-count"> ${terminalsCount(c)}</span>` : '';
}

/** @param {string} id @param {string} html @param {Omit<SideContext, 'form' | 'all'>} chat @param {string} form */
function sectionHtml(id, html, chat, form) {
  const count = headCount(id, chat, form), hint = `${SIDE_NAME[id]}: move or hide`;
  return `<section class="beside-item" ${ITEM}="${id}"><div class="beside-head"><p class="ew-cap ${HANDLE}" draggable="true">${SIDE_NAME[id]}${count}</p>`
    + `<button class="beside-more" ${MENU}="${id}" title="${escapeHtml(hint)}" aria-label="${escapeHtml(hint)}">${ICONS.more}</button></div><div class="beside-in">${html}</div></section>`;
}

/**
 * @param {import('./focussiderules.js').Side} side
 * @param {ChatSides} sides
 * @param {Omit<SideContext, 'form' | 'all'>} chat
 * @param {ReadonlySet<string>} open
 */
export function sideHtml(side, sides, chat, open) {
  const items = sides[side].map(id => ({ id, html: itemHtml(id, sides, chat, open) })).filter(({ html }) => html);
  return `${items.map(({ id, html }) => sectionHtml(id, html, chat, formOf(sides, id))).join('')}<button class="beside-add" ${ADD}="${side}">${ICONS.plus}<span>Add</span></button>`;
}
