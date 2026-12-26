// @ts-check
// Settings › Appearance › Layout › Hide the title bar (Normal only): the title bar takes no room, and is a bar in the
// middle, or the whole title bar (Toolbar style), over the terminals, while the mouse is at the window's top edge. Hidden, it is a short line there, amber while a terminal needs
// you, as Minimal's dock is (js/dock.js). It also stays while something in it is in use (js/titlebarhold.js, an open menu).

import { state, on, EVENTS } from './store.js';
import { anyOpen, onAnchoring } from './popups.js';
import { needsYou } from './dock.js';
import { isMinimal } from './panebar.js';
import { byId, targetOf, refreshDockedPanels, TITLEBAR_ID, DOCK_SIDE, HOVER } from './dom.js';
import { edgeLine, markNeeds } from './edgeline.js';
import { scheduleFit } from './terminals.js';
import { titleBarHeld, onTitleBarHold, TITLEBAR_HOLD } from './titlebarhold.js';
import { mac, send } from './host.js';
import { MAC_LIGHTS } from './macwindow.js';
import { PAGE } from './protocol.js';
import { SETTING_VALUES, WINDOW_ACTION } from './constants.js';

const { toolbarStyle } = SETTING_VALUES;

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
/** The body's class while it comes at once, not sliding: something is about to be placed against it. */
const AT_ONCE = 'titlebar-now';

const body = document.body;
const titlebar = byId(TITLEBAR_ID);
titlebar.insertAdjacentHTML('afterbegin', `<span class="titlebar-grip" title="Move the window">${GRIP}</span>`);
const line = edgeLine();
line.dataset.side = DOCK_SIDE.top;

/** Whether the pointer brought it down, and hasn't been away long enough yet. */
let near = false;
let hideTimer = 0;
/** What macOS was last told of its traffic lights, which are the system's and not on the page. */
let lightsTold = '';

/** How it shows while it hides itself: SETTING_VALUES.toolbarStyle. */
const styleNow = () => (state.settings.interface.toolbarStyle === toolbarStyle.full ? toolbarStyle.full : toolbarStyle.floating);

const hides = () => !isMinimal() && !!state.settings.interface.hideTitleBar;

function draw() {
  const now = !hides() ? undefined : near || titleBarHeld() ? TITLEBAR.down : TITLEBAR.up;
  const roomChanged = !!now !== !!body.dataset.titlebar;
  if (now) Object.assign(body.dataset, { titlebar: now, toolbarStyle: styleNow() });
  else {
    delete body.dataset.titlebar;
    delete body.dataset.toolbarStyle;
  }
  line.hidden = now !== TITLEBAR.up;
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
  const at = now === TITLEBAR.down && room && body.dataset.toolbarStyle === toolbarStyle.floating
    ? { x: titlebar.offsetLeft + titlebar.clientLeft + room.offsetLeft, y: titlebar.offsetTop + titlebar.offsetHeight / 2 } : {};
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
  if (!near || hideTimer) return;
  hideTimer = window.setTimeout(() => {
    hideTimer = 0;
    if (anyOpen() || titleBarHeld() || titlebar.matches(HOVER) || titlebar.contains(document.activeElement)) return hideSoon();
    near = false;
    draw();
  }, HIDE_AFTER_MS);
}

/** Whether the pointer is at the window's top edge, along the bar. @param {PointerEvent} e */
function atEdge(e) {
  if (e.clientY > WAKE_PX) return false;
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
  if (by === TITLEBAR_HOLD.search && !held) near = pressedHere;
  draw();
});
/** Whether the mouse button went down in the title bar just now. */
let pressedHere = false;
window.addEventListener('mousedown', e => { pressedHere = titlebar.contains(targetOf(e)); }, true);
window.addEventListener('mouseup', () => { pressedHere = false; }, true);

/** Whether any terminal waits for the user. */
const drawNeeds = () => markNeeds(line, [...state.tabs.values()].some(needsYou));
for (const event of [EVENTS.workspaces, EVENTS.tab, EVENTS.agent]) on(event, drawNeeds);
on(EVENTS.settings, draw);
// The bar is in the middle: with the window's width, or its own, the lights in it move.
if (mac) {
  new ResizeObserver(placeLights).observe(titlebar);
  window.addEventListener('resize', placeLights);
}

/** Applies the saved setting (main.js, after the layout). */
export function initTitleBarHover() {
  drawNeeds();
  draw();
}
