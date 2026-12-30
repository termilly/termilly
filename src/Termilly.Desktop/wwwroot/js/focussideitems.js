// @ts-check
// A side of a chat in Focus as markup (js/focuschat.js places it): its items in the user's order, each under its heading
// with its menu's button, and Add at the end. An item with nothing to say now isn't there, and keeps its place.

import { escapeHtml, ICONS } from './ui.js';
import { SIDE_ITEM, SIDE_NAME, ACTIVITY_PARTS, formOf, offOf, isPartOn, isFolded } from './focussiderules.js';
import { promptsHtml, planHtml, planCount, changesHtml, terminalsHtml, terminalsCount, needsLook, branchHtml } from './focussides.js';
import { FOLD } from './focussiderows.js';
import { attachmentsHtml } from './focusattachments.js';
import { timeLineBesideHtml } from './focustimeline.js';
import { usageHtml, waitingHtml, todoHtml, notepadHtml, snippetsHtml, schedulesHtml } from './focussidesmore.js';

/** @typedef {import('./focussiderows.js').SideContext} SideContext */

/** An item's section, the button of its menu, a side's Add, and what an item is dragged by (js/focussidesdrag.js). */
export const ITEM = 'data-beside-item';
export const MENU = 'data-beside-menu';
export const ADD = 'data-beside-add';
export const HANDLE = 'beside-handle';
/** A part of Activity. */
export const SECTION = 'data-beside-section';

/** @type {Readonly<Record<string, (c: SideContext) => string>>} */
const DRAWN = Object.freeze({
  [SIDE_ITEM.prompts]: promptsHtml, [SIDE_ITEM.plan]: planHtml, [SIDE_ITEM.changes]: changesHtml, [SIDE_ITEM.sent]: attachmentsHtml, [SIDE_ITEM.terminals]: terminalsHtml, [SIDE_ITEM.branch]: branchHtml, [SIDE_ITEM.usage]: usageHtml,
  [SIDE_ITEM.waiting]: waitingHtml, [SIDE_ITEM.todo]: todoHtml, [SIDE_ITEM.notepad]: notepadHtml, [SIDE_ITEM.snippets]: snippetsHtml, [SIDE_ITEM.schedules]: schedulesHtml, [SIDE_ITEM.timeline]: timeLineBesideHtml,
});

/**
 * What an item says now, '' for nothing.
 * @param {string} id
 * @param {ChatSides} sides
 * @param {Omit<SideContext, 'form' | 'all'>} chat
 * @param {ReadonlySet<string>} [open] the items, and the groups of one, whose long list is open
 */
export const itemHtml = (id, sides, chat, open) => (id === SIDE_ITEM.activity ? activityHtml(sides, chat, open) : saysHtml(id, sides, chat, open));

/** What an item or a part of Activity says, without a heading. @param {string} id @param {ChatSides} sides @param {Omit<SideContext, 'form' | 'all'>} chat @param {ReadonlySet<string>} [open] */
const saysHtml = (id, sides, chat, open) => DRAWN[id]({ ...chat, form: formOf(sides, id), off: offOf(sides, id), folded: sides.folded, page: sides.page, all: !!open?.has(id), open });

/** What a heading counts: the plan's steps, and in Agentic its terminals (css/agenticbar.css). @param {string} id @param {Omit<SideContext, 'form' | 'all'>} chat @param {string} form */
function headCount(id, chat, form) {
  const c = { ...chat, form, all: false };
  if (id === SIDE_ITEM.plan) return ` ${planCount(c)}`;
  return id === SIDE_ITEM.terminals ? `<span class="beside-count"> ${terminalsCount(c)}</span>` : '';
}

/** The button of an item's menu, or of a part's. @param {string} id @param {string} does */
function menuHtml(id, does) {
  const hint = escapeHtml(`${SIDE_NAME[id]}: ${does}`);
  return `<button class="beside-more" ${MENU}="${id}" title="${hint}" aria-label="${hint}">${ICONS.more}</button>`;
}

/** Activity: its parts under each other, each with something in it under a heading that folds it. @param {ChatSides} sides @param {Omit<SideContext, 'form' | 'all'>} chat @param {ReadonlySet<string>} [open] */
const activityHtml = (sides, chat, open) => ACTIVITY_PARTS.filter(id => isPartOn(sides, id)).map(id => {
  const html = saysHtml(id, sides, chat, open), folded = isFolded(sides, id);
  if (!html) return '';
  // Folded, it still tells of a terminal that needs the user.
  const asks = folded && id === SIDE_ITEM.terminals && needsLook(chat) ? '<span class="attn"></span>' : '';
  return `<div class="beside-section" ${SECTION}="${id}"><div class="beside-head"><button class="beside-fold" ${FOLD}="${id}" aria-expanded="${!folded}"><span>${SIDE_NAME[id]}${headCount(id, chat, formOf(sides, id))}</span>${folded ? ICONS.chevronRight : ICONS.chevronDown}${asks}</button>`
    + `${menuHtml(id, 'how it shows')}</div>${folded ? '' : `<div class="beside-in">${html}</div>`}</div>`;
}).join('');

/** @param {string} id @param {string} html @param {Omit<SideContext, 'form' | 'all'>} chat @param {string} form */
function sectionHtml(id, html, chat, form) {
  const count = headCount(id, chat, form);
  return `<section class="beside-item" ${ITEM}="${id}"><div class="beside-head"><p class="ew-cap ${HANDLE}" draggable="true">${SIDE_NAME[id]}${count}</p>`
    + `${menuHtml(id, 'move or hide')}</div><div class="beside-in">${html}</div></section>`;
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
