// @ts-check
// The Workspaces bar's two buttons and the line under it: the funnel with the filter's menu (a dot on it while a filter
// is on), the groups button with its menu, and the chip that names the filter with a cross to clear it. Both menus stay
// open while things are ticked in them.

import { ICONS } from './ui.js';
import { showStayingMenu } from './popups.js';
import { byId, targetOf } from './dom.js';
import { filterMenuItems, filterLineHtml, sidebarFilter, setFilter, CLEAR_FILTER } from './sidebarfilter.js';
import { isFiltering, NO_FILTER } from './sidebarfilterrules.js';
import { groupsMenuItems } from './sidebargroups.js';

/** Two boxes, one over the other: the groups under the list. Drawn for 14px on the half pixel, as the bar's others. */
const GROUPS_ICON = '<svg viewBox="0 0 14 14"><rect x="2.5" y="2.5" width="9" height="3"/><rect x="2.5" y="8.5" width="9" height="3"/></svg>';
/** The funnel while a filter is on. */
const FILTERING = 'filtering';

const filterButton = byId('ws-filter'), groupsButton = byId('ws-groups'), line = byId('ws-filter-line');
filterButton.innerHTML = ICONS.filter;
groupsButton.innerHTML = GROUPS_ICON;
filterButton.addEventListener('click', () => showStayingMenu(filterMenuItems, filterButton));
groupsButton.addEventListener('click', () => showStayingMenu(groupsMenuItems, groupsButton));
line.addEventListener('click', e => { if (targetOf(e).closest(`[${CLEAR_FILTER}]`)) setFilter(NO_FILTER); });

/** The bar as the filter is now: the funnel's dot, and the line that names the filter. */
export function drawSidebarBar() {
  const html = filterLineHtml();
  filterButton.classList.toggle(FILTERING, isFiltering(sidebarFilter()));
  line.hidden = !html;
  if (line.innerHTML !== html) line.innerHTML = html;
}
