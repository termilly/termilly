// @ts-check
// The sidebar's shortcuts, at its foot where Recently closed was: a row of buttons the user picks. A new terminal with a
// profile (Claude Code, Codex, a shell or a host), a snippet, any of the title bar's buttons, or Recently closed, which
// is the one there to start with. Added from the row's +, or by dragging a title bar button onto it (js/toolbar.js,
// js/shortcutdrag.js); each one's right-click moves, changes or removes it. With the sidebar closed, the rail stacks
// the same ones.

import { state, persist, on, EVENTS, wsById, SHORTCUT_KIND } from './store.js';
import { showMenu, SEPARATOR } from './popups.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { byId, targetOf } from './dom.js';
import { newTab } from './panes.js';
import { openPalette, PALETTE_VIEW } from './palette.js';
import { allSnippets, runSnippet } from './snippets.js';
import { workspaceSwatch } from './workspacelist.js';
import { patchHtml } from './patchdom.js';

/** @typedef {import('./store.js').Shortcut} Shortcut */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** What a shortcut shows and does: its name (its tooltip), its icon, and its click. */
/** @typedef {{ name: string, icon: string, run: () => unknown }} ShortcutView */

/** What a shortcut can be (store.js, which starts the row with Recently closed). */
export { SHORTCUT_KIND };
/** A title bar button's key when it has a command rather than an id (the splits). */
const COMMAND_KEY = 'command:';

/** The row at the sidebar's foot, and the rail's stack of the same shortcuts (index.html). */
export const strip = byId('shortcuts');
export const railStrip = byId('rail-shortcuts');

/** Where a dragged title bar button would go, while it's over the row (js/shortcutdrag.js): its place, and what to say. */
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

/** @param {Shortcut} sc @returns {ShortcutView | null} null when what it stands for is gone (a profile removed) */
function viewOf(sc) {
  if (sc.kind === SHORTCUT_KIND.history) return { name: 'Recently closed', icon: ICONS.history, run: () => openPalette({ filter: PALETTE_VIEW.closed }) };
  if (sc.kind === SHORTCUT_KIND.snippet) return { name: `Run ${sc.id}`, icon: ICONS.play, run: () => runPinned(sc) };
  if (sc.kind === SHORTCUT_KIND.profile) {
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
 * Runs the snippet a shortcut stands for: this computer's, or the repository's of that name where the terminal in
 * front works, never one of the other kind that happens to share its name.
 * @param {Shortcut} sc
 */
function runPinned(sc) {
  const snippet = allSnippets().find(s => s.name === sc.id && (!sc.scope || s.scope === sc.scope));
  if (snippet) void runSnippet(snippet);
}

// ---- Drawing ----

/** @param {Shortcut} sc @param {number} i */
function buttonHtml(sc, i) {
  const view = viewOf(sc);
  return view ? `<button class="sc-btn" data-shortcut="${i}" title="${escapeHtml(view.name)}">${view.icon}</button>` : '';
}

/** The row: the shortcuts, the place a dragged button would go, and + at the end. */
function stripHtml() {
  const buttons = state.shortcuts.map(buttonHtml);
  if (slot) buttons.splice(slot.at, 0, '<span class="sc-slot"></span>');
  const said = slot ? `<span class="sc-drop-label">${escapeHtml(slot.label)}</span>` : '';
  return `${buttons.join('')}${said}<span class="sc-grow"></span><button class="sc-add" data-shortcut-add title="Add a shortcut">${ICONS.plus}</button>`;
}

export function renderShortcuts() {
  strip.classList.toggle('drop', !!slot);
  patchHtml(strip, stripHtml());
  patchHtml(railStrip, state.shortcuts.map(buttonHtml).join(''));
}

/**
 * Shows where a dragged title bar button would go (null: it went away from the row).
 * @param {{ at: number, label: string } | null} at
 */
export function showSlot(at) {
  if (JSON.stringify(at) === JSON.stringify(slot)) return;
  slot = at;
  renderShortcuts();
}

function save() {
  persist();
  renderShortcuts();
}

// ---- Changing them ----

/** Where one like it is in the row: the same kind, the same one and of the same scope. @param {Shortcut} sc */
const indexOf = sc => state.shortcuts.findIndex(s => s.kind === sc.kind && s.id === sc.id && s.scope === sc.scope);

/**
 * Adds a shortcut at a place (the end by default); one already there moves there instead of coming twice.
 * @param {Shortcut} sc
 * @param {number} [at]
 */
export function addShortcut(sc, at = state.shortcuts.length) {
  const was = indexOf(sc);
  if (was >= 0) state.shortcuts.splice(was, 1);
  state.shortcuts.splice(Math.min(was >= 0 && was < at ? at - 1 : at, state.shortcuts.length), 0, sc);
  save();
}

/** Adds it, or takes it away when it's there already (a ticked row in the + menu). @param {Shortcut} sc */
function toggle(sc) {
  const i = indexOf(sc);
  if (i >= 0) removeShortcut(i);
  else addShortcut(sc);
}

/** @param {number} i */
export function removeShortcut(i) {
  state.shortcuts.splice(i, 1);
  save();
}

/** Moves one to another place in the row. @param {number} from @param {number} to */
export function moveShortcut(from, to) {
  const [sc] = state.shortcuts.splice(from, 1);
  state.shortcuts.splice(Math.max(0, Math.min(to, state.shortcuts.length)), 0, sc);
  save();
}

/** Whether one like it is there, for the + menu's ticks. @param {Shortcut} sc */
export const hasShortcut = sc => indexOf(sc) >= 0;

// ---- Menus ----

/** @param {Shortcut} sc @param {string} label @param {string} icon @returns {MenuEntry} */
const choice = (sc, label, icon) => ({ label, icon, picked: hasShortcut(sc), action: () => toggle(sc) });

/** What + offers: a new terminal with any profile, a snippet, any title bar button, and Recently closed. @returns {MenuEntry[]} */
function addItems() {
  const snippets = allSnippets();
  return [
    { label: 'New terminal', icon: ICONS.terminal, submenu: () => state.profiles.map(p => choice({ kind: SHORTCUT_KIND.profile, id: p.id }, p.name, badgeHtml(p, ''))) },
    { label: 'Snippet', icon: ICONS.play, submenu: () => (snippets.length ? snippets.map(s => choice({ kind: SHORTCUT_KIND.snippet, id: s.name, scope: s.scope }, s.name, ICONS.play))
      : [{ label: 'No snippets yet', disabled: true }]) },
    { label: 'Title bar button', icon: ICONS.plus, submenu: () => titleBarButtons().map(el => choice({ kind: SHORTCUT_KIND.tool, id: toolKey(el) }, toolName(el), toolIcon(el))) },
    SEPARATOR,
    choice({ kind: SHORTCUT_KIND.history }, 'Recently closed', ICONS.history),
  ];
}

/**
 * Where a new terminal shortcut opens: the workspace in front, or always the same one.
 * @param {number} i
 * @returns {MenuEntry}
 */
function opensInItem(i) {
  const sc = state.shortcuts[i];
  /** @param {string | undefined} ws */
  const set = ws => { state.shortcuts[i] = { ...sc, ws }; save(); };
  return {
    label: 'Opens in', icon: ICONS.terminal, submenu: () => [
      { label: 'The workspace you’re in', picked: !sc.ws, action: () => set(undefined) },
      ...state.workspaces.map(w => ({ label: w.name, icon: workspaceSwatch(w.color), picked: sc.ws === w.id, action: () => set(w.id) })),
    ],
  };
}

/** A shortcut's right-click. @param {number} i @param {boolean} down in the rail, where the row stands upright @param {MouseEvent} e */
function shortcutMenu(i, down, e) {
  const last = state.shortcuts.length - 1;
  showMenu([
    ...(state.shortcuts[i].kind === SHORTCUT_KIND.profile ? /** @type {MenuEntry[]} */ ([opensInItem(i), SEPARATOR]) : []),
    { label: down ? 'Move up' : 'Move left', disabled: i === 0, action: () => moveShortcut(i, i - 1) },
    { label: down ? 'Move down' : 'Move right', disabled: i === last, action: () => moveShortcut(i, i + 1) },
    SEPARATOR,
    { label: 'Add a shortcut', icon: ICONS.plus, submenu: addItems },
    { label: 'Remove from the sidebar', icon: ICONS.trash, danger: true, action: () => removeShortcut(i) },
  ], { x: e.clientX, y: e.clientY });
}

// ---- Events ----

/** @param {MouseEvent} e */
function onClick(e) {
  const add = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-shortcut-add]'));
  if (add) return showMenu(addItems(), add, { side: 'above' });
  const at = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-shortcut]'))?.dataset.shortcut;
  const sc = at === undefined ? undefined : state.shortcuts[Number(at)];
  if (sc) viewOf(sc)?.run();
}

for (const el of [strip, railStrip]) {
  el.addEventListener('click', onClick);
  el.addEventListener('contextmenu', e => {
    const at = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-shortcut]'))?.dataset.shortcut;
    e.preventDefault();
    if (at === undefined) showMenu(addItems(), { x: e.clientX, y: e.clientY });
    else shortcutMenu(Number(at), el === railStrip, e);
  });
  // A click mustn't take the keyboard from the terminal, as the title bar's buttons don't.
  el.addEventListener('mousedown', e => {
    if (targetOf(e).closest('button')) e.preventDefault();
  });
}

// Names change with the profiles, the snippets, the workspaces (Opens in) and the title bar's buttons' tooltips.
for (const event of [EVENTS.profiles, EVENTS.settings, EVENTS.workspaces]) on(event, renderShortcuts);

/** Draws them once the saved state is in (main.js). */
export function initShortcuts() {
  renderShortcuts();
}
