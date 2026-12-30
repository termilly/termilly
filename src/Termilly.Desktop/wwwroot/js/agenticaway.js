// @ts-check
// In Agentic the sidebar is away while a chat shows the workspaces' bar (js/agenticbar.js) in its place. The user can bring
// it back with its own command (js/sidebarform.js), and it stays then. While the title bar hides itself too, what the
// sidebar has and nothing else does stands in the window's corner: the view switch (js/viewswitch.js) and Termilly's
// logo (js/titlebaricon.js).

import { emit, EVENTS } from './store.js';
import { scheduleFit } from './terminals.js';
import { isMinimal } from './panebar.js';
import { agenticBar, setAgenticBar } from './agenticbarstate.js';

/** Whether the bar that takes its place shows now, and whether the sidebar is away for it. */
let replaced = false;
let away = false;

export const isSidebarAway = () => away;

/** The window's corner over the chat (css/agenticbar.css). */
export const corner = document.createElement('div');
corner.className = 'ag-corner';
document.body.append(corner);

/** Takes the sidebar away or brings it back, as things are now; Minimal has none. @param {boolean} [barShows] */
export function followSidebar(barShows = replaced) {
  replaced = barShows && !isMinimal();
  const now = replaced && !agenticBar().sidebar;
  if (now === away) return;
  away = now;
  emit(EVENTS.sidebar);
  scheduleFit();
}

/** Whether the user can take the sidebar away or bring it back here. */
export const canKeepSidebar = () => replaced;

/** Brings it back, or takes it away again; false where nothing takes its place. @param {boolean} shown */
export function keepSidebar(shown) {
  if (!replaced) return false;
  setAgenticBar({ sidebar: shown });
  followSidebar();
  return true;
}
