// @ts-check
// What can stand beside a chat in Focus and where each item is (research/mockups/chat-side-items, A), rules only. The
// choice in Settings (None, Contents, Quiet edges) is a place to start from; what the user moves, shows or hides is kept
// for each of them. What the items hold is js/focussideitems.js's.

import { SETTING_VALUES } from './constants.js';
import { movedBefore } from './listorder.js';

const { focusChatSides } = SETTING_VALUES;

/** The items, by what they hold; sent: Attachments, under the name the user's sides are saved with. */
export const SIDE_ITEM = Object.freeze({
  contents: 'contents', plan: 'plan', changes: 'changes', sent: 'sent', terminals: 'terminals', branch: 'branch', usage: 'usage',
  waiting: 'waiting', todo: 'todo', notepad: 'notepad', snippets: 'snippets', schedules: 'schedules', timeline: 'timeline',
});
/** Their order in the Add menu. */
export const SIDE_ITEMS = Object.freeze(Object.values(SIDE_ITEM));
/** @type {Readonly<Record<string, string>>} */
export const SIDE_NAME = Object.freeze({
  [SIDE_ITEM.contents]: 'Contents', [SIDE_ITEM.plan]: 'Plan', [SIDE_ITEM.changes]: 'Changes', [SIDE_ITEM.sent]: 'Attachments', [SIDE_ITEM.terminals]: 'Terminals', [SIDE_ITEM.branch]: 'Branch', [SIDE_ITEM.usage]: 'Usage',
  [SIDE_ITEM.waiting]: 'Waiting for you', [SIDE_ITEM.todo]: 'To do', [SIDE_ITEM.notepad]: 'Notepad', [SIDE_ITEM.snippets]: 'Snippets', [SIDE_ITEM.schedules]: 'Schedules', [SIDE_ITEM.timeline]: 'Time line',
});
export const CHAT_SIDE = Object.freeze({ left: /** @type {const} */ ('left'), right: /** @type {const} */ ('right') });
/** @typedef {'left' | 'right'} Side */

/** How an item with more than one look shows; an item's first is its usual. */
export const FORM = Object.freeze({ list: 'list', marks: 'marks', total: 'total', prompt: 'prompt', all: 'all', going: 'going', jobs: 'jobs', lines: 'lines', scale: 'scale' });
/** @type {Readonly<Record<string, readonly (readonly [string, string])[]>>} */
export const FORMS = Object.freeze({
  [SIDE_ITEM.contents]: [[FORM.list, 'List'], [FORM.marks, 'Marks']],
  [SIDE_ITEM.changes]: [[FORM.total, 'Total'], [FORM.prompt, 'By prompt']],
  [SIDE_ITEM.terminals]: [[FORM.all, 'All'], [FORM.going, 'Still going']],
  [SIDE_ITEM.timeline]: [[FORM.jobs, 'One row for each'], [FORM.lines, 'Line from start to stop'], [FORM.scale, 'Drawn to scale']],
});
/** What an item can leave out; at first it leaves out nothing. */
export const PART = Object.freeze({ colours: 'colours', agents: 'agents', times: 'times' });
/** @type {Readonly<Record<string, readonly (readonly [string, string])[]>>} */
export const PARTS = Object.freeze({
  [SIDE_ITEM.timeline]: [[PART.colours, 'Coloured icons'], [PART.agents, 'Agent icons'], [PART.times, 'Start and stop times']],
});

/** @type {Readonly<Record<string, ChatSides>>} */
const START = Object.freeze({
  [focusChatSides.none]: { left: [], right: [], forms: {} },
  [focusChatSides.contents]: { left: [SIDE_ITEM.contents], right: [SIDE_ITEM.plan, SIDE_ITEM.terminals, SIDE_ITEM.branch, SIDE_ITEM.changes], forms: {} },
  [focusChatSides.edges]: { left: [SIDE_ITEM.contents], right: [SIDE_ITEM.terminals, SIDE_ITEM.changes], forms: { [SIDE_ITEM.contents]: FORM.marks, [SIDE_ITEM.terminals]: FORM.going } },
});

/** What a choice in Settings starts from. @param {string | undefined} choice @returns {ChatSides} */
export const startOf = choice => START[choice ?? ''] ?? START[focusChatSides.default];

/**
 * The sides as saved: each item once, those there no longer are left out; the choice's own when nothing usable was saved.
 * @param {unknown} saved
 * @param {string | undefined} choice
 * @returns {ChatSides}
 */
export function sidesFrom(saved, choice) {
  if (!saved || typeof saved !== 'object') return startOf(choice);
  const { left, right, forms, page, off } = /** @type {Partial<ChatSides>} */ (saved);
  const seen = new Set();
  const known = (/** @type {unknown} */ ids) => (Array.isArray(ids) ? ids.filter(id => SIDE_ITEMS.includes(id) && !seen.has(id) && seen.add(id)) : []);
  const kept = Object.entries(forms ?? {}).filter(([id, form]) => FORMS[id]?.some(([value]) => value === form));
  const without = Object.entries(off ?? {}).filter(([id, parts]) => PARTS[id] && Array.isArray(parts)).map(([id, parts]) => [id, PARTS[id].map(([part]) => part).filter(part => parts.includes(part))]);
  return { left: known(left), right: known(right), forms: Object.fromEntries(kept), ...(typeof page === 'string' ? { page } : {}), ...(without.length ? { off: Object.fromEntries(without) } : {}) };
}

/** @param {ChatSides} sides @param {string} id @returns {Side | null} null while it's hidden */
export const sideOf = (sides, id) => (sides.left.includes(id) ? CHAT_SIDE.left : sides.right.includes(id) ? CHAT_SIDE.right : null);

/** How an item shows. @param {ChatSides} sides @param {string} id */
export const formOf = (sides, id) => sides.forms[id] ?? FORMS[id]?.[0][0] ?? '';

/** What an item leaves out. @param {ChatSides} sides @param {string} id @returns {readonly string[]} */
export const offOf = (sides, id) => sides.off?.[id] ?? [];

/** An item with a part of it, or without. @param {ChatSides} sides @param {string} id @param {string} part @returns {ChatSides} */
export function withPart(sides, id, part) {
  const { [id]: had = [], ...rest } = sides.off ?? {}, parts = had.includes(part) ? had.filter(x => x !== part) : [...had, part];
  const off = parts.length ? { ...rest, [id]: parts } : rest;
  return { ...sides, off: Object.keys(off).length ? off : undefined };
}

/** @param {ChatSides} sides @param {string} id @returns {ChatSides} */
export const withHidden = (sides, id) => ({ ...sides, left: sides.left.filter(x => x !== id), right: sides.right.filter(x => x !== id) });

/**
 * An item at a side, before another there, or last; it leaves the place it had. The same sides come back when nothing moves.
 * @param {ChatSides} sides @param {string} id @param {Side} side @param {string | null} [before]
 * @returns {ChatSides}
 */
export function withPlaced(sides, id, side, before = null) {
  const here = sides[side];
  if (here.includes(id)) {
    const moved = movedBefore(here, id, before);
    return moved === here ? sides : { ...sides, [side]: moved };
  }
  const rest = withHidden(sides, id);
  return { ...rest, [side]: movedBefore([...rest[side], id], id, before) };
}

/** @param {ChatSides} sides @param {string} id @param {string} form @returns {ChatSides} */
export const withForm = (sides, id, form) => ({ ...sides, forms: { ...sides.forms, [id]: form } });

/**
 * An item one up or down among those its side shows now: one with nothing to say isn't there, so passing it alone would
 * look like nothing happened. Null when there's nothing to pass.
 * @param {ChatSides} sides @param {string} id @param {boolean} up @param {(id: string) => boolean} shows
 * @returns {ChatSides | null}
 */
export function withStep(sides, id, up, shows) {
  const side = sideOf(sides, id);
  if (!side) return null;
  const all = sides[side], at = all.indexOf(id);
  const passed = up ? all.slice(0, at).findLast(shows) : all.slice(at + 1).find(shows);
  if (!passed) return null;
  return withPlaced(sides, id, side, up ? passed : all[all.indexOf(passed) + 1] ?? null);
}

/** Whether the prompts are marks at the left, which stand at the window's edge where a list has no room. @param {ChatSides} sides */
export const marksAtLeft = sides => sides.left.includes(SIDE_ITEM.contents) && formOf(sides, SIDE_ITEM.contents) === FORM.marks;
