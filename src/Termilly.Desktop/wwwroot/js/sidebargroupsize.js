// @ts-check
// The height of the groups under the workspaces: as tall as they are, up to half the list (css/sidebargroups.css), and
// the rest scrolls. The edge over them (pointer, arrows) makes that less, a double-click puts it back to half.

import { state, persist } from './store.js';
import { dragPointer, describeEdge, EDGE_KEYS, EDGE_STEP_PX } from './dom.js';

/** The least the groups keep: a heading and a row under it. */
export const LEAST_PX = 64;
/** The CSS variable with the height the user gave them. */
const HEIGHT = '--groups-height';
/** The edge's class while the groups are scrolled: a line then shows where they are cut. */
const SCROLLED = 'scrolled';

/** @typedef {{ list: HTMLElement, section: HTMLElement, edge: HTMLElement }} GroupsParts the list that holds both, the groups, and the edge over them */

/**
 * The height to keep for the one wanted; none at half the list, so it stays half when the window changes.
 * @param {number} wanted
 * @param {number} most half the list
 */
export function keptHeight(wanted, most) {
  const height = Math.max(LEAST_PX, Math.round(wanted));
  return height < most ? height : undefined;
}

/** Half the list. @param {GroupsParts} parts */
const mostOf = ({ list }) => Math.floor(list.clientHeight / 2);

/** @param {HTMLElement} section */
function apply(section) {
  const height = state.sidebar.groupsHeight;
  if (typeof height === 'number' && Number.isFinite(height)) section.style.setProperty(HEIGHT, `${Math.max(LEAST_PX, height)}px`);
  else section.style.removeProperty(HEIGHT);
}

/** @param {HTMLElement} section @param {number} [height] */
function setHeight(section, height) {
  if (height === undefined) delete state.sidebar.groupsHeight;
  else state.sidebar.groupsHeight = height;
  apply(section);
}

/** @param {GroupsParts} parts */
const describe = parts => describeEdge(parts.edge, { least: Math.min(LEAST_PX, parts.section.offsetHeight), now: parts.section.offsetHeight, most: mostOf(parts) });

/** @param {GroupsParts} parts @param {() => void} leave the focus back to the terminal */
function wireDrag(parts, leave) {
  const { edge, section } = parts;
  edge.addEventListener('pointerdown', down => {
    if (down.button !== 0) return;
    down.preventDefault();
    const before = section.offsetHeight, most = mostOf(parts);
    let moved = false;
    dragPointer(edge, down, e => {
      if (e.clientY === down.clientY && !moved) return;
      moved = true;
      setHeight(section, keptHeight(before - (e.clientY - down.clientY), most));
    }, () => {
      if (moved) persist();
      leave();
    });
  });
}

/**
 * Lets the edge over the groups resize them, from the height saved with the sidebar.
 * @param {GroupsParts} parts
 * @param {() => void} leave the focus back to the terminal
 */
export function wireGroupsSize(parts, leave) {
  const { edge, section } = parts;
  wireDrag(parts, leave);
  edge.addEventListener('focus', () => describe(parts));
  edge.addEventListener('keydown', e => {
    const way = EDGE_KEYS[e.key];
    if (!way) return;
    e.preventDefault();
    setHeight(section, keptHeight(section.offsetHeight - way * EDGE_STEP_PX, mostOf(parts)));
    describe(parts);
    persist();
  });
  edge.addEventListener('dblclick', () => {
    setHeight(section);
    persist();
  });
  section.addEventListener('scroll', () => edge.classList.toggle(SCROLLED, section.scrollTop > 0), { passive: true });
  apply(section);
}
