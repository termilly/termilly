// @ts-check
// The + menu's icons for what isn't a shell or an agent, 14 pixels on their longest side as the badges beside them are
// (badgeicons.js). ICONS' own are smaller, and other menus keep those.

import { ICONS } from './ui.js';

export const NEW_MENU_ICONS = Object.freeze({
  worktree: '<svg viewBox="0 0 16 16"><circle cx="4.5" cy="3.5" r="2"/><circle cx="4.5" cy="12.5" r="2"/><circle cx="11.5" cy="5.5" r="2"/><path d="M4.5 5.5v5M11.5 7.5c0 2-2.5 2-4.5 2s-2.5.5-2.5 1"/></svg>',
  team: '<svg viewBox="0 0 16 16"><circle cx="5.5" cy="4.5" r="2.5"/><path d="M1.5 14.5c0-3 1.5-5 4-5s4 2 4 5"/><circle cx="11.5" cy="5.5" r="2"/><path d="M11.5 9.5c2 0 3 2 3 5"/></svg>',
  add: '<svg viewBox="0 0 16 16"><path d="M8.5 2v13M2 8.5h13"/></svg>',
  hosts: ICONS.remote, // 14 pixels as it is
  devices: '<svg viewBox="0 0 16 16"><rect x="1.5" y="4.5" width="13" height="7" rx="1"/><path d="M4.5 7v2M6.5 7v2M9.5 7v2M11.5 7v2"/></svg>',
});
