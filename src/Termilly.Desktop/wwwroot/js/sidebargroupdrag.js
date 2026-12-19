// @ts-check
// The groups under the workspace list move by dragging a heading: a line shows where it lands, above another group or
// below the last (js/listdrag.js). The order is saved with the sidebar (js/sidebargroups.js).

import { wireListDrag } from './listdrag.js';
import { GROUP_ATTRIBUTE, moveGroup } from './sidebargroups.js';

/** What a drag carries: the group's id, under a type of its own so nothing else takes it for text. */
const DRAG_TYPE = 'application/x-termilly-group';

/**
 * Lets the groups in the workspace list be dragged to another place.
 * @param {HTMLElement} list
 */
export const wireGroupDrag = list => wireListDrag(list, { item: `[${GROUP_ATTRIBUTE}]`, attribute: GROUP_ATTRIBUTE, handle: '.sg-head', type: DRAG_TYPE, move: moveGroup });
