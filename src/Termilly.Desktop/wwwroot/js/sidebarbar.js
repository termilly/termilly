// @ts-check
// The Workspaces bar's buttons: the groups button with its menu, which stays open while things are ticked in it, and the
// sliders button with how the list looks (js/sidebarlookpanel.js).

import { showStayingMenu } from './popups.js';
import { byId } from './dom.js';
import { groupsMenuItems } from './sidebargroups.js';
import { toggleSidebarLook, LOOK_ICON } from './sidebarlookpanel.js';

/** Two boxes, one over the other: the groups under the list. Drawn for 13px on the half pixel, as the bar's others. */
const GROUPS_ICON = '<svg viewBox="0 0 13 13"><rect x="2.5" y="2.5" width="8" height="2"/><rect x="2.5" y="8.5" width="8" height="2"/></svg>';

const groupsButton = byId('ws-groups'), lookButton = byId('ws-look');
groupsButton.innerHTML = GROUPS_ICON;
lookButton.innerHTML = LOOK_ICON;
groupsButton.addEventListener('click', () => showStayingMenu(groupsMenuItems, groupsButton));
lookButton.addEventListener('click', () => toggleSidebarLook(lookButton));
