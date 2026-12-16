// @ts-check
// The + menu's icons for what isn't a shell or an agent, 14 pixels on their longest side as the badges beside them are
// (badgeicons.js). ICONS' own are smaller, and other menus keep those.

import { ICONS } from './ui.js';

export const NEW_MENU_ICONS = Object.freeze({
  team: '<svg viewBox="0 0 16 16"><circle cx="5.5" cy="4.5" r="2.5"/><path d="M1.5 14.5c0-3 1.5-5 4-5s4 2 4 5"/><circle cx="11.5" cy="5.5" r="2"/><path d="M11.5 9.5c2 0 3 2 3 5"/></svg>',
  add: '<svg viewBox="0 0 16 16"><path d="M8.5 2v13M2 8.5h13"/></svg>',
  hosts: ICONS.remote, // 14 pixels as it is
  devices: '<svg viewBox="0 0 16 16"><rect x="1.5" y="4.5" width="13" height="7" rx="1"/><path d="M4.5 7v2M6.5 7v2M9.5 7v2M11.5 7v2"/></svg>',
});

/** A branch moved up and left, so its bottom right corner is free for a mark (research/mockups/worktree-branch-buttons). */
const BRANCH = '<circle cx="3.5" cy="3.5" r="1.5"/><circle cx="3.5" cy="11.5" r="1.5"/><circle cx="10.5" cy="3.5" r="1.5"/><path d="M3.5 5v5M10.5 5c0 2.5-7 1.5-7 4.5"/>';

/** The two worktree buttons on a + menu row, at 16px: a check for the workspace's branch, a list to pick one. */
export const WORKTREE_ICONS = Object.freeze({
  here: `<svg viewBox="0 0 16 16">${BRANCH}<path d="M10.5 12.5l1.5 1.5 3-3.5"/></svg>`,
  pick: `<svg viewBox="0 0 16 16">${BRANCH}<path d="M10 10.5h5M10 12.5h5M10 14.5h5"/></svg>`,
});
