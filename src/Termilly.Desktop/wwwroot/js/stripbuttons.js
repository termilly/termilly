// @ts-check
// Minimal's buttons in the strip (Settings › Appearance › Layout, "Minimal's buttons"): the title bar's buttons stay in
// the strip at the window's top, as Normal's title bar has them, instead of a floating dock (js/dock.js). When the strip
// runs out of room, its last buttons go into More at the end of their group, and come back as the window widens; one
// picked from More takes the place of another, so what it opens hangs from it. A right-click on the strip's empty
// space picks the strip or the dock, and whether the Quick bar shows there; on a button, or its row in More, it pins it
// to the Quick bar (a button's own menu, More's too, also picks the strip or the dock).

import { state } from './store.js';
import { showMenu, SEPARATOR } from './popups.js';
import { setStripHost } from './toolbar.js';
import { updateSettings, setSetting } from './preferences.js';
import { find, byId, targetOf, DOCK_SIDE, TITLEBAR_ID } from './dom.js';
import { SETTING_VALUES } from './constants.js';
import { toolName, toolIcon, quickBarItemFor } from './quickbar.js';
import { placeRows, minimalMenu, PLACE_SETTING } from './minimalmenu.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */

const { minimalButtons } = SETTING_VALUES;
/** The settings group the choice is kept in. */
const INTERFACE = 'interface';
/** A button gone into More, and the More button's own class. */
const IN_MORE = 'in-more';
/** Three dots on the 16 grid, drawn at 16px. */
const MORE_ICON = '<svg viewBox="0 0 16 16"><circle cx="4" cy="8.5" r="1"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="13" cy="8.5" r="1"/></svg>';
/** What's left between the strip's two sides before a button goes into More (px). */
const SLACK_PX = 8;
/** What the title bar's buttons go into in the strip, and the group whose last buttons go into More. */
const MAIN_TOOLS = 'main-tools';

const titlebar = byId(TITLEBAR_ID);
const left = find(titlebar, '.tb-left');
const right = find(titlebar, '.tb-right');
const holder = document.createElement('div');
holder.className = 'mini-tools';
// Before the window's buttons (on macOS they're on the left); js/minimal.js puts "needs you" before it afterwards.
right.prepend(holder);
const more = document.createElement('button');
more.className = 'tool mini-more';
more.title = 'More';
more.hidden = true;
more.innerHTML = MORE_ICON;

/** Whether the strip holds the buttons now, and the button last picked from More (it stays out of it). */
const strip = { on: false, kept: /** @type {HTMLElement | null} */ (null) };

/** Whether Minimal's buttons are in the strip (the setting, or what it follows when it was never set). */
export const buttonsInStrip = () => (state.settings.interface.minimalButtons ?? minimalButtons.strip) === minimalButtons.strip;

/**
 * Minimal with its buttons in the strip, or not (Normal, or the dock has them): the strip takes the title bar's
 * buttons, or gives them back.
 * @param {boolean} on
 */
export function showStripButtons(on) {
  if (on === strip.on) return fit();
  strip.on = on;
  setStripHost(on ? { el: holder, side: DOCK_SIDE.top, menu: pin => minimalMenu({ pin, place: stripPlaces() }) } : null);
  // What js/minimal.js added to the strip after this module ran is watched from here on.
  if (on) for (const el of [...left.children, ...right.children]) resized.observe(el);
  // Given back, none stays in More (fit puts back only those still in the strip).
  for (const el of document.querySelectorAll(`.${IN_MORE}`)) el.classList.remove(IN_MORE);
  fit();
}

/** The buttons that can go into More, last first: the main group's, not one showing a count. */
function candidates() {
  const tools = /** @type {HTMLElement[]} */ ([...byId(MAIN_TOOLS).querySelectorAll(':scope > .tool:not(.mini-more)')]);
  return tools.reverse().filter(el => !el.hidden && el !== strip.kept && !el.querySelector('.tool-count:not([hidden])'));
}

/**
 * How wide the left side's contents are: the side itself stretches over all the room the right side leaves (its grid
 * column is 1fr), so its own width says nothing; its last shown part's far edge does.
 */
function leftUsed() {
  const start = left.getBoundingClientRect().left;
  const ends = [...left.children].map(el => el.getBoundingClientRect()).filter(box => box.width > 0).map(box => box.right - start);
  return Math.max(0, ...ends);
}

/** Whether the strip's two sides need more room than it has, inside its padding and the gap between them. */
function crowded() {
  const style = getComputedStyle(titlebar);
  const room = titlebar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - (parseFloat(style.columnGap) || 0);
  return leftUsed() + right.scrollWidth + SLACK_PX > room;
}

/** Puts back every button, then sends the last ones into More until the strip has room. */
function fit() {
  for (const el of holder.querySelectorAll(`.${IN_MORE}`)) el.classList.remove(IN_MORE);
  more.hidden = true;
  // Out of the strip, More goes too, so nothing else counts it as a title bar button.
  if (!strip.on) return more.remove();
  const main = byId(MAIN_TOOLS);
  if (more.parentElement !== main) main.append(more);
  for (const el of candidates()) {
    if (!crowded()) break;
    more.hidden = false;
    el.classList.add(IN_MORE);
  }
}

/** What went into More, in the strip's order, each as its own button would act. @returns {MenuEntry[]} */
function moreItems() {
  const gone = /** @type {HTMLElement[]} */ ([...holder.querySelectorAll(`.tool.${IN_MORE}`)]);
  return gone.map(el => {
    const pin = quickBarItemFor(el);
    return { label: toolName(el), icon: toolIcon(el), action: () => el.click(), more: pin ? () => [pin] : undefined };
  });
}

more.addEventListener('click', () => showMenu(moreItems(), more, { refocus: () => more.focus() }));

// A button in More that's clicked (from More, or by the Quick bar's copy of it) comes back into the strip first, in
// place of another, so what it opens hangs from it rather than from nothing.
holder.addEventListener('click', e => {
  const el = /** @type {HTMLElement | null} */ (targetOf(e).closest(`.tool.${IN_MORE}`));
  if (!el) return;
  strip.kept = el;
  fit();
}, true);

/** @param {Record<string, unknown>} change */
const setInterface = change => updateSettings(INTERFACE, change);

/** The strip or the dock, from the strip. */
const stripPlaces = () => placeRows(buttonsInStrip(), value => setSetting(PLACE_SETTING, value));

/** The strip's own menu: the buttons in the strip or a dock, and the Quick bar there or not. @returns {MenuEntry[]} */
export const stripMenu = () => [
  ...stripPlaces(),
  SEPARATOR,
  { label: 'Show the Quick bar', checked: state.settings.interface.minimalQuickBar !== false, action: () => setInterface({ minimalQuickBar: state.settings.interface.minimalQuickBar === false }) },
];

// A right-click on the strip's empty space, in Minimal (Normal's title bar has no menu of its own).
titlebar.addEventListener('contextmenu', e => {
  if (e.defaultPrevented || document.body.dataset.layout !== SETTING_VALUES.layout.minimal || targetOf(e).closest('button, [role="button"], input')) return;
  e.preventDefault();
  showMenu(stripMenu(), { x: e.clientX, y: e.clientY });
});

// The window's width, and what else in the strip grows or shrinks (the Quick bar, "needs you", Set aside, the name).
const resized = new ResizeObserver(() => fit());
for (const el of [titlebar, ...left.children, ...right.children]) resized.observe(el);
// A count or a button that shows or goes changes which buttons may go into More; More's own showing (fit's) doesn't.
new MutationObserver(records => {
  if (records.some(r => r.target !== more)) fit();
}).observe(holder, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
