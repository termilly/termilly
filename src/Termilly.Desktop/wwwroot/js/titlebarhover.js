// @ts-check
// Settings › Appearance › Layout › Hide the title bar (Normal only): the title bar takes no room, and is a bar in the
// middle, or the whole title bar (Toolbar style), over the terminals, while the mouse is at the window's top edge. Hidden,
// it is a short line there, amber while a terminal needs you, as Minimal's dock is (js/dock.js). In the third style the
// logo on the status bar or in the sidebar stands for it, and a click on that opens it (js/titlebaricon.js). It also stays while something in it is in use (js/titlebarhold.js, an open menu).

import { state, on, EVENTS } from './store.js';
import { anyOpen, onAnchoring } from './popups.js';
import { needsYou } from './dock.js';
import { canFocus } from './panelplaces.js';
import { byId, targetOf, refreshDockedPanels, TITLEBAR_ID, SIDEBAR_ID, WINDOW_BAR_ID, isWidthReached, FITTED_BAR, DOCK_SIDE, HOVER } from './dom.js';
import { edgeLine, markNeeds } from './edgeline.js';
import { scheduleFit } from './terminals.js';
import { titleBarHeld, onTitleBarHold, TITLEBAR_HOLD } from './titlebarhold.js';
import { mac, send } from './host.js';
import { MAC_LIGHTS } from './macwindow.js';
import { onTitleBarIcon, inTitleBarIcon, focusTitleBarIcon, markTitleBarIcon, openUnderIcon, leaveIcon } from './titlebaricon.js';
import { formNow, standAs, readyForm } from './toolbarform.js';
import { styleNow, titleBarHides as hides, opensFromLogo as underIcon, opensFromStatusBar } from './toolbarstyle.js';
import { setLastGroup } from './toolbar.js';
import { appTools } from './appmenu.js';
import { onDragEnded } from './toolbardrag.js';
import { PAGE } from './protocol.js';
import { SETTING_VALUES, WINDOW_ACTION } from './constants.js';

const { toolbarStyle, toolbarForm } = SETTING_VALUES;

/** How near the window's top edge the pointer shows it (px): under the terminals' own buttons, which start below. */
const WAKE_PX = 6;
/** How far past the bar's ends that edge still shows it (px), as the dock's does. */
const WAKE_ALONG_PX = 60;
/** How long after the pointer leaves it hides, as the dock does. */
const HIDE_AFTER_MS = 700;
/** The body's data-titlebar while the title bar hides itself: off the screen now, or over the terminals. */
const TITLEBAR = Object.freeze({ up: 'up', down: 'down' });
/** Six dots, on whole pixels. */
const GRIP = '<svg viewBox="0 0 6 10"><path d="M0 0h2v2H0zM4 0h2v2H4zM0 4h2v2H0zM4 4h2v2H4zM0 8h2v2H0zM4 8h2v2H4z"/></svg>';
/** What a click in it uses. */
const BUTTON = 'button';
/** The body's class while it comes at once, not sliding: something is about to be placed against it. */
const AT_ONCE = 'titlebar-now';

const body = document.body;
const titlebar = byId(TITLEBAR_ID);
titlebar.insertAdjacentHTML('afterbegin', `<span class="titlebar-grip" title="Move the window">${GRIP}</span>`);
const line = edgeLine();
line.dataset.side = DOCK_SIDE.top;

/** Whether the pointer brought it down, and hasn't been away long enough yet. */
let near = false;
/** Opened by the logo, with nothing in it used yet: it stays wherever the pointer goes. */
let opened = false;
let hideTimer = 0;
/** What macOS was last told of its traffic lights, which are the system's and not on the page. */
let lightsTold = '';

function draw() {
  if (!underIcon()) opened = false;
  const now = !hides() ? undefined : near || titleBarHeld() ? TITLEBAR.down : TITLEBAR.up;
  const roomChanged = !!now !== !!body.dataset.titlebar;
  const form = underIcon() ? formNow() : toolbarForm.bar;
  const opening = now === TITLEBAR.down && body.dataset.titlebar !== now;
  if (now) Object.assign(body.dataset, { titlebar: now, toolbarStyle: styleNow() });
  else {
    delete body.dataset.titlebar;
    delete body.dataset.toolbarStyle;
  }
  // Only as wide as what's in it (js/toolbar.js, css/titlebarhover.css).
  body.toggleAttribute(FITTED_BAR, !!now && styleNow() !== toolbarStyle.full);
  // Another form while it's off the screen (a broadcast's bar): that comes from its own place, not from the last one's.
  const changed = standAs(form);
  setLastGroup(opensFromStatusBar() ? appTools : null);
  if (changed && now === TITLEBAR.down) body.classList.add(AT_ONCE);
  if (opening || changed) readyForm(form);
  if (underIcon()) openUnderIcon(now === TITLEBAR.down, form);
  else leaveIcon();
  line.hidden = now !== TITLEBAR.up || underIcon();
  if (now !== TITLEBAR.down) body.classList.remove(AT_ONCE);
  placeLights();
  if (!roomChanged) return;
  refreshDockedPanels();
  scheduleFit();
}

/**
 * macOS: the lights go with the bar, and stand in it where the page keeps their room (platform.css .mac-lights); with a
 * title bar that stays, at its start as ever. Measured without the bar's slide, which moves it only for the eye.
 */
function placeLights() {
  if (!mac) return;
  const now = body.dataset.titlebar;
  const room = /** @type {HTMLElement | null} */ (titlebar.querySelector(`.${MAC_LIGHTS}`));
  // The whole title bar has them where they always are.
  // A form is many rows high: they stand in the middle of their own, its first.
  const middle = room && body.dataset.toolbarForm ? titlebar.clientTop + room.offsetTop + room.offsetHeight / 2 : titlebar.offsetHeight / 2;
  const at = now === TITLEBAR.down && room && body.hasAttribute(FITTED_BAR)
    ? { x: titlebar.offsetLeft + titlebar.clientLeft + room.offsetLeft, y: titlebar.offsetTop + middle } : {};
  const message = { action: now === TITLEBAR.up ? WINDOW_ACTION.hideLights : WINDOW_ACTION.showLights, ...at };
  const told = JSON.stringify(message);
  if (told === lightsTold || (!now && !lightsTold)) return;
  lightsTold = told;
  send(PAGE.window, message);
}

function show() {
  clearTimeout(hideTimer);
  hideTimer = 0;
  if (near) return;
  near = true;
  draw();
}

/** Hides it a moment from now, unless it's still in use then: that is looked at again a moment later. */
function hideSoon() {
  if (!near || opened || hideTimer) return;
  hideTimer = window.setTimeout(() => {
    hideTimer = 0;
    if (anyOpen() || titleBarHeld() || titlebar.matches(HOVER) || titlebar.contains(document.activeElement)) return hideSoon();
    near = false;
    draw();
  }, HIDE_AFTER_MS);
}

/** Whether the pointer is at the window's top edge, along the bar. @param {PointerEvent} e */
function atEdge(e) {
  if (underIcon() || e.clientY > WAKE_PX) return false;
  const box = titlebar.getBoundingClientRect();
  return e.clientX >= box.left - WAKE_ALONG_PX && e.clientX <= box.right + WAKE_ALONG_PX;
}

document.addEventListener('pointermove', e => {
  if (!body.dataset.titlebar) return;
  // A button held is a drag (text being selected up to the edge, a terminal moved), not a way to the title bar.
  if (titlebar.contains(targetOf(e)) || (!e.buttons && atEdge(e))) show();
  else hideSoon();
}, { passive: true });
document.documentElement.addEventListener('pointerleave', hideSoon);

// A menu opened by its keys hangs from a button here: the title bar is there first, in its place.
onAnchoring(anchor => {
  if (!body.dataset.titlebar || !titlebar.contains(anchor)) return;
  if (body.dataset.titlebar === TITLEBAR.up) body.classList.add(AT_ONCE);
  show();
  hideSoon();
});

// A search that ends takes the title bar with it, unless it ended with a click on something else in the title bar.
onTitleBarHold((by, held) => {
  if (by === TITLEBAR_HOLD.search && !held) {
    near = pressedHere;
    opened = false;
  }
  draw();
});
/** Whether the mouse button went down in the title bar just now. */
let pressedHere = false;
window.addEventListener('mousedown', e => {
  pressedHere = titlebar.contains(targetOf(e));
  if (isMenuLike() && !pressedHere && !inTitleBarIcon(targetOf(e))) close();
}, true);
window.addEventListener('mouseup', () => { pressedHere = false; }, true);

/** Under the logo and open, with no menu over it: a press elsewhere or Esc closes it, as it would a menu. */
const isMenuLike = () => underIcon() && near && !anyOpen();

function close() {
  near = opened = false;
  draw();
}

onTitleBarIcon(byKeys => {
  if (body.dataset.titlebar === TITLEBAR.down) return close();
  opened = true;
  show();
  if (byKeys) [.../** @type {NodeListOf<HTMLElement>} */ (titlebar.querySelectorAll(BUTTON))].find(b => canFocus(b) && !inTitleBarIcon(b))?.focus();
});
/** Something in it used, it goes as it does in the other styles: once the pointer and the menu are gone. */
function used() {
  if (!opened) return;
  opened = false;
  hideSoon();
}
titlebar.addEventListener('click', e => { if (targetOf(e).closest(BUTTON)) used(); });
// A drag's click never comes. It goes at once when it's over the group just docked; else the bar stays, as small as it is.
onDragEnded(isCovered => {
  if (isCovered) close();
  else if (!body.dataset.toolbarForm) return;
  else used();
});
// Before the terminal hears it, where Esc would stop an agent. A menu or the search over the bar has its own Esc.
window.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !isMenuLike() || titleBarHeld()) return;
  e.preventDefault();
  e.stopPropagation();
  if (titlebar.contains(document.activeElement)) focusTitleBarIcon();
  close();
}, true);

/** Whether any terminal waits for the user. */
function drawNeeds() {
  const needed = [...state.tabs.values()].some(needsYou);
  markNeeds(line, needed);
  markTitleBarIcon(needed);
}
for (const event of [EVENTS.workspaces, EVENTS.tab, EVENTS.agent]) on(event, drawNeeds);
// The sidebar opened or closed: the logo is somewhere else.
for (const event of [EVENTS.settings, EVENTS.sidebar]) on(event, draw);
// Closing, it slides to its width, and the rail's logo with it.
byId(SIDEBAR_ID).addEventListener('transitionend', e => { if (isWidthReached(e) && underIcon()) draw(); });
// The bar is in the middle: with the window's width, or its own, the lights in it move.
if (mac) {
  new ResizeObserver(placeLights).observe(titlebar);
  window.addEventListener('resize', placeLights);
}

// The status bar came or went, or the window's height changed: what opens from its logo is placed against it.
new ResizeObserver(() => { if (underIcon()) draw(); }).observe(byId(WINDOW_BAR_ID));
window.addEventListener('resize', () => { if (opensFromStatusBar() && body.dataset.titlebar === TITLEBAR.down) draw(); });

/** Applies the saved setting (main.js, after the layout). */
export function initTitleBarHover() {
  drawNeeds();
  draw();
}
