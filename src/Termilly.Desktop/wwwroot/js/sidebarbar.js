// @ts-check
// The Workspaces bar's buttons and the line under it: the funnel with the filter's menu (a dot on it while a filter
// is on), the groups button with its menu, the sliders button with how the list looks (js/sidebarlookpanel.js), and the chip that names the filter with a cross to clear it. Both menus stay
// open while things are ticked in them.

import { showStayingMenu } from './popups.js';
import { byId, targetOf } from './dom.js';
import { filterMenuItems, filterLineHtml, sidebarFilter, setFilter, CLEAR_FILTER } from './sidebarfilter.js';
import { isFiltering, NO_FILTER } from './sidebarfilterrules.js';
import { groupsMenuItems } from './sidebargroups.js';
import { slidersOn } from './sidebarslider.js';
import { toggleSidebarLook, LOOK_ICON } from './sidebarlookpanel.js';

/** Two boxes, one over the other: the groups under the list. Drawn for 13px on the half pixel, as the bar's others. */
const GROUPS_ICON = '<svg viewBox="0 0 13 13"><rect x="2.5" y="2.5" width="8" height="2"/><rect x="2.5" y="8.5" width="8" height="2"/></svg>';
/** The funnel, in whole pixels for 13px, its stem on the middle pixel. */
const FILTER_ICON = '<svg viewBox="0 0 13 13"><path fill="currentColor" stroke="none" d="M1 2h11v1H1zM2 3h1v1H2zM10 3h1v1h-1zM3 4h1v1H3zM9 4h1v1H9zM4 5h1v1H4zM8 5h1v1H8zM5 6h1v4H5zM7 6h1v4H7zM5 10h3v1H5z"/></svg>';
/** The funnel while a filter is on. */
const FILTERING = 'filtering';

const filterButton = byId('ws-filter'), groupsButton = byId('ws-groups'), lookButton = byId('ws-look'), line = byId('ws-filter-line');
filterButton.innerHTML = FILTER_ICON;
groupsButton.innerHTML = GROUPS_ICON;
lookButton.innerHTML = LOOK_ICON;
filterButton.addEventListener('click', () => showStayingMenu(filterMenuItems, filterButton));
groupsButton.addEventListener('click', () => showStayingMenu(groupsMenuItems, groupsButton));
lookButton.addEventListener('click', () => toggleSidebarLook(lookButton));
line.addEventListener('click', e => { if (targetOf(e).closest(`[${CLEAR_FILTER}]`)) setFilter(NO_FILTER); });

/** The bar as the filter is now: the funnel's dot, and the line that names the filter. */
export function drawSidebarBar() {
  const html = filterLineHtml(slidersOn());
  filterButton.classList.toggle(FILTERING, isFiltering(sidebarFilter()));
  line.hidden = !html;
  if (line.innerHTML !== html) line.innerHTML = html;
}
