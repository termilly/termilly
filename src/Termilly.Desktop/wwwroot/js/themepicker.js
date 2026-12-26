// @ts-check
// The Quick bar's Appearance picker (research/mockups/theme-picker): a panel by its button with tabs, Layout
// (js/themepickerlayout.js), Theme (js/themepickerthemes.js), Background (js/themepickerbg.js) and, in an agent's
// terminal, Chat style (js/themepickerchat.js). A change shows on
// the whole window at once and the panel stays open, so one after another can be tried; a click elsewhere, its button
// again, its close button or Enter on a theme closes it. It opens on the tab last shown.

import { on, emit, EVENTS } from './store.js';
import { ICONS } from './ui.js';
import { SIDE } from './popups.js';
import { placeBy } from './anchored.js';
import { find, targetOf } from './dom.js';
import { inEachDocument } from './windows.js';
import { restoreFocus } from './panes.js';
import { LAYOUT_TAB } from './themepickerlayout.js';
import { THEMES_TAB } from './themepickerthemes.js';
import { BACKGROUND_TAB } from './themepickerbg.js';
import { CHAT_TAB } from './themepickerchat.js';
import { tabsFor, tabToShow } from './themepickertab.js';

/** @typedef {import('./themepickertab.js').PickerTab} PickerTab */

/** @type {PickerTab[]} */
const TABS = [LAYOUT_TAB, THEMES_TAB, BACKGROUND_TAB, CHAT_TAB];
const TAB_BUTTON = '[data-thp-tab]';

document.body.insertAdjacentHTML('beforeend', `<div class="theme-picker" role="dialog" aria-label="Appearance" hidden>
  <div class="thp-head"><span class="seg thp-tabs" role="tablist">${TABS.map(t => `<button role="tab" data-thp-tab="${t.id}">${t.label}</button>`).join('')}</span>
    <button class="pane-btn thp-close" title="Close" aria-label="Close">${ICONS.close}</button></div>
  ${TABS.map(t => `<div class="thp-pane" role="tabpanel" data-thp-pane="${t.id}" hidden>${t.html}
    <div class="thp-foot">${t.foot}<button class="thp-more">More in Settings</button></div></div>`).join('')}</div>`);
const panel = /** @type {HTMLElement} */ (document.body.lastElementChild);
/** @param {PickerTab} t */
const paneOf = t => find(panel, `[data-thp-pane="${t.id}"]`);
for (const t of TABS) t.mount(paneOf(t));

/**
 * The tab shown, and the picker's button with the side it opens on (popups.js SIDE).
 * @type {{ tab: PickerTab, anchor: HTMLElement | null, side: string }}
 */
const view = { tab: TABS[0], anchor: null, side: SIDE.above };

/** @param {PickerTab} t */
function show(t) {
  view.tab = t;
  for (const other of TABS) paneOf(other).hidden = other !== t;
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (panel.querySelectorAll(TAB_BUTTON))) {
    b.classList.toggle('on', b.dataset.thpTab === t.id);
    b.setAttribute('aria-selected', String(b.dataset.thpTab === t.id));
  }
  t.shown();
}

const chatThere = () => !find(panel, `[data-thp-tab="${CHAT_TAB.id}"]`).hidden;

/** The tabs there now, as another terminal may be in use, and the shown one's place taken by the first if it's gone. */
function refreshTabs() {
  const there = tabsFor(TABS);
  for (const t of TABS) find(panel, `[data-thp-tab="${t.id}"]`).hidden = !there.includes(t);
  const tab = tabToShow(TABS, view.tab);
  // The one on screen is left as it is: drawn again, the Theme tab would take the keyboard from its search box.
  if (tab !== view.tab || tab === CHAT_TAB) show(tab);
}

function place() {
  if (view.anchor?.isConnected) placeBy(panel, view.anchor, view.side);
}

/**
 * Opens the picker by its Quick bar button, on the tab last shown; open already, it closes.
 * @param {HTMLElement} button
 * @param {string} side where it goes from the button (popups.js SIDE)
 */
export function toggleThemePicker(button, side) {
  if (!panel.hidden) return closeThemePicker();
  view.anchor = button;
  view.side = side;
  for (const t of TABS) t.opened();
  panel.hidden = false;
  refreshTabs();
  show(view.tab);
  place();
}

function closeThemePicker() {
  panel.hidden = true;
}

// A click outside it closes it, in a detached window too. Its own button is left to its click, which closes it:
// closed here already, that click would open it again.
inEachDocument(doc => doc.addEventListener('mousedown', e => {
  if (panel.hidden) return;
  const target = /** @type {Node | null} */ (e.target);
  const onButton = e.button === 0 && view.anchor?.contains(target);
  if (!onButton && !panel.contains(target)) closeThemePicker();
}, true));

panel.addEventListener('click', e => {
  const target = targetOf(e);
  const tabButton = /** @type {HTMLElement | null} */ (target.closest(TAB_BUTTON));
  const picked = tabButton && TABS.find(t => t.id === tabButton.dataset.thpTab);
  if (picked) show(picked);
  else if (target.closest('.thp-close')) closeThemePicker();
  else if (target.closest('.thp-more')) emit(EVENTS.openSettings, view.tab.section);
  else view.tab.click(target);
});
panel.addEventListener('input', e => view.tab.input?.(targetOf(e)));
// Taken here, a key goes no further: the app's own shortcuts don't see it too.
panel.addEventListener('keydown', e => {
  const settled = view.tab.enter?.(e) ?? false;
  if (!settled && !view.tab.key?.(e)) return;
  e.preventDefault();
  e.stopPropagation();
  if (!settled) return;
  closeThemePicker();
  restoreFocus();
});
on(EVENTS.settings, () => { if (!panel.hidden) view.tab.settingsChanged(); });
// Another terminal in use, or its agent started or ended: only the Chat style tab comes or goes with it.
for (const event of [EVENTS.focus, EVENTS.agent, EVENTS.tab, EVENTS.workspaces]) on(event, () => { if (!panel.hidden && (view.tab === CHAT_TAB || CHAT_TAB.available?.() !== chatThere())) refreshTabs(); });
addEventListener('resize', () => { if (!panel.hidden) place(); });
