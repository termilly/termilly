// @ts-check
// How a branch's pull request looks in the sidebar (research/mockups/sidebar-pr-status): B, a sign and its number in the
// branch mark's place on the row; C, a line of words under the row; and its row in the Pull requests group (D). Which of
// B and C is a setting. A click on any of them opens its card (js/pullcard.js).

import { escapeHtml } from './ui.js';
import { smallPixelIconOfRows } from './pixelicon.js';
import { SETTING_VALUES } from './constants.js';
import { pullsShown, pullByKey, pullOfTab, pullOfWorkspace, pullsIn } from './pullstatus.js';
import { CARD_SIGN, statusOf, statusLine } from './pullstatusrules.js';

/** @typedef {import('./pullstatus.js').SidebarPull} SidebarPull */

const { sidebarPulls } = SETTING_VALUES;
/** What a click opens the card of, and the terminal whose row it was on. */
export const PULL_ATTR = 'data-pull';
export const PULL_TAB_ATTR = 'data-pull-tab';
const PULL_ROOT_ATTR = 'data-pull-root';

/** The pull request mark: the sign of one that's ready, and of a closed one (whose number is struck through). */
const PULL_MARK = smallPixelIconOfRows(['', '.###...#....', '.###..#.....', '.###.#####..', '..#...#..#..', '..#....#.#..', '..#......#..', '..#......#..', '.###....###.', '.###....###.', '.###....###.']);
/** Something still runs: its checks, or GitHub working out its conflicts. */
const WORKING = smallPixelIconOfRows(['', '', '', '', '', '..##.##.##..', '..##.##.##..']);
/**
 * A sign per status, whole pixels at 12px. Ready is no tick: an agent's own tick can stand right beside it.
 * @type {Readonly<Record<string, string>>}
 */
const SIGN = Object.freeze({
  [CARD_SIGN.failing]: smallPixelIconOfRows(['', '', '..#......#..', '..##....##..', '...##..##...', '....####....', '....####....', '...##..##...', '..##....##..', '..#......#..']),
  [CARD_SIGN.conflicts]: smallPixelIconOfRows(['', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '', '.....##.....', '.....##.....']),
  [CARD_SIGN.changes]: smallPixelIconOfRows(['', '', '.#########..', '.#.......#..', '.#.......#..', '.#.......#..', '.#.......#..', '.#########..', '...##.......', '...#........']),
  [CARD_SIGN.ready]: PULL_MARK,
  [CARD_SIGN.running]: WORKING,
  [CARD_SIGN.checking]: WORKING,
  [CARD_SIGN.review]: smallPixelIconOfRows(['', '', '....####....', '...#....#...', '..#......#..', '..#......#..', '..#......#..', '..#......#..', '...#....#...', '....####....']),
  [CARD_SIGN.draft]: smallPixelIconOfRows(['', '', '....#.##....', '', '..#......#..', '..#.........', '.........#..', '..#......#..', '', '....##.#....']),
  [CARD_SIGN.merged]: smallPixelIconOfRows(['', '.###........', '.###........', '.###........', '..##........', '..#.#..###..', '..#..#####..', '..#....###..', '.###........', '.###........', '.###........']),
  [CARD_SIGN.closed]: PULL_MARK,
  [CARD_SIGN.good]: smallPixelIconOfRows(['', '', '', '.........#..', '........##..', '.#.....##...', '.##...##....', '..##.##.....', '...###......', '....#.......']),
});

/** @param {string} sign one of CARD_SIGN */
export const signHtml = sign => SIGN[sign] ?? '';

/** The folder its row stands for, as an attribute. @param {SidebarPull} pull */
export const rootAttribute = pull => `${PULL_ROOT_ATTR}="${escapeHtml(pull.root)}"`;
/** @param {Element} row */
export const pullOfRow = row => pullByKey(row.getAttribute(PULL_ATTR) ?? '', row.getAttribute(PULL_ROOT_ATTR) ?? '');

/** @param {SidebarPull} pull @param {string} [tabId] */
const attributes = (pull, tabId) => `${PULL_ATTR}="${escapeHtml(pull.key)}" ${rootAttribute(pull)}${tabId ? ` ${PULL_TAB_ATTR}="${escapeHtml(tabId)}"` : ''} data-pull-status="${statusOf(pull)}" title="${escapeHtml(`#${pull.number} ${pull.title}\n${statusLine(pull)}`)}"`;

/** B. @param {SidebarPull | null | undefined} pull @param {string} [tabId] */
const chipHtml = (pull, tabId) => (pull && pullsShown() === sidebarPulls.row
  ? `<span class="pull-chip" role="button" ${attributes(pull, tabId)}>${signHtml(statusOf(pull))}<span class="pull-no">#${pull.number}</span></span>` : '');

/** C. @param {SidebarPull | null | undefined} pull @param {string} [tabId] */
const lineHtml = (pull, tabId) => (pull && pullsShown() === sidebarPulls.line
  ? `<button class="pull-line" ${attributes(pull, tabId)}>${signHtml(statusOf(pull))}<span>#${pull.number} · ${escapeHtml(statusLine(pull))}</span></button>` : '');

/** On a terminal's row, in its branch mark's place; '' leaves that mark. @param {Tab} tab */
export const tabPullChip = tab => chipHtml(pullOfTab(tab), tab.id);
/** Under a terminal's row. @param {Tab} tab */
export const tabPullLine = tab => lineHtml(pullOfTab(tab), tab.id);

/** What a workspace's row shows: its own folder's, and folded the most urgent of all it has. @param {Workspace} ws @param {boolean} open */
const shownOn = (ws, open) => (open ? pullOfWorkspace(ws) : pullsIn(ws)[0]);
/** @param {Workspace} ws @param {boolean} open */
export const workspacePullChip = (ws, open) => chipHtml(shownOn(ws, open));
/** @param {Workspace} ws @param {boolean} open */
export const workspacePullLine = (ws, open) => lineHtml(shownOn(ws, open));

/** The sign at the start of its row in the group. @param {SidebarPull} pull */
export const groupSignHtml = pull => `<span class="sg-icon pull-sign" data-pull-status="${statusOf(pull)}">${signHtml(statusOf(pull))}</span>`;

/** A name keeps at least this much room before the number beside it goes, and only its sign stays. */
const MIN_NAME_WIDTH = 72;
/** A row whose number went. */
const TIGHT = 'pull-tight';

/**
 * Leaves the numbers out where they would leave a name too little room. All rows are put back first, then measured, then
 * marked, so the page is laid out once.
 * @param {HTMLElement} root
 */
export function fitPulls(root) {
  const rows = [...root.querySelectorAll('.pull-chip')].map(chip => /** @type {HTMLElement} */ (chip.closest('.tab-row, .ws-row, .sl-picker'))).filter(Boolean);
  for (const row of rows) row.classList.remove(TIGHT);
  const tight = rows.filter(row => {
    const name = row.querySelector('.name, .ws-name');
    return !!name && name.clientWidth < Math.min(name.scrollWidth, MIN_NAME_WIDTH);
  });
  for (const row of tight) row.classList.add(TIGHT);
}
