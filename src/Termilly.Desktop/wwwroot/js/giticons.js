// @ts-check
// Git's logo, and the icons of a branch and a worktree (research/mockups/git-icons, E). The logo's path is Simple
// Icons', the other two are VS Code's Codicons (THIRD-PARTY-NOTICES.md). Filled shapes, so the 1px stroke the icons
// beside them are drawn with doesn't touch them.

import { SMALL_PIXEL_ICON_CLASS, cornerIconOfRows } from './pixelicon.js';

const LOGO = 'M13.09 23.549a1.54 1.54 0 0 1-2.18 0L.451 13.089a1.54 1.54 0 0 1 0-2.179l7.191-7.19 2.733 2.733a1.85 1.85 0 0 0 .964 2.326v6.66a1.849 1.849 0 1 0 1.54 0V8.957l2.508 2.508a1.85 1.85 0 1 0 1.09-1.09l-2.634-2.634a1.85 1.85 0 0 0-2.378-2.377L8.73 2.63 10.91.451a1.54 1.54 0 0 1 2.179 0l10.459 10.46a1.54 1.54 0 0 1 0 2.179z';
const BRANCH = 'M14 5.5C14 4.121 12.879 3 11.5 3C10.121 3 9 4.121 9 5.5C9 6.682 9.826 7.669 10.93 7.928C10.744 8.546 10.177 9 9.5 9H6.5C5.935 9 5.419 9.195 5 9.512V4.949C6.14 4.717 7 3.707 7 2.5C7 1.121 5.879 0 4.5 0C3.121 0 2 1.121 2 2.5C2 3.708 2.86 4.717 4 4.949V11.05C2.86 11.282 2 12.292 2 13.499C2 14.878 3.121 15.999 4.5 15.999C5.879 15.999 7 14.878 7 13.499C7 12.317 6.174 11.33 5.07 11.071C5.256 10.453 5.823 9.999 6.5 9.999H9.5C10.723 9.999 11.74 9.115 11.954 7.953C13.116 7.738 14 6.723 14 5.5ZM3 2.5C3 1.673 3.673 1 4.5 1C5.327 1 6 1.673 6 2.5C6 3.327 5.327 4 4.5 4C3.673 4 3 3.327 3 2.5ZM6 13.5C6 14.327 5.327 15 4.5 15C3.673 15 3 14.327 3 13.5C3 12.673 3.673 12 4.5 12C5.327 12 6 12.673 6 13.5ZM11.5 7C10.673 7 10 6.327 10 5.5C10 4.673 10.673 4 11.5 4C12.327 4 13 4.673 13 5.5C13 6.327 12.327 7 11.5 7Z';
const WORKTREE = 'M12.854 14.8542L14.854 12.8542C15.049 12.6592 15.049 12.3422 14.854 12.1472L12.854 10.1472C12.659 9.95223 12.342 9.95223 12.147 10.1472C11.952 10.3422 11.952 10.6592 12.147 10.8542L13.293 12.0002H8.5C8.225 12.0002 8 11.7752 8 11.5002V5.50023C8 5.22523 8.225 5.00023 8.5 5.00023H13.293L12.147 6.14623C12.049 6.24423 12.001 6.37223 12.001 6.50023C12.001 6.62823 12.05 6.75623 12.147 6.85423C12.342 7.04923 12.659 7.04923 12.854 6.85423L14.854 4.85423C15.049 4.65923 15.049 4.34223 14.854 4.14723L12.854 2.14723C12.659 1.95223 12.342 1.95223 12.147 2.14723C11.952 2.34223 11.952 2.65923 12.147 2.85423L13.293 4.00023H8.5C7.673 4.00023 7 4.67323 7 5.50023V8.00023H1.5C1.224 8.00023 1 8.22423 1 8.50023C1 8.77623 1.224 9.00023 1.5 9.00023H7V11.5002C7 12.3272 7.673 13.0002 8.5 13.0002H13.293L12.147 14.1462C12.049 14.2442 12.001 14.3722 12.001 14.5002C12.001 14.6282 12.05 14.7562 12.147 14.8542C12.342 15.0492 12.659 15.0492 12.854 14.8542Z';
/** Three lines in the bottom left corner, clear of the arrows, whole pixels: a branch is picked from a list. */
const LIST = 'M1 11h4v1h-4zM1 13h4v1h-4zM1 15h4v1h-4z';

/** The grids the paths were drawn on. */
const ICON_BOX = 16;
const LOGO_BOX = 24;

/** @param {string} d @param {string} [turned] */
const filled = (d, turned = '') => `<path d="${d}"${turned} fill="currentColor" stroke="none"/>`;
/** @param {string} shapes @param {{ box?: number, cls?: string }} [look] */
const icon = (shapes, { box = ICON_BOX, cls = '' } = {}) => `<svg viewBox="0 0 ${box} ${box}"${cls && ` class="${cls}"`}>${shapes}</svg>`;

/** The worktree with its arrows up: a quarter turn, which keeps its lines on whole pixels. */
const WORKTREE_UP = filled(WORKTREE, ` transform="rotate(-90 ${ICON_BOX / 2} ${ICON_BOX / 2})"`);

/**
 * git: a branch, by its name or where one is picked; gitLogo: the Git window; worktree: an agent in a worktree;
 * worktreeRight: the same with its arrows to the right, for where the next prompt goes; worktreePick: that, from a branch
 * picked in a list; worktreeMark: a workspace row's 12px mark;
 * worktreeCorner: the same in the few pixels of a terminal icon's corner.
 */
export const GIT_ICONS = Object.freeze({
  git: icon(filled(BRANCH)),
  gitLogo: icon(filled(LOGO), { box: LOGO_BOX }),
  worktree: icon(WORKTREE_UP),
  worktreeRight: icon(filled(WORKTREE)),
  worktreePick: icon(filled(WORKTREE) + filled(LIST)),
  worktreeMark: icon(filled(WORKTREE), { cls: SMALL_PIXEL_ICON_CLASS }),
  worktreeCorner: cornerIconOfRows([
    '......#.',
    '...#####',
    '...#..#.',
    '####....',
    '...#..#.',
    '...#####',
    '......#.',
  ]),
});
