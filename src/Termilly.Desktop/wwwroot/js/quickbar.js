// @ts-check
// The Quick bar's buttons, at its foot where Recently closed was: a row of buttons the user picks. A new terminal with a
// profile (Claude Code, Codex, a shell or a host), a snippet, any of the title bar's buttons, Recently closed, or
// Discovered (the places found to open a terminal on, js/discovered.js); those two are there to start with. Added from the row's +, or by dragging a title bar button onto it (js/toolbar.js,
// js/quickbardrag.js); each one's right-click moves, changes or removes it. With the sidebar closed, the rail stacks
// the same ones.

import { state, persist, on, EVENTS, wsById, QUICK_KIND } from './store.js';
import { showMenu, SEPARATOR, SIDE } from './popups.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { byId, targetOf } from './dom.js';
import { newTab } from './panes.js';
import { openPalette, PALETTE_VIEW } from './palette.js';
import { allSnippets, runSnippet } from './snippets.js';
import { openSnippetPicker, snippetIcon } from './quickbarsnippets.js';
import { workspaceSwatch } from './workspacelist.js';
import { discoveredCount, DISCOVERED_ICON, DISCOVERED } from './discovered.js';
import { openDiscovered } from './discoveredmenu.js';
import { addComputer } from './remotepc.js';
import { patchHtml } from './patchdom.js';

/** @typedef {import('./store.js').QuickButton} QuickButton */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** What a button shows and does: its name (its tooltip), its icon, and its click. */
/** @typedef {{ name: string, icon: string, run: (button: HTMLElement) => unknown }} QuickView */

/** What a button can be (store.js, which starts the row with Recently closed). */
export { QUICK_KIND };
/** A title bar button's key when it has a command rather than an id (the splits). */
const COMMAND_KEY = 'command:';

/** The row at the sidebar's foot, the rail's stack of the same buttons, and Minimal's in its strip (index.html). */
export const strip = byId('quick-bar');
export const railStrip = byId('rail-quick-bar');
const titleStrip = byId('title-quick-bar');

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
  if (sc.kind === QUICK_KIND.snippet) return { name: `Run ${sc.id}`, icon: snippetIcon(sc.scope), run: () => runPinned(sc) };
  if (sc.kind === QUICK_KIND.profile) {
    const profile = state.profiles.find(p => p.id === sc.id);
    const ws = sc.ws ? wsById(sc.ws) : undefined;
    return profile ? {
      name: `New ${profile.name} terminal${ws ? ` in ${ws.name}` : ''}`, icon: badgeHtml(profile),
      run: () => newTab({ profile: profile.id, wsId: ws?.id }),
    } : null;
  }
  const el = toolByKey(sc.id);
  return el ? { name: toolName(el), icon: toolIcon(el), run: () => el.click() } : null;
}

/**
 * Discovered's list, by its button: above it in the row, beside it in the rail, under it in Minimal's strip.
 * @param {HTMLElement} button
 */
function showDiscovered(button) {
  openDiscovered(button, { side: besideBar(button).side, addComputer });
}

/**
 * Where a list opens by the Quick bar it came from: above the row, beside the rail, under Minimal's strip; by what
 * always shows there, as the buttons are drawn again (and may all go) while the list is open.
 * @param {HTMLElement} from a button of it, or the bar itself
 * @returns {{ anchor: HTMLElement, side: 'above' | 'below' | 'right' }}
 */
function besideBar(from) {
  if (railStrip.contains(from)) return { anchor: railStrip.parentElement ?? railStrip, side: SIDE.right };
  if (titleStrip.contains(from)) return { anchor: titleStrip.parentElement ?? titleStrip, side: SIDE.below };
  return { anchor: strip, side: SIDE.above };
}

/** The snippets' list, by the Quick bar + or the right-click was on. @param {HTMLElement} from */
function showSnippetPicker(from) {
  openSnippetPicker(besideBar(from).anchor, { side: besideBar(from).side, isOn: inQuickBar, toggle });
}

/**
 * Runs the snippet a button stands for: this computer's, or the repository's of that name where the terminal in
 * front works, never one of the other kind that happens to share its name.
 * @param {QuickButton} sc
 */
function runPinned(sc) {
  const snippet = allSnippets().find(s => s.name === sc.id && (!sc.scope || s.scope === sc.scope));
  if (snippet) void runSnippet(snippet);
}

// ---- Drawing ----

/** @param {QuickButton} sc @param {number} i */
function buttonHtml(sc, i) {
  const view = viewOf(sc);
  return view ? `<button class="qb-btn" data-quick="${i}" title="${escapeHtml(view.name)}">${view.icon}</button>` : '';
}

/** The row: the buttons, the place a dragged button would go, and + at the end. */
function stripHtml() {
  const buttons = state.quickBar.map(buttonHtml);
  if (slot) buttons.splice(slot.at, 0, '<span class="qb-slot"></span>');
  const said = slot ? `<span class="qb-drop-label">${escapeHtml(slot.label)}</span>` : '';
  return `${buttons.join('')}${said}<span class="qb-grow"></span><button class="qb-add" data-quick-add title="Add to the Quick bar">${ICONS.plus}</button>`;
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

/** Where one like it is in the row: the same kind, the same one and of the same scope. @param {QuickButton} sc */
const indexOf = sc => state.quickBar.findIndex(s => s.kind === sc.kind && s.id === sc.id && s.scope === sc.scope);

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

/** Moves one to another place in the row. @param {number} from @param {number} to */
export function moveInQuickBar(from, to) {
  const [sc] = state.quickBar.splice(from, 1);
  state.quickBar.splice(Math.max(0, Math.min(to, state.quickBar.length)), 0, sc);
  save();
}

/** Whether one like it is there, for the + menu's ticks. @param {QuickButton} sc */
export const inQuickBar = sc => indexOf(sc) >= 0;

// ---- Menus ----

/** @param {QuickButton} sc @param {string} label @param {string} icon @returns {MenuEntry} */
const choice = (sc, label, icon) => ({ label, icon, picked: inQuickBar(sc), action: () => toggle(sc) });

/**
 * What + offers: a new terminal with any profile, a snippet (in a list of its own, as there may be many), any title bar
 * button, Recently closed and Discovered.
 * @param {HTMLElement} from the + it opened from, or the Quick bar right-clicked: the snippets' list opens by it
 * @returns {MenuEntry[]}
 */
function addItems(from) {
  return [
    { label: 'New terminal', icon: ICONS.terminal, submenu: () => state.profiles.map(p => choice({ kind: QUICK_KIND.profile, id: p.id }, p.name, badgeHtml(p, ''))) },
    { label: 'Snippet', icon: ICONS.snippet, action: () => showSnippetPicker(from) },
    { label: 'Title bar button', icon: ICONS.titleBar, submenu: () => titleBarButtons().map(el => choice({ kind: QUICK_KIND.tool, id: toolKey(el) }, toolName(el), toolIcon(el))) },
    SEPARATOR,
    choice({ kind: QUICK_KIND.history }, 'Recently closed', ICONS.history),
    choice({ kind: QUICK_KIND.discovered }, DISCOVERED, DISCOVERED_ICON),
  ];
}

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
 * A button's right-click.
 * @param {number} i
 * @param {HTMLElement} bar the row, the rail (where it stands upright) or Minimal's strip
 * @param {MouseEvent} e
 */
function buttonMenu(i, bar, e) {
  const down = bar === railStrip;
  const last = state.quickBar.length - 1;
  showMenu([
    ...(state.quickBar[i].kind === QUICK_KIND.profile ? /** @type {MenuEntry[]} */ ([opensInItem(i), SEPARATOR]) : []),
    { label: down ? 'Move up' : 'Move left', icon: down ? ICONS.chevronUp : ICONS.chevronLeft, disabled: i === 0, action: () => moveInQuickBar(i, i - 1) },
    { label: down ? 'Move down' : 'Move right', icon: down ? ICONS.chevronDown : ICONS.chevronRight, disabled: i === last, action: () => moveInQuickBar(i, i + 1) },
    SEPARATOR,
    { label: 'Add to the Quick bar', icon: ICONS.plus, submenu: () => addItems(bar) },
    { label: 'Remove from the Quick bar', icon: ICONS.trash, danger: true, action: () => removeFromQuickBar(i) },
  ], { x: e.clientX, y: e.clientY });
}

// ---- Events ----

/** @param {MouseEvent} e */
function onClick(e) {
  const add = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-quick-add]'));
  if (add) return showMenu(addItems(add), add, { side: SIDE.above });
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-quick]'));
  const sc = button ? state.quickBar[Number(button.dataset.quick)] : undefined;
  if (button && sc) viewOf(sc)?.run(button);
}

for (const el of [strip, railStrip, titleStrip]) {
  el.addEventListener('click', onClick);
  el.addEventListener('contextmenu', e => {
    const at = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-quick]'))?.dataset.quick;
    e.preventDefault();
    if (at === undefined) showMenu(addItems(el), { x: e.clientX, y: e.clientY });
    else buttonMenu(Number(at), el, e);
  });
  // A click mustn't take the keyboard from the terminal, as the title bar's buttons don't.
  el.addEventListener('mousedown', e => {
    if (targetOf(e).closest('button')) e.preventDefault();
  });
}

// Names change with the profiles, the snippets, the workspaces (Opens in) and the title bar's buttons' tooltips.
for (const event of [EVENTS.profiles, EVENTS.settings, EVENTS.workspaces]) on(event, renderQuickBar);

/** Draws them once the saved state is in (main.js). */
export function initQuickBar() {
  renderQuickBar();
}
