// @ts-check
// The user's own groups in the sidebar's list (drawn by js/owngrouprows.js): opening an item, its links, its text as it's
// typed, removing it, adding one by hand, and the groups' menus.

import { emit, state, persist, EVENTS } from './store.js';
import { ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { SEPARATOR } from './popups.js';
import { confirmDialog } from './dialogs.js';
import { systemClipboard } from './sysclipboard.js';
import { withFolded } from './sidebargrouprules.js';
import { ownGroups, ownGroup, ownItem, sidebarGroups, addOwnItem, changeOwnItem, typeOwnText, removeOwnItem, moveOwnItem, canMoveTo, deleteOwnGroup } from './owngroups.js';
import { findLink, openLink } from './owngrouplinks.js';
import { editOwnGroup } from './owngroupdialog.js';
import { OWN, FIELD, REMOVE_LABEL, opened } from './owngrouprows.js';
import { LIMIT, isEmpty, hasRoom } from './owngrouprules.js';

/** @typedef {import('./owngrouprows.js').Draft} Draft */
/** @typedef {HTMLInputElement | HTMLTextAreaElement} TextField */

const FIELDS = `[${OWN.field}]`;

/** The item being added by hand; null while none is. @type {Draft | null} */
let draft = null;
/** What was typed in the forms closed by opening another, by group. @type {Map<string, Draft>} */
const drafts = new Map();
export const ownDraft = () => draft;
/** The form was just opened: its first field gets the keys once it's drawn, which is a moment later. */
let opening = false;

const redraw = () => emit(EVENTS.sidebar);

/** @param {Element} from @param {string} attribute */
const valueOf = (from, attribute) => from.closest(`[${attribute}]`)?.getAttribute(attribute) ?? null;

/** @param {HTMLElement} list @param {string} name */
const fieldNamed = (list, name) => /** @type {TextField | undefined} */ ([...list.querySelectorAll(FIELDS)].find(el => el.getAttribute(OWN.field) === name));

/** What a field holds: the draft's part, or an item's text. @param {string} name */
const textIn = name => (name === FIELD.title || name === FIELD.text || name === FIELD.link ? draft?.[name] : ownItem(name)?.item.text) ?? '';

/** An item's title gets the keys when its x or link had them and was drawn anew: the x shows only while its item has them. @param {HTMLElement} list @param {string | null} id */
function backToItem(list, id) {
  if (!id || list.contains(document.activeElement)) return;
  const item = [...list.querySelectorAll(`[${OWN.item}]`)].find(el => el.getAttribute(OWN.item) === id);
  /** @type {HTMLElement | null | undefined} */ (item?.querySelector('.own-name'))?.focus({ preventScroll: true });
}

/**
 * Draws the list with what's typed in it kept, and the caret where it was: an item added over the one being changed
 * makes its box anew.
 * @param {HTMLElement} list
 * @param {() => void} draw
 */
export function keepingTyped(list, draw) {
  const had = /** @type {TextField | null} */ (document.activeElement?.closest?.(FIELDS) ?? null);
  const at = had && list.contains(had) ? { name: had.getAttribute(OWN.field) ?? '', start: had.selectionStart, end: had.selectionEnd } : null;
  const inItem = document.activeElement?.closest?.(`[${OWN.item}]`)?.getAttribute(OWN.item) ?? null;
  draw();
  for (const field of /** @type {NodeListOf<TextField>} */ (list.querySelectorAll(FIELDS))) {
    const text = textIn(field.getAttribute(OWN.field) ?? '');
    if (field.value !== text) field.value = text;
  }
  if (opening) {
    opening = false;
    fieldNamed(list, FIELD.title)?.focus();
    return;
  }
  const now = at && fieldNamed(list, at.name);
  if (!now) return backToItem(list, inItem);
  if (now === had) return;
  now.focus({ preventScroll: true });
  now.setSelectionRange(at.start, at.end);
}

/** Opens the form over a group's items. @param {string} group */
function startAdding(group) {
  opening = true;
  if (draft) drafts.set(draft.group, draft);
  draft = drafts.get(group) ?? { group, title: '', text: '', link: '', error: '' };
  const now = sidebarGroups();
  if (now.folded.includes(group)) {
    state.sidebar.groups = withFolded(now, group);
    persist();
  }
  redraw();
}

function stopAdding() {
  if (draft) drafts.delete(draft.group);
  draft = null;
  redraw();
}

/** Adds what's in the form, or says in it why it can't be. */
async function add() {
  const from = draft, group = ownGroup(from?.group);
  if (!from || !group) return;
  try {
    const { link } = from, links = link.trim() ? [await findLink(link)] : [];
    // Typed on while the address was looked for: what it says now counts.
    if (draft === from && from.link !== link) return add();
    const given = { title: from.title.trim(), text: from.text.trim(), links };
    if (isEmpty(given)) throw new Error('Give it a title, a text or a link.');
    const now = ownGroup(group.id);
    // Cancelled, or the group deleted, while the address was looked for.
    if (draft !== from || !now) return;
    if (!hasRoom(now, given)) throw new Error(`A group holds ${LIMIT.items} items. Remove some first.`);
    drafts.delete(from.group);
    draft = null;
    addOwnItem(now, given, false);
  } catch (e) {
    if (draft !== from) return;
    from.error = e instanceof Error ? e.message : String(e);
    redraw();
  }
}

/** @param {string} id */
function fold(id) {
  if (!opened.items.delete(id)) opened.items.add(id);
  changeOwnItem(id, { fresh: false });
}

/** A click on an item. @param {string} id @param {HTMLElement} target */
function onItem(id, target) {
  const link = valueOf(target, OWN.link), item = ownItem(id)?.item;
  if (!item) return;
  if (link !== null) {
    if (item.fresh) changeOwnItem(id, { fresh: false });
    openLink(item.links[Number(link)]);
  } else if (target.closest(`[${OWN.remove}]`)) removeOwnItem(id);
  else if (target.closest(`[${OWN.fold}]`)) fold(id);
}

/**
 * A click in one of the user's groups, but for its heading's; true when it was one.
 * @param {MouseEvent} e
 */
export function onOwnClick(e) {
  const target = targetOf(e);
  const id = valueOf(target, OWN.item), group = valueOf(target, OWN.add), all = valueOf(target, OWN.all);
  if (id) onItem(id, target);
  else if (group && draft?.group === group) stopAdding();
  else if (group) startAdding(group);
  else if (all) {
    opened.groups.add(all);
    redraw();
  } else if (target.closest(`[${OWN.cancel}]`)) stopAdding();
  else return !!target.closest(`[${OWN.form}]`);
  return true;
}

/** @param {string} id */
async function askToDelete(id) {
  const group = ownGroup(id);
  if (!group) return;
  const sure = await confirmDialog({ title: `Delete ${group.name}?`, body: 'Its items go with it. What they link to stays.', confirm: 'Delete' });
  if (sure) deleteOwnGroup(id);
}

/**
 * What a group's heading has in its menu, over the groups button's.
 * @param {string} id
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const ownHeadingItems = id => [
  { label: 'Edit group', icon: ICONS.settings, action: () => void editOwnGroup(id) },
  { label: 'Delete group', icon: ICONS.trash, danger: true, action: () => void askToDelete(id) },
];

/** @type {() => import('./popups.js').MenuItem} */
export const newGroupItem = () => ({ label: 'New group', icon: ICONS.plus, action: () => void editOwnGroup(null) });

/**
 * An item's menu; null when the event isn't on one.
 * @param {MouseEvent} e
 * @returns {import('./popups.js').MenuEntry[] | null}
 */
export function ownItemMenu(e) {
  const target = targetOf(e), at = ownItem(valueOf(target, OWN.item) ?? '');
  if (!at) return null;
  const { item, group } = at, link = item.links[Number(valueOf(target, OWN.link) ?? 0)], others = ownGroups().filter(g => g !== group && canMoveTo(g, item));
  /** @type {import('./popups.js').MenuEntry[]} */
  const line = link || others.length ? [SEPARATOR] : [];
  return [
    ...(link ? [{ label: 'Copy link', icon: ICONS.copy, action: () => void systemClipboard().writeText(link.name ?? link.to) }] : []),
    ...(others.length ? [{ label: 'Move to', icon: ICONS.move, submenu: () => others.map(g => ({ label: g.name, action: () => moveOwnItem(item.id, g.id) })) }] : []),
    ...line,
    { label: REMOVE_LABEL, icon: ICONS.cross, action: () => removeOwnItem(item.id) },
  ];
}

/** @param {Event} e */
function onTyped(e) {
  const field = /** @type {TextField | null} */ (targetOf(e).closest(FIELDS)), name = field?.getAttribute(OWN.field);
  if (!field || !name) return;
  if (name === FIELD.title || name === FIELD.text || name === FIELD.link) {
    if (draft) draft[name] = field.value;
  } else typeOwnText(name, field.value);
}

/** Keys in a field stay in it: Escape leaves it (the form closes), Ctrl+Enter adds. @param {KeyboardEvent} e */
function onFieldKey(e) {
  const field = targetOf(e).closest(FIELDS);
  if (!field) return;
  const form = /** @type {HTMLFormElement | null} */ (field.closest(`[${OWN.form}]`));
  if (e.key === 'Escape') {
    if (form) stopAdding();
    else /** @type {HTMLElement | null} */ (field.closest(`[${OWN.item}]`)?.querySelector('.own-name'))?.focus();
  } else if (e.key === 'Enter' && e.ctrlKey && form) form.requestSubmit();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

/** Hears what's typed in the groups in the sidebar's list. @param {HTMLElement} list */
export function wireOwnGroups(list) {
  list.addEventListener('input', onTyped);
  list.addEventListener('keydown', onFieldKey);
  // An item without a title goes by its text's first line: drawn again once the typing is over.
  list.addEventListener('change', e => { if (targetOf(e).closest(`[${OWN.item}]`)) redraw(); });
  list.addEventListener('submit', e => {
    if (!targetOf(e).closest(`[${OWN.form}]`)) return;
    e.preventDefault();
    void add();
  });
}
