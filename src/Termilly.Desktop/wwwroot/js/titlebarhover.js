// @ts-check
// Settings › Appearance › Layout › Hide the title bar (Normal only): the title bar takes no room, and slides over the
// terminals while the mouse is at the window's top edge. Hidden, it is a short line there, amber while a terminal needs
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
import { PAGE } from './protocol.js';
import { WINDOW_ACTION } from './constants.js';

/** How near the window's top edge the pointer shows it (px): under the terminals' own buttons, which start below. */
const WAKE_PX = 6;
/** How long after the pointer leaves it hides, as the dock does. */
const HIDE_AFTER_MS = 700;
/** The body's data-titlebar while the title bar hides itself: off the screen now, or over the terminals. */
const TITLEBAR = Object.freeze({ up: 'up', down: 'down' });
/** The body's class while it comes at once, not sliding: something is about to be placed against it. */
const AT_ONCE = 'titlebar-now';

const body = document.body;
const titlebar = byId(TITLEBAR_ID);
const line = edgeLine();
line.dataset.side = DOCK_SIDE.top;

/** Whether the pointer brought it down, and hasn't been away long enough yet. */
let near = false;
let hideTimer = 0;
/** Whether macOS shows its traffic lights, which are the system's and not on the page. */
let lights = true;

const hides = () => !isMinimal() && !!state.settings.interface.hideTitleBar;

function draw() {
  const now = !hides() ? undefined : near || titleBarHeld() ? TITLEBAR.down : TITLEBAR.up;
  const roomChanged = !!now !== !!body.dataset.titlebar;
  if (now) body.dataset.titlebar = now;
  else delete body.dataset.titlebar;
  line.hidden = now !== TITLEBAR.up;
  if (now !== TITLEBAR.down) body.classList.remove(AT_ONCE);
  showLights(now !== TITLEBAR.up);
  if (!roomChanged) return;
  refreshDockedPanels();
  scheduleFit();
}

/** @param {boolean} on */
function showLights(on) {
  if (!mac || lights === on) return;
  lights = on;
  send(PAGE.window, { action: on ? WINDOW_ACTION.showLights : WINDOW_ACTION.hideLights });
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

document.addEventListener('pointermove', e => {
  if (!body.dataset.titlebar) return;
  // A button held is a drag (text being selected up to the edge, a terminal moved), not a way to the title bar.
  if (titlebar.contains(targetOf(e)) || (!e.buttons && e.clientY <= WAKE_PX)) show();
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

/** Applies the saved setting (main.js, after the layout). */
export function initTitleBarHover() {
  drawNeeds();
  draw();
}
