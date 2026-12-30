// @ts-check
// The sidebar's three forms: open, the icon rail, and a line at the window's edge, a third of its height. Pointing at the
// line brings the rail out over the terminals (they keep their size); a click on it leaves the rail there.

import { state, on, emit, persist, EVENTS } from './store.js';
import { byId, find, targetOf, MOUSE_OVER, SIDEBAR_ID, SIDE_RAIL } from './dom.js';
import { anyOpen } from './popups.js';
import { isSidebarAway, keepSidebar } from './agenticaway.js';

export const SIDEBAR_FORM = Object.freeze({ open: 'open', rail: 'rail', line: 'line' });
/** The body's data-sidebar while Agentic has something else in its place (js/agenticaway.js). */
const AWAY = 'away';
/** The sidebar's class while the rail is out over the terminals. */
const PEEK = 'peek';

const sidebar = byId(SIDEBAR_ID);
const line = byId('sidebar-line');
/** The strip that resizes the window: it lies over the line itself, while the window isn't maximized. */
const resizeEdge = find(document, '.edge.w');
/** On the rail, under Show workspaces: to the line, or back from it. */
const lineToggle = find(sidebar, `${SIDE_RAIL} .rail-line`);
const LINE_TOGGLE = Object.freeze({
  [SIDEBAR_FORM.rail]: { title: 'Minimize to a line', icon: '<svg viewBox="0 0 14 14"><path d="M2.5 4v7M11.5 7.5h-6M8 5 5.5 7.5 8 10"/></svg>' },
  [SIDEBAR_FORM.line]: { title: 'Keep the sidebar here', icon: '<svg viewBox="0 0 14 14"><path d="M2.5 4v7M5 7.5h6M8.5 5 11 7.5 8.5 10"/></svg>' },
});
// In the sidebar header, and atop the icon rail.
const toggles = /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.sidebar-toggle'));

export function sidebarForm() {
  if (state.sidebar.open) return SIDEBAR_FORM.open;
  return state.sidebar.line ? SIDEBAR_FORM.line : SIDEBAR_FORM.rail;
}

/** Shows the form it's in. */
export function applySidebarForm() {
  const form = sidebarForm(), { open } = state.sidebar;
  document.body.dataset.sidebar = isSidebarAway() ? AWAY : form;
  for (const toggle of toggles) {
    toggle.setAttribute('aria-pressed', String(open));
    toggle.title = `${open ? 'Hide' : 'Show'} workspaces (Ctrl+Shift+B)`;
  }
  const { title, icon } = LINE_TOGGLE[form === SIDEBAR_FORM.line ? SIDEBAR_FORM.line : SIDEBAR_FORM.rail];
  lineToggle.title = title;
  lineToggle.innerHTML = icon;
  peek(false);
}

/** Whether it went away or came back since. */
let wasAway = false;
on(EVENTS.sidebar, () => {
  if (wasAway === isSidebarAway()) return;
  wasAway = isSidebarAway();
  applySidebarForm();
});

/** @param {string} form one of SIDEBAR_FORM */
export function setSidebarForm(form) {
  state.sidebar.open = form === SIDEBAR_FORM.open;
  if (form === SIDEBAR_FORM.line) state.sidebar.line = true;
  else delete state.sidebar.line;
  applySidebarForm();
  emit(EVENTS.sidebar);
  persist();
}

/** @param {boolean} open */
export const setSidebarOpen = open => setSidebarForm(open ? SIDEBAR_FORM.open : SIDEBAR_FORM.rail);
/** Open, whatever took its place. */
export function showSidebar() {
  keepSidebar(true);
  if (!state.sidebar.open) setSidebarOpen(true);
}
/** In Agentic it goes away rather than to the rail (js/agenticaway.js). */
export function toggleSidebar() {
  if (isSidebarAway()) showSidebar();
  else if (!state.sidebar.open || !keepSidebar(false)) setSidebarOpen(!state.sidebar.open);
}
export function minimizeSidebar() {
  keepSidebar(true);
  setSidebarForm(SIDEBAR_FORM.line);
}

/** @param {boolean} out */
const peek = out => { sidebar.classList.toggle(PEEK, out && sidebarForm() === SIDEBAR_FORM.line); };
const isPeeking = () => sidebar.classList.contains(PEEK);
/** Whether a menu is open, or the toolbar from the rail's logo (js/titlebaricon.js): the rail is what they hang from. */
const isRailInUse = () => anyOpen() || !!sidebar.querySelector(`${SIDE_RAIL} [aria-expanded="true"]`);

/**
 * The buttons that change the form. The rail stays out while the pointer is on the line, on the rail or on its flyout,
 * and while a menu or the toolbar is open.
 * @param {HTMLElement} flyout
 */
export function wireSidebarForms(flyout) {
  const places = [line, resizeEdge, sidebar, flyout];
  line.addEventListener('mouseenter', () => peek(true));
  resizeEdge.addEventListener('mousemove', e => {
    const { top, bottom } = line.getBoundingClientRect();
    if (e.clientY >= top && e.clientY <= bottom) peek(true);
  });
  // Not each one's mouseleave: what the rail opened may close under the pointer, which is then somewhere else.
  document.addEventListener(MOUSE_OVER, e => {
    if (isPeeking() && !isRailInUse() && !places.some(place => place.contains(targetOf(e)))) peek(false);
  });
  document.documentElement.addEventListener('mouseleave', () => { if (isPeeking() && !isRailInUse()) peek(false); });
  for (const toggle of toggles) toggle.addEventListener('click', toggleSidebar);
  line.addEventListener('click', () => setSidebarForm(SIDEBAR_FORM.rail));
  lineToggle.addEventListener('click', () => setSidebarForm(sidebarForm() === SIDEBAR_FORM.line ? SIDEBAR_FORM.rail : SIDEBAR_FORM.line));
  // None of these takes the keyboard from the terminal.
  for (const button of [line, lineToggle, ...toggles]) button.addEventListener('mousedown', e => e.preventDefault());
}
