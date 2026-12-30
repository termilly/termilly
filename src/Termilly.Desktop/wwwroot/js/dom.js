// @ts-check
// Finding the page's own elements, typed for the checker. These are for elements the markup always has: a missing one
// is a bug in the markup, so nothing checks for it here (using it fails, as it would without these). Where an element
// may well be missing, query for it and check. Also dragging with the pointer, which several panels do the same way.

import { patchChildren, fragmentOf } from './patchdom.js';

/** The id of index.html's element the workspace's panes are in. */
export const WORKSPACE_ID = 'workspace';
/** xterm's element the cells are drawn in: its size over the terminal's columns and rows is a cell's. */
export const XTERM_SCREEN = '.xterm-screen';
/** A canvas's flat drawing (getContext). */
export const CANVAS_2D = '2d';
/** A ResizeObserver's box with an element's padding and border in it. */
export const BORDER_BOX = 'border-box';
/** The mouse coming over an element (it bubbles, unlike mouseenter). */
export const MOUSE_OVER = 'mouseover';
/** Comes before mouseover, for what has to be there when a tooltip shows. */
export const POINTER_OVER = 'pointerover';
/** The pointer coming onto an element, and leaving it (neither bubbles, unlike pointerover). */
export const POINTER_ENTER = 'pointerenter';
export const POINTER_LEAVE = 'pointerleave';
/** A tooltip's bold first line (js/tooltips.js), above its title's text: a row's whole name, say, when the row cuts it. */
export const TIP_HEAD_ATTR = 'data-tip-head';
/** What a file or folder dragged from the Files panel carries: its path (a terminal types it where it's dropped). */
export const PATH_DRAG = 'application/x-termilly-path';
/** What such a drag carries too when the files are on another computer (a server, a paired one): their paths aren't this one's. */
export const SERVER_PATHS = 'application/x-termilly-server-paths';
/** What a clip dragged from Clipboard carries: its id. */
export const CLIP_DRAG = 'application/x-termilly-clip';
/** What a task dragged from To do carries: its id. */
export const TASK_DRAG = 'application/x-termilly-task';
/** A drag that moves what it carries, as a task's does (to another place in its list, or to an agent). */
export const MOVE_EFFECT = 'move';

/**
 * Says changes to an element's text to a screen reader when it's idle (the tour's card, notes at the bottom).
 * @param {HTMLElement} el
 */
export const announce = el => el.setAttribute('aria-live', 'polite');
/** The mouse's middle button (its wheel), which closes a tab. */
const MIDDLE_BUTTON = 1;

/**
 * Runs fn when the middle button clicks el (closing a tab, as browsers do).
 * @param {HTMLElement} el
 * @param {(e: MouseEvent) => void} fn
 */
export function onMiddleClick(el, fn) {
  // Over something that scrolls, a middle press starts auto-scrolling on Windows, and then no auxclick comes.
  el.addEventListener('mousedown', e => { if (e.button === MIDDLE_BUTTON) e.preventDefault(); });
  el.addEventListener('auxclick', e => { if (e.button === MIDDLE_BUTTON) fn(e); });
}

/** The mouse's left and right buttons. */
const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;

/**
 * Whether a mouse press opens the right-click menu: the right button, or on a Mac Control with the left one.
 * @param {MouseEvent} e
 * @param {boolean} mac
 */
export const opensMenu = (e, mac) => e.button === RIGHT_BUTTON || (mac && e.ctrlKey && e.button === LEFT_BUTTON);

/**
 * Whether a selection lies wholly inside an element (where it starts and where it ends).
 * @param {Selection | null} selection
 * @param {HTMLElement} el
 * @returns {selection is Selection}
 */
export const selectionInside = (selection, el) =>
  !!selection && !selection.isCollapsed && el.contains(selection.anchorNode) && el.contains(selection.focusNode);

/**
 * Runs fn, then puts back the text selected inside `within` when fn cleared it (moving the keyboard focus does), the
 * same way round, so the menu that opens next can still copy it. A selection elsewhere stays as fn leaves it.
 * @param {HTMLElement} within
 * @param {() => void} fn
 */
export function keepingSelectionIn(within, fn) {
  const selection = within.ownerDocument.getSelection();
  if (!selectionInside(selection, within)) {
    fn();
    return;
  }
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  fn();
  if (selection.isCollapsed && anchorNode && focusNode) selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
}

/**
 * An element of index.html, by its id.
 * @param {string} id
 */
export const byId = id => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * The start of a panel's title: its title bar button's icon.
 * @param {HTMLElement} button
 */
export const titleIconHtml = button => `<span class="title-icon">${/** @type {Element} */ (button.firstElementChild).outerHTML}</span>`;

/**
 * The element a selector finds in `root`.
 * @param {ParentNode} root
 * @param {string} selector
 */
export const find = (root, selector) => /** @type {HTMLElement} */ (root.querySelector(selector));

/**
 * Brings a list's row into sight by scrolling the list alone. scrollIntoView also scrolls every box around it, even
 * ones with overflow hidden: a list taller than the room above the Chat box moved the whole window up.
 * @param {Pick<HTMLElement, 'scrollTop' | 'getBoundingClientRect'>} list
 * @param {Pick<Element, 'getBoundingClientRect'>} row
 */
export function scrollIntoList(list, row) {
  const box = list.getBoundingClientRect();
  const at = row.getBoundingClientRect();
  if (at.top < box.top) list.scrollTop -= box.top - at.top;
  else if (at.bottom > box.bottom) list.scrollTop += at.bottom - box.bottom;
}

/**
 * The form field (an input) a selector finds in `root`, for its value or checked state.
 * @param {ParentNode} root
 * @param {string} selector
 */
export const field = (root, selector) => /** @type {HTMLInputElement} */ (root.querySelector(selector));

/**
 * The element an event happened on (clicks, keys and input on the page's elements).
 * @param {Event} e
 */
export const targetOf = e => /** @type {HTMLElement} */ (e.target);

/**
 * Shows what went wrong in a form's error line (a dialog's .dialog-error, the rename field's), which starts hidden.
 * @param {HTMLElement} el
 * @param {string} text
 */
export function showError(el, text) {
  el.textContent = text;
  el.hidden = false;
}

/**
 * Follows a drag that started on `el` (its pointerdown `e`): `move` for each move, `done` once the button is let go.
 * @param {HTMLElement} el
 * @param {PointerEvent} e
 * @param {(ev: PointerEvent) => void} move
 * @param {() => void} [done]
 */
export function dragPointer(el, e, move, done) {
  el.setPointerCapture(e.pointerId);
  // Ends on release, or when the capture goes without one (the system cancelled the pointer): a grip that stays put
  // would otherwise keep resizing on a plain hover.
  const up = () => {
    el.removeEventListener('pointermove', move);
    for (const type of DRAG_ENDS) el.removeEventListener(type, up);
    done?.();
  };
  el.addEventListener('pointermove', move);
  for (const type of DRAG_ENDS) el.addEventListener(type, up);
}

/** How far an arrow key moves an edge that resizes what's over and under it, in px. */
export const EDGE_STEP_PX = 16;
/** Which way a key moves such an edge: -1 is up. @type {Readonly<Record<string, number>>} */
export const EDGE_KEYS = Object.freeze({ ArrowUp: -1, ArrowDown: 1 });

/**
 * Says to a screen reader how high what's under such an edge is, and what it can be.
 * @param {HTMLElement} edge
 * @param {{ least: number, now: number, most?: number }} heights
 */
export function describeEdge(edge, { least, now, most }) {
  edge.setAttribute('aria-valuemin', String(least));
  edge.setAttribute('aria-valuenow', String(now));
  if (most !== undefined) edge.setAttribute('aria-valuemax', String(most));
}

/** What ends a drag: the button let go, or the capture lost without it. */
const DRAG_ENDS = ['pointerup', 'lostpointercapture'];

/** The class of a docked panel's grip, on its left edge. */
export const DOCK_GRIP = 'files-grip';
/** What a docked panel's grip says on hover. */
const DOCK_GRIP_TITLE = 'Drag to resize';

/**
 * Fills a docked panel that redraws while it's resized (its layout changes with its width), keeping its grip: a grip
 * drawn anew mid-drag loses the pointer it holds, and the drag stops. The rest is patched (js/patchdom.js), not drawn
 * anew: it redraws as often as what it shows changes, and the row under the pointer would blink each time.
 * @param {HTMLElement} panel
 * @param {string} html everything but the grip
 */
export function fillDockedPanel(panel, html) {
  let grip = /** @type {HTMLElement | null} */ (panel.querySelector(`:scope > .${DOCK_GRIP}`));
  if (!grip) {
    grip = document.createElement('div');
    grip.className = DOCK_GRIP;
    grip.title = DOCK_GRIP_TITLE;
    panel.prepend(grip);
  }
  const now = fragmentOf(panel.ownerDocument, html);
  // The grip as it is, first, so the patch keeps it.
  now.prepend(grip.cloneNode(true));
  patchChildren(panel, now);
}

/** A docked panel's header, and the count on a title bar button. */
export const PANEL_HEAD = '.files-head';
export const TOOL_COUNT = '.tool-count';

/** A panel's class while it's on its way into a window of its own: not seen here, and it takes no room (app.css). */
export const DOCK_AWAY = 'dock-away';

/** The workspace's edges a panel can dock on. */
export const DOCK_SIDE = Object.freeze({ right: 'right', left: 'left', top: 'top', bottom: 'bottom' });
/** @param {string} side */
export const isAcross = side => side === DOCK_SIDE.top || side === DOCK_SIDE.bottom;
/**
 * Which side of its anchor a popover opens on: below it, or to its right (a submenu). Left and above are for the title
 * bar's buttons docked on the right or the bottom edge (js/popups.js).
 */
export const SIDE = Object.freeze({ below: 'below', right: 'right', left: 'left', above: 'above' });

/**
 * The window's edge nearest a point (a bar or dock dragged there).
 * @param {number} x
 * @param {number} y
 */
export function nearestEdge(x, y) {
  const edges = /** @type {[string, number][]} */ ([
    [DOCK_SIDE.top, y], [DOCK_SIDE.bottom, innerHeight - y], [DOCK_SIDE.left, x], [DOCK_SIDE.right, innerWidth - x],
  ]);
  return edges.reduce((near, edge) => (edge[1] < near[1] ? edge : near))[0];
}

/** The click that ends a drag on a button doesn't click it. */
export function swallowNextClick() {
  /** @param {MouseEvent} e */
  const swallow = e => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, true));
}


/** The title bar's buttons, New terminal to Settings (js/toolbar.js). */
export const TOOLBAR = '.toolbar';
/** The class of the toolbar's last group, Termilly's own menu (js/appmenu.js): it never docks elsewhere. */
export const APP_TOOLS = 'app-tools';
/** What matches an element the pointer is on. */
export const HOVER = ':hover';
/** The title bar's id (index.html): the strip, in Minimal. */
export const TITLEBAR_ID = 'titlebar';
/** The title bar's search box (index.html). */
export const SEARCH_BOX_ID = 'search-button';
/** The body's attribute while the title bar is a bar over the terminals, only as wide as what's in it (js/titlebarhover.js). */
export const FITTED_BAR = 'data-fitted-bar';
/**
 * How close to the window's edge a dragged title bar button docks its group there (px), whatever else is under it: the
 * Quick bar's row in the bottom-left corner (js/quickbardrag.js), or an open form of the toolbar (js/toolbardrag.js).
 */
export const DOCK_BAND_PX = 16;
/** What the title bar's buttons stand in while its logo opens them as tiles or a list (js/toolbarform.js). */
export const TOOLS_LIST = '.titlebar-tools-list';
/** The workspace on screen in the title bar (index.html): js/sidebar.js fills it in, Minimal makes it open the list. */
export const CRUMB_ID = 'crumb';

/** The sidebar's list of workspaces (index.html): this PC's (js/sidebar.js), then other computers' (js/remotepc.js). */
export const WORKSPACE_LIST_ID = 'ws-list';
/** The sidebar's id (index.html). */
export const SIDEBAR_ID = 'sidebar';
/** The icon rail's list of workspaces (index.html). */
export const RAIL_LIST_ID = 'ws-rail';
/** Whether an element's slide to another width has ended. @param {TransitionEvent} e */
export const isWidthReached = e => e.propertyName === 'width';
/** The sidebar's two forms: the open list, and the icon rail. */
export const SIDE_OPEN = '.side-open';
export const SIDE_RAIL = '.side-rail';
/** The groups under the workspaces (js/sidebargroups.js). */
export const SIDE_GROUPS = '.side-groups';
/** The title bar's Schedules button (index.html): js/scheduleswindow.js's, and its icon in the notification center. */
export const SCHEDULES_BUTTON_ID = 'schedules-button';
/**
 * The edge of the window the title bar's buttons are docked on, when `el` is one of them (else the top): what opens
 * from one of them opens away from that edge.
 * @param {Element} el
 */
export const barSideOf = el => /** @type {HTMLElement | null} */ (el.closest(TOOLBAR))?.dataset.side ?? DOCK_SIDE.top;

/** A box on the page (page pixels). @typedef {{ left: number, right: number, top: number, bottom: number }} Box */

/** Whether a point is on a box. @param {Box} box @param {number} x @param {number} y */
export const isInside = (box, x, y) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

/** Whether two boxes have some of the page in common. @param {Box} a @param {Box} b */
export const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The edge of `area` a point is nearest, if it's within `band` of it; null in the middle or outside.
 * @param {Box} area
 * @param {number} x
 * @param {number} y
 * @param {number} band
 * @returns {string | null}
 */
export function edgeAt(area, x, y, band) {
  if (!isInside(area, x, y)) return null;
  const [side, distance] = /** @type {[string, number][]} */ ([
    [DOCK_SIDE.right, area.right - x], [DOCK_SIDE.left, x - area.left], [DOCK_SIDE.top, y - area.top], [DOCK_SIDE.bottom, area.bottom - y],
  ]).reduce((near, edge) => (edge[1] < near[1] ? edge : near));
  return distance <= band ? side : null;
}

/**
 * Each docked panel's refresh (dockRight): the room it takes includes the gap between panes, which the layout sets.
 * @type {Set<() => void>}
 */
const dockedPanels = new Set();

/** The layout changed the gap between panes (Normal's 6px, Minimal's 1px line): the docked panels take their room again. */
export function refreshDockedPanels() {
  for (const refresh of dockedPanels) refresh();
}

/**
 * A panel docking on an edge, or leaving one: `change` gives the terminals their new room.
 * @typedef {(change: () => void, docking: { panel: HTMLElement, across: boolean, fromStart: boolean } | null) => void} DockChange
 */
/** @type {DockChange} */
let dockChange = change => change();

/** What a panel docking or leaving does with the terminals' room (js/layoutmotion.js moves them). @param {DockChange} fn */
export function onDockChange(fn) {
  dockChange = fn;
}

/**
 * A panel docked on an edge of the workspace, the right one unless `side` says otherwise (the Files panel, the
 * Notepad): the terminals end where it starts (its size and the gap between panes, in the CSS variable `dockVar` on
 * the workspace, with -left, -top or -bottom after it on those edges), and its grip resizes it, up to half the workspace.
 * @param {HTMLElement} panel
 * @param {{ dockVar: string, minWidth: number, minHeight?: number, side?: () => string, resized: () => void, dragged?: (size: number) => void }} how
 *   resized: after its size changed (it opened, closed, was dragged or squeezed); dragged: after a drag, its width
 *   (its height on the top or bottom edge)
 * @returns {() => void} what to call when it comes back from a window of its own (or leaves for one), or changes edge
 */
export function dockRight(panel, { dockVar, minWidth, minHeight = minWidth, side = () => DOCK_SIDE.right, resized, dragged }) {
  const workspace = byId(WORKSPACE_ID);
  // The gap as the terminals have it: Minimal's 1px line is set on the body, under the page's own 6px.
  const gap = () => parseFloat(getComputedStyle(workspace).getPropertyValue('--gap')) || 0;
  /** Whether it was docked when last seen; null before the first look, which is the page starting. @type {boolean | null} */
  let wasDocked = null;
  // In a window of its own (js/windows.js), on a workspace's page (js/workspacetools.js) or hidden, it takes no room here.
  const refresh = () => {
    const docked = !panel.hidden && !panel.classList.contains(DOCK_AWAY) && panel.parentElement === workspace;
    const now = side();
    const room = docked ? (isAcross(now) ? panel.offsetHeight : panel.offsetWidth) + gap() : 0;
    const take = () => {
      for (const edge of Object.values(DOCK_SIDE)) {
        workspace.style.setProperty(edge === DOCK_SIDE.right ? dockVar : `${dockVar}-${edge}`, `${edge === now ? room : 0}px`);
      }
    };
    // Only docking or leaving moves the terminals (js/layoutmotion.js); a drag on its grip follows the pointer.
    if (wasDocked !== null && wasDocked !== docked) {
      dockChange(take, docked ? { panel, across: isAcross(now), fromStart: now === DOCK_SIDE.left || now === DOCK_SIDE.top } : null);
    } else take();
    wasDocked = docked;
    resized();
  };
  new ResizeObserver(refresh).observe(panel);
  dockedPanels.add(refresh);
  panel.addEventListener('pointerdown', e => {
    if (!targetOf(e).classList.contains(DOCK_GRIP)) return;
    e.preventDefault();
    const now = side();
    const across = isAcross(now);
    const room = workspace.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const half = (across ? room.height : room.width) / 2;
    const least = across ? minHeight : minWidth;
    /** @param {PointerEvent} ev */
    const wanted = ev => (now === DOCK_SIDE.right ? box.right - ev.clientX : now === DOCK_SIDE.left ? ev.clientX - box.left
      : now === DOCK_SIDE.top ? ev.clientY - box.top : box.bottom - ev.clientY);
    dragPointer(targetOf(e), e, ev => {
      const size = `${Math.round(Math.min(half, Math.max(least, wanted(ev))))}px`;
      if (across) panel.style.height = size;
      else panel.style.width = size;
    }, () => dragged?.(across ? panel.offsetHeight : panel.offsetWidth));
  });
  return refresh;
}

/**
 * Lets `grip` resize the panel to its left (a window's file list), from `min` to `max` pixels wide.
 * @param {HTMLElement} grip
 * @param {HTMLElement} side
 * @param {number} min
 * @param {number} max
 */
export function resizeByGrip(grip, side, min, max) {
  grip.addEventListener('pointerdown', e => {
    e.preventDefault();
    const left = side.getBoundingClientRect().left;
    dragPointer(grip, e, ev => { side.style.width = `${Math.min(max, Math.max(min, ev.clientX - left))}px`; });
  });
}

/**
 * Moves a floating panel with the pointer, from a drag on its header (`e`), keeping it inside `within`.
 * @param {HTMLElement} floating
 * @param {PointerEvent} e
 * @param {DOMRect} within
 */
export function dragFloating(floating, e, within) {
  const start = floating.getBoundingClientRect();
  const dx = e.clientX - start.left;
  const dy = e.clientY - start.top;
  dragPointer(/** @type {HTMLElement} */ (e.currentTarget), e, ev => {
    const left = Math.min(Math.max(0, ev.clientX - dx - within.left), within.width - start.width);
    const top = Math.min(Math.max(0, ev.clientY - dy - within.top), within.height - start.height);
    Object.assign(floating.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
  });
}

/**
 * Sets an element's markup only when it changes, so an animation in it (a spinner) doesn't restart.
 * @param {HTMLElement} el
 * @param {string} html
 */
export function setHtmlIfChanged(el, html) {
  if (el.dataset.html === html) return;
  el.dataset.html = html;
  el.innerHTML = html;
}

/**
 * Types text into a text box where its caret is, as Ctrl+V there does: Ctrl+Z takes it back, and the box's input event
 * fires. Its own window's document when it's detached: the command acts on the focus there.
 * @param {HTMLTextAreaElement | HTMLInputElement} box
 * @param {string} text
 */
export function typeInto(box, text) {
  box.focus();
  box.ownerDocument.execCommand('insertText', false, text);
}

/** Whether an element's text is cut short. @param {Element} el */
const isCut = el => el.scrollWidth > el.clientWidth;

/**
 * Shows a name's whole text on hover, but only while it's cut short (its ellipsis shows): a short name needs no tooltip.
 * Checked as the pointer comes over it, since a pane's width, and so where the name is cut, changes all the time.
 * @param {HTMLElement} name the element whose text may be cut
 * @param {HTMLElement} [hovered] what the pointer comes over and gets the tooltip: the name itself by default
 */
export function fullNameWhenCut(name, hovered = name) {
  hovered.addEventListener('mouseenter', () => {
    // An empty title, not none: none would let an outer element's tooltip (the header's "Opened from") show over a
    // name that fits. The rest of the header still shows that one.
    hovered.title = isCut(name) ? name.textContent ?? '' : '';
  });
}

/**
 * The same for a list whose rows are drawn again and again: a row with its name cut short has it whole as its tooltip's
 * head, over what its title says. Set on pointerover, which comes before the mouseover that shows tooltips.
 * @param {HTMLElement} list
 * @param {string} rows
 * @param {string} names the name in a row
 */
export function fullNamesInRows(list, rows, names) {
  list.addEventListener(POINTER_OVER, e => {
    const row = targetOf(e).closest(rows);
    const name = row?.querySelector(names);
    if (!row || !name) return;
    if (isCut(name)) row.setAttribute(TIP_HEAD_ATTR, name.textContent ?? '');
    else row.removeAttribute(TIP_HEAD_ATTR);
  });
}

/** The title bar's left end, where the new version's notice is (update.js) and the toolbar docks after (toolbar.js). */
export const BRAND = '.brand';
