// @ts-check
// The Quick bar's buttons, at its foot where Recently closed was: a row of buttons the user picks. A new terminal with a
// profile (Claude Code, Codex, a shell or a host), any of the title bar's buttons, Recently closed,
// Discovered (the places found to open a terminal on, js/discovered.js), the layout switch, the theme picker or Usage. What it
// starts with is in store.js. Added from the row's +, by dragging a title bar button onto it or from that button's
// right-click (js/toolbar.js, js/quickbardrag.js); each one's right-click moves, changes or removes it. With the sidebar closed, the rail stacks
// the same ones.

import { state, persist, on, EVENTS, wsById, QUICK_KIND } from './store.js';
import { showMenu, openFrom, SEPARATOR, SIDE, HINT_CHECK } from './popups.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { byId, targetOf } from './dom.js';
import { newTab } from './panes.js';
import { openPalette, PALETTE_VIEW } from './palette.js';
import { workspaceSwatch } from './workspacelist.js';
import { discoveredCount, DISCOVERED_ICON, DISCOVERED } from './discovered.js';
import { openDiscovered } from './discoveredmenu.js';
import { addComputer } from './addcomputer.js';
import { patchHtml } from './patchdom.js';
import { isMinimal, LAYOUT_SETTING } from './panebar.js';
import { setSetting } from './preferences.js';
import { SETTING_VALUES } from './constants.js';
import { toggleThemePicker } from './themepicker.js';
import { isUsageOpen, openUsage, toggleUsage, usageButton } from './usagewindow.js';
import { pinEntry } from './quickbarpin.js';

/** @typedef {import('./store.js').QuickButton} QuickButton */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** What a button shows and does: its name (its tooltip), its icon, its click, and whether what it opens is open. */
/** @typedef {{ name: string, icon: string, run: (button: HTMLElement) => unknown, open?: boolean }} QuickView */

/** What a button can be (store.js, with what the row starts with). */
export { QUICK_KIND };
/** A title bar button's key when it has a command rather than an id (the splits). */
const COMMAND_KEY = 'command:';
/** The layout switch's name in the + menu. */
const LAYOUT_SWITCH = 'Normal/Minimal layout';
/** The theme picker's name, on its button and in the + menu. */
const THEMES_LABEL = 'Appearance';
/** The Usage window's name in the + menu. */
const USAGE_LABEL = 'Usage';
/** Minimal's own switch for showing the Quick bar. */
const MINIMAL_QUICK_BAR_SETTING = 'interface.minimalQuickBar';
const { layout } = SETTING_VALUES;

/** The row at the sidebar's foot, the rail's stack of the same buttons, and Minimal's in its strip (index.html). */
export const strip = byId('quick-bar');
export const railStrip = byId('rail-quick-bar');
export const titleStrip = byId('title-quick-bar');

/** Where a dragged title bar button would go, while it's over the row (js/quickbardrag.js): its place, and what to say. */
/** @type {{ at: number, label: string } | null} */
let slot = null;

// ---- The title bar's buttons ----

/** The title bar's buttons, wherever their groups are docked. */
export const titleBarButtons = () => [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.toolbar > .tool'))];

/** A title bar button's key: its id, or its command (the splits have no id). @param {HTMLElement} el */
export const toolKey = el => el.id || (el.dataset.command ? COMMAND_KEY + el.dataset.command : '');

/** @param {string | undefined} key */
const toolByKey = key => titleBarButtons().find(el => toolKey(el) === key);

/**
 * A title bar button's name: its tooltip, without its keys or what it counts ("Notification center: 2 notifications").
 * @param {HTMLElement} el
 */
export const toolName = el => (el.dataset.tip || el.title || '').replace(/\s*\(.*$/, '').replace(/:.*$/, '');

/** A button's icon, as markup. @param {HTMLElement} el */
export const toolIcon = el => el.querySelector('svg')?.outerHTML ?? '';

// ---- What each one is ----

/** @param {QuickButton} sc @returns {QuickView | null} null when what it stands for is gone (a profile removed) */
function viewOf(sc) {
  if (sc.kind === QUICK_KIND.history) return { name: 'Recently closed', icon: ICONS.history, run: () => openPalette({ filter: PALETTE_VIEW.closed }) };
  if (sc.kind === QUICK_KIND.discovered) return { name: `${DISCOVERED}: ${discoveredCount()} places`, icon: DISCOVERED_ICON, run: showDiscovered };
  if (sc.kind === QUICK_KIND.layout) return layoutSwitch();
  if (sc.kind === QUICK_KIND.theme) return { name: THEMES_LABEL, icon: ICONS.appearance, run: from => toggleThemePicker(from, besideBar(from)) };
  if (sc.kind === QUICK_KIND.usage) return { ...usageButton(), open: isUsageOpen(), run: from => toggleUsage(from, besideBar(from)) };
  if (sc.kind === QUICK_KIND.profile) {
    const profile = state.profiles.find(p => p.id === sc.id);
    const ws = sc.ws ? wsById(sc.ws) : undefined;
    return profile ? {
      name: `New ${profile.name} terminal${ws ? ` in ${ws.name}` : ''}`, icon: badgeHtml(profile),
      run: () => newTab({ profile: profile.id, wsId: ws?.id }),
    } : null;
  }
  const el = toolByKey(sc.id);
  // What the title bar's button opens (its menu, a panel) hangs from this copy, where the click was.
  return el ? { name: toolName(el), icon: toolIcon(el), run: from => openFrom(el, from, besideBar(from), () => el.click()) } : null;
}

/** The layout switch: it goes to the other layout, and says which. @returns {QuickView} */
function layoutSwitch() {
  const to = isMinimal() ? layout.normal : layout.minimal;
  return { name: `Switch to ${to === layout.minimal ? 'Minimal' : 'Normal'}`, icon: ICONS.layout, run: () => setSetting(LAYOUT_SETTING, to) };
}

/**
 * Discovered's list, by its button: above it in the row, beside it in the rail, under it in Minimal's strip.
 * @param {HTMLElement} button
 */
function showDiscovered(button) {
  openDiscovered(button, { side: besideBar(button), addComputer });
}

/**
 * Where a list opens by a Quick bar button: above the row, beside the rail, under Minimal's strip.
 * @param {HTMLElement} from
 * @returns {'above' | 'below' | 'right'}
 */
const besideBar = from => (railStrip.contains(from) ? SIDE.right : titleStrip.contains(from) ? SIDE.below : SIDE.above);

// ---- Drawing ----

/** @param {QuickButton} sc @param {number} i */
function buttonHtml(sc, i) {
  const view = viewOf(sc);
  return view ? `<button class="qb-btn${view.open ? ' open' : ''}" data-quick="${i}" title="${escapeHtml(view.name)}">${view.icon}</button>` : '';
}

/** The row: the buttons, the place a dragged button would go, and the empty square that adds one, right after them. */
function stripHtml() {
  const buttons = state.quickBar.map(buttonHtml);
  if (slot) buttons.splice(slot.at, 0, '<span class="qb-slot"></span>');
  const said = slot ? `<span class="qb-drop-label">${escapeHtml(slot.label)}</span>` : '';
  return `${buttons.join('')}${said}<button class="qb-add" data-quick-add title="Add to the Quick bar" aria-label="Add to the Quick bar"></button>`;
}

export function renderQuickBar() {
  strip.classList.toggle('drop', !!slot);
  patchHtml(strip, stripHtml());
  const buttons = state.quickBar.map(buttonHtml).join('');
  patchHtml(railStrip, buttons);
  patchHtml(titleStrip, buttons);
}

/**
 * Shows where a dragged title bar button would go (null: it went away from the row).
 * @param {{ at: number, label: string } | null} at
 */
export function showSlot(at) {
  if (JSON.stringify(at) === JSON.stringify(slot)) return;
  slot = at;
  renderQuickBar();
}

function save() {
  persist();
  renderQuickBar();
}

// ---- Changing them ----

/** Where one like it is in the row: the same kind and the same one. @param {QuickButton} sc */
const indexOf = sc => state.quickBar.findIndex(s => s.kind === sc.kind && s.id === sc.id);

/**
 * Adds a button at a place (the end by default); one already there moves there instead of coming twice.
 * @param {QuickButton} sc
 * @param {number} [at]
 */
export function addToQuickBar(sc, at = state.quickBar.length) {
  const was = indexOf(sc);
  if (was >= 0) state.quickBar.splice(was, 1);
  state.quickBar.splice(Math.min(was >= 0 && was < at ? at - 1 : at, state.quickBar.length), 0, sc);
  save();
}

/** Adds it, or takes it away when it's there already (a ticked row in the + menu). @param {QuickButton} sc */
function toggle(sc) {
  const i = indexOf(sc);
  if (i >= 0) removeFromQuickBar(i);
  else addToQuickBar(sc);
}

/** @param {number} i */
export function removeFromQuickBar(i) {
  state.quickBar.splice(i, 1);
  save();
}

/** Takes every button off the row; + adds them back. */
export function clearQuickBar() {
  state.quickBar.splice(0);
  save();
}

/** Moves one to another place in the row. @param {number} from @param {number} to */
export function moveInQuickBar(from, to) {
  const [sc] = state.quickBar.splice(from, 1);
  state.quickBar.splice(Math.max(0, Math.min(to, state.quickBar.length)), 0, sc);
  save();
}

/** Whether one like it is there, for the + menu's ticks. @param {QuickButton} sc */
export const inQuickBar = sc => indexOf(sc) >= 0;

/**
 * A title bar button's right-click entry (js/toolbar.js): pin it to the Quick bar, or unpin it when it's there
 * already; null for a button the Quick bar can't hold. The same button as + offers under Title bar button. Pinned in
 * Minimal with its Quick bar hidden, the Quick bar is shown again, or the pin would seem to do nothing.
 * @param {HTMLElement} el
 * @returns {MenuEntry | null}
 */
export function quickBarItemFor(el) {
  const key = toolKey(el);
  if (!key) return null;
  /** @type {QuickButton} */
  const sc = { kind: QUICK_KIND.tool, id: key };
  const pin = () => {
    addToQuickBar(sc);
    if (isMinimal() && state.settings.interface.minimalQuickBar === false) setSetting(MINIMAL_QUICK_BAR_SETTING, true);
  };
  return pinEntry({ pinned: inQuickBar(sc), icon: ICONS.pin, pin, placeNow: () => indexOf(sc), removeAt: removeFromQuickBar });
}

// ---- Menus ----

/**
 * One that's on the Quick bar or not: its own icon always, a tick at its end when it's on.
 * @param {QuickButton} sc @param {string} label @param {string} icon @returns {MenuEntry}
 */
const choice = (sc, label, icon) => ({ label, icon, picked: inQuickBar(sc), pickHint: HINT_CHECK, action: () => toggle(sc) });

/**
 * What + offers: a new terminal with any profile, any title bar button, and the built-in items: Recently closed,
 * Discovered, the layout switch, the theme picker and Usage.
 * @returns {MenuEntry[]}
 */
function addItems() {
  return [
    { label: 'New terminal', icon: ICONS.terminal, submenu: () => state.profiles.map(p => choice({ kind: QUICK_KIND.profile, id: p.id }, p.name, badgeHtml(p))) },
    { label: 'Title bar button', icon: ICONS.titleBar, submenu: () => titleBarButtons().map(el => choice({ kind: QUICK_KIND.tool, id: toolKey(el) }, toolName(el), toolIcon(el))) },
    SEPARATOR,
    choice({ kind: QUICK_KIND.history }, 'Recently closed', ICONS.history),
    choice({ kind: QUICK_KIND.discovered }, DISCOVERED, DISCOVERED_ICON),
    choice({ kind: QUICK_KIND.layout }, LAYOUT_SWITCH, ICONS.layout),
    choice({ kind: QUICK_KIND.theme }, THEMES_LABEL, ICONS.appearance),
    choice({ kind: QUICK_KIND.usage }, USAGE_LABEL, usageButton().icon),
  ];
}

/** The right-click's last row, on a button or the row's empty space. @returns {MenuEntry} */
const clearItem = () => ({ label: 'Clear the Quick bar', icon: ICONS.trash, danger: true, disabled: !state.quickBar.length, action: clearQuickBar });

/**
 * Where a new terminal button opens: the workspace in front, or always the same one.
 * @param {number} i
 * @returns {MenuEntry}
 */
function opensInItem(i) {
  const sc = state.quickBar[i];
  /** @param {string | undefined} ws */
  const set = ws => { state.quickBar[i] = { ...sc, ws }; save(); };
  return {
    label: 'Opens in', icon: ICONS.terminal, submenu: () => [
      { label: 'The workspace you’re in', picked: !sc.ws, action: () => set(undefined) },
      ...state.workspaces.map(w => ({ label: w.name, icon: workspaceSwatch(w.color), picked: sc.ws === w.id, action: () => set(w.id) })),
    ],
  };
}

/**
 * A button's right-click: where a terminal button opens, taking it off, and clearing the row. Buttons are rearranged by dragging them
 * (js/quickbardrag.js), and added with the row's +.
 * @param {number} i
 * @param {MouseEvent} e
 */
function buttonMenu(i, e) {
  showMenu([
    ...(state.quickBar[i].kind === QUICK_KIND.profile ? /** @type {MenuEntry[]} */ ([opensInItem(i), SEPARATOR]) : []),
    { label: 'Remove from the Quick bar', icon: ICONS.trash, danger: true, action: () => removeFromQuickBar(i) },
    clearItem(),
  ], { x: e.clientX, y: e.clientY });
}

// ---- Events ----

/** @param {MouseEvent} e */
function onClick(e) {
  const add = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-quick-add]'));
  if (add) return showMenu(addItems(), add, { side: SIDE.above });
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-quick]'));
  const sc = button ? state.quickBar[Number(button.dataset.quick)] : undefined;
  if (button && sc) viewOf(sc)?.run(button);
}

for (const el of [strip, railStrip, titleStrip]) {
  el.addEventListener('click', onClick);
  el.addEventListener('contextmenu', e => {
    const at = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-quick]'))?.dataset.quick;
    e.preventDefault();
    if (at === undefined) showMenu([...addItems(), SEPARATOR, clearItem()], { x: e.clientX, y: e.clientY });
    else buttonMenu(Number(at), e);
  });
  // A click mustn't take the keyboard from the terminal, as the title bar's buttons don't.
  el.addEventListener('mousedown', e => {
    if (targetOf(e).closest('button')) e.preventDefault();
  });
}

// Names change with the profiles, the workspaces (Opens in) and the title bar's buttons' tooltips.
for (const event of [EVENTS.profiles, EVENTS.settings, EVENTS.workspaces]) on(event, renderQuickBar);
// The Usage button says the limits and warns in its colour: it follows them.
for (const event of [EVENTS.planChanged, EVENTS.usageWindow]) on(event, () => { if (inQuickBar({ kind: QUICK_KIND.usage })) renderQuickBar(); });

/** A notification about a limit was clicked: the window opens by its button, where one shows. */
on(EVENTS.openUsage, () => {
  const at = state.quickBar.findIndex(b => b.kind === QUICK_KIND.usage);
  const button = [strip, railStrip, titleStrip].map(el => /** @type {HTMLElement | null} */ (el.querySelector(`[data-quick="${at}"]`))).find(b => b?.offsetParent) ?? null;
  openUsage(button, button ? besideBar(button) : SIDE.above);
});

/** Draws them once the saved state is in (main.js). */
export function initQuickBar() {
  renderQuickBar();
}
