// @ts-check
// Small markup helpers shared by the header, sidebar and search.

import { BADGES, PROFILE_SOURCES, state, tagColor, profileOf, shownAgent, sourceOf, isSsh } from './store.js';
import { DAY_MS, WEEK_DAYS } from './util.js';
import { BADGE_PICTURES, BADGE_VECTORS } from './badgeicons.js';
import { PROFILE_ICON } from './constants.js';
import { agentKind } from './agentkinds.js';
import { comingAgent } from './comingagent.js';
import { RETURN_ICON, DETACH_ICON, CLOSE_ICON } from './windows.js';
import { GIT_ICONS } from './giticons.js';
import { pixelIcon, pixelIconOfRows, smallPixelIconOfRows, stair } from './pixelicon.js';

/** Draft outlines for the terminal title bar and its View picker: 1px lines on pixel middles, kept to about 12px of the
 * 16px box so they are no bigger than the bar's pixel icons. @param {string} path */
const draftIcon = path => `<svg class="draft-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="square" stroke-linejoin="miter" d="${path}"/></svg>`;

/** A badge's sizes, by their class: small in lists and headers, tiny on a terminal under the one that started it. */
export const BADGE_SIZE = Object.freeze({ tiny: 'tiny', small: 'small', large: 'lg' });
/** Counts on badges and buttons stop at this (99+). */
const MAX_COUNT = 99;

/**
 * A count for a badge or button: the number, or 99+ past that.
 * @param {number} n
 */
export const countText = n => (n > MAX_COUNT ? `${MAX_COUNT}+` : String(n));

/** @type {Record<string, string>} */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * Escapes text for use inside markup (tab names, tags and output are user content).
 * @param {unknown} text
 */
export const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

/** How many characters of a line a search's row shows, and how many of them come before the match. */
const SNIPPET_WIDTH = 90;
const SNIPPET_LEAD = 30;

/**
 * Escapes text and wraps each occurrence of `needle` in <mark>.
 * @param {string} text
 * @param {string} needle lower-case
 */
export function highlight(text, needle) {
  if (!needle) return escapeHtml(text);
  const lower = text.toLowerCase();
  let out = '';
  let i = 0;
  for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, i)) {
    out += escapeHtml(text.slice(i, at)) + `<mark>${escapeHtml(text.slice(at, at + needle.length))}</mark>`;
    i = at + needle.length;
  }
  return out + escapeHtml(text.slice(i));
}

/**
 * A line cut to about `width` characters around the first match.
 * @param {string} line
 * @param {string} needle
 * @param {number} [width]
 */
export function snippet(line, needle, width = SNIPPET_WIDTH) {
  const at = needle ? line.toLowerCase().indexOf(needle) : -1;
  const trimmed = line.trim();
  if (at < 0 || line.length <= width) return highlight(trimmed.slice(0, width), needle);
  const start = Math.max(0, at - SNIPPET_LEAD);
  return (start > 0 ? '…' : '') + highlight(line.slice(start, start + width).trim(), needle);
}

/** A colour as CSS takes it: #rgb to #rrggbbaa, or rgb()/rgba() of numbers. */
const CSS_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*)?\))$/i;

/**
 * A colour for a style attribute: itself when it's a colour, else transparent. Themes from plugins and colours in
 * settings are user content, and a style attribute shouldn't carry anything else.
 * @param {unknown} value
 */
export const cssColor = value => (typeof value === 'string' && CSS_COLOR.test(value.trim()) ? value.trim() : 'transparent');

/**
 * A name (a font's) as the inside of a CSS string.
 * @param {string} text
 */
export const cssString = text => text.replace(/["\\]/g, '\\$&');

/**
 * Keys as keycaps: 'Ctrl Shift T' is three, and '/' between two shortcuts reads "or".
 * @param {string} keys
 */
export const keysHtml = keys => keys.split(' ').map(k => (k === '/' ? '<span class="kbd-or">or</span>' : `<kbd>${escapeHtml(k)}</kbd>`)).join('');

/**
 * A path for a label laid out right to left (so a long path is cut at its start, keeping the file's end): marked as
 * left-to-right text, so a leading / (Linux) stays in front instead of moving to the end.
 * @param {string | null | undefined} path
 */
export const ltrPath = path => `‎${path ?? ''}‎`;

/**
 * A profile's badge: its icon's picture (badgeicons.js), or the short text of an icon without one.
 * @param {{ icon?: string } | null | undefined} profile
 * @param {string} [extraClass]
 * @param {string} [title] its tooltip
 * @param {string} [corner] a small mark on its corner
 */
export function badgeHtml(profile, extraClass = BADGE_SIZE.small, title, corner = '') {
  const icon = profile?.icon ?? '';
  const picture = badgeMarkHtml(icon, extraClass)
    || `<span class="badge-text">${escapeHtml(/** @type {Record<string, string>} */ (BADGES)[icon] ?? '>_')}</span>`;
  return `<span class="badge ${extraClass}" data-icon="${escapeHtml(icon)}"${title ? ` title="${escapeHtml(title)}"` : ''}>${picture}${corner}</span>`;
}

/** The pixels of a badge picture: a full one, and one at half strength (HALF_TONE). */
const PIXEL = Object.freeze({ full: '#', half: '+' });
/** How strong a half-strength pixel is. */
const HALF_TONE = 0.5;

/** One 1px square per `pixel` character in a picture's rows, as a path. */
const pixelsPath = (/** @type {string[]} */ rows, /** @type {string} */ pixel) =>
  rows.map((row, y) => [...row].map((p, x) => (p === pixel ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');

/**
 * A picture of whole pixels, as an SVG at its own size, which keeps it sharp.
 * @param {string[]} rows
 */
function pixelPicture(rows) {
  const full = pixelsPath(rows, PIXEL.full);
  const half = pixelsPath(rows, PIXEL.half);
  const [w, h] = [rows[0].length, rows.length];
  const halfPath = half ? `<path fill="currentColor" fill-opacity="${HALF_TONE}" stroke="none" d="${half}"/>` : '';
  return `<svg class="badge-mark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges"><path fill="currentColor" stroke="none" d="${full}"/>${halfPath}</svg>`;
}

/**
 * An icon's picture for a badge, at the badge's size, or '' for an icon without one.
 * @param {string} icon
 * @param {string} [extraClass] the badge's size, alone or among its other classes
 */
export function badgeMarkHtml(icon, extraClass = BADGE_SIZE.small) {
  const classes = extraClass.split(' ');
  const tiny = classes.includes(BADGE_SIZE.tiny), small = tiny || classes.includes(BADGE_SIZE.small);
  // An icon from settings may be any text: only the pictures' own keys count, never one an object inherits.
  if (Object.hasOwn(BADGE_VECTORS, icon)) {
    const vector = BADGE_VECTORS[icon];
    // One drawn for each size has its own; one for both is scaled.
    const drawn = 'small' in vector ? ((tiny && vector.tiny) || (small ? vector.small : vector.large)) : vector;
    if (tiny) return vectorPicture(drawn, VECTOR_PX.tiny);
    return vectorPicture(drawn, drawn.px ?? (small ? VECTOR_PX.small : VECTOR_PX.large) - (drawn.smallerBy ?? 0));
  }
  const picture = Object.hasOwn(BADGE_PICTURES, icon) ? BADGE_PICTURES[icon] : null;
  return picture ? pixelPicture((tiny && picture.tiny) || (small ? picture.small : picture.large)) : '';
}

/** A vector mark's size in pixels, unless its own says otherwise: even, like the badges' insides, so it sits in their middle. */
const VECTOR_PX = Object.freeze({ tiny: 12, small: 14, large: 18 });

/**
 * A vector mark (badgeicons.js BADGE_VECTORS) at a size.
 * @param {import('./badgeicons.js').BadgeVector} vector
 * @param {number} px
 */
const vectorPicture = (vector, px) => `<svg class="badge-mark" viewBox="${vector.viewBox}" width="${px}" height="${px}">`
  + `<path fill="currentColor" fill-rule="evenodd" stroke="none" d="${vector.path}"/></svg>`;

/** SSH's letters on an agent's badge when the agent runs at the other end of an SSH connection: a 13 by 9 tag, pixel by pixel. */
const OVER_SSH_ROWS = ['.............', '.............', '.###.###.#.#.', '.#...#...#.#.', '.###.###.###.', '...#...#.#.#.', '.###.###.#.#.', '.............', '.............'];
const OVER_SSH_MARK = `<span class="badge-corner"><svg viewBox="0 0 ${OVER_SSH_ROWS[0].length} ${OVER_SSH_ROWS.length}" shape-rendering="crispEdges"><path d="${pixelsPath(OVER_SSH_ROWS, PIXEL.full)}"/></svg></span>`;

/** A small mark on a badge's corner, and what the badge's hover says of it first. @typedef {{ html: string, says: string }} BadgeMark */

/**
 * A terminal's badge: its shell's, or the agent's while one runs in it, whatever terminal it started in (back to the
 * shell's when it exits). One another terminal started shows its agent from the start. Another computer's terminal shows
 * what that computer says runs in it.
 * @param {Tab} tab
 * @param {string} [extraClass]
 * @param {BadgeMark | null} [mark] on its lower right corner
 */
export function tabBadgeHtml(tab, extraClass = BADGE_SIZE.small, mark = null) {
  if (tab.virtual?.icon) return badgeHtml({ icon: tab.virtual.icon }, extraClass);
  const here = shownAgent(tab), agent = here ?? comingAgent(tab);
  if (!agent) return badgeHtml(profileOf(tab), extraClass, mark?.says, mark?.html);
  const { icon, name } = agentKind(agent), does = here ? 'running' : 'starting';
  const overSsh = isSsh(tab), says = `${name} is ${does} ${overSsh ? 'over SSH' : 'here'}`;
  return badgeHtml({ icon }, extraClass, mark ? `${mark.says}\n${says}` : says, `${overSsh ? OVER_SSH_MARK : ''}${mark?.html ?? ''}`);
}

/**
 * <option>s for every profile, in an <optgroup> per source (Shells, WSL, Your profiles, SSH hosts).
 * @param {string | null} [selectedId]
 */
export function profileOptionsHtml(selectedId) {
  return PROFILE_SOURCES.map(([source, label]) => {
    const options = state.profiles.filter(p => sourceOf(p) === source).map(p =>
      `<option value="${escapeHtml(p.id)}"${p.id === selectedId ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('');
    return options && `<optgroup label="${escapeHtml(label)}">${options}</optgroup>`;
  }).join('');
}

/** The small activity mark, as a row in a list shows it. */
export const MINI_ACTIVITY = 'mini';

/**
 * The spinner (or progress ring) for a terminal's activity (see activityOf); empty when idle.
 * @param {import('./store.js').Activity | null} activity
 * @param {string} [extraClass]
 */
export function activityHtml(activity, extraClass = '') {
  if (!activity) return '';
  const percent = activity.percent === undefined ? '' : ` style="--p:${Math.max(0, Math.min(100, activity.percent))}"`;
  return `<span class="activity ${activity.kind} ${extraClass}"${percent} role="img" title="${escapeHtml(activity.title)}" aria-label="${escapeHtml(activity.title)}"></span>`;
}

/**
 * A tag's chip, in its colour.
 * @param {string} name
 * @param {{ mini?: boolean }} [options]
 */
export function tagChipHtml(name, { mini = false } = {}) {
  return `<span class="tag${mini ? ' mini' : ''}" style="--c:${tagColor(name)}">${escapeHtml(name)}</span>`;
}

export const ICONS = {
  close: '<svg viewBox="0 0 10 10"><path d="M1 1l8 8M9 1L1 9"/></svg>',
  // Drawn on the pixel grid for 16px at a 1px stroke (menus show them that way): straight lines sit on .5, dots
  // are whole-pixel squares, so they stay sharp instead of smearing across two pixels.
  cross: '<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
  // Hide (js/panes.js setAsideTab): the terminal's screen with a dotted edge; the terminal stays in its workspace's list, dimmed, with this mark.
  setAside: pixelIcon('3 3 2 1,7 3 2 1,11 3 2 1,3 12 2 1,7 12 2 1,11 12 2 1,2 4 1 2,2 7 1 2,2 10 1 2,13 4 1 2,13 7 1 2,13 10 1 2,5 6 1 1,6 7 1 1,5 8 1 1,8 9 3 1'),
  /** Closing a terminal, from its header: as tall as the header's other icons (ICONS.close is the 10px one panels use). */
  closeTerminal: '<svg viewBox="0 0 16 16"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>',
  /** Every title bar's close, the window's own cross (index.html .window-controls). */
  closeWindow: CLOSE_ICON,
  more: pixelIcon('3 7 2 2,7 7 2 2,11 7 2 2'),
  hash: '<svg viewBox="0 0 16 16"><path d="M6.5 3v10M10.5 3v10M3 6.5h10M3 10.5h10"/></svg>',
  puzzle: '<svg viewBox="0 0 16 16"><path d="M6.5 3a1.5 1.5 0 0 1 3 0v1.5h3v3H11a1.5 1.5 0 0 0 0 3h1.5v3h-3V12a1.5 1.5 0 0 0-3 0v1.5h-4v-3H4a1.5 1.5 0 0 0 0-3H2.5v-3h4z"/></svg>',
  ssh: pixelIconOfRows(BADGE_PICTURES[PROFILE_ICON.ssh].large),
  serial: '<svg viewBox="0 0 16 16"><rect x="2.5" y="5.5" width="11" height="5" rx="1.5"/><rect x="4" y="7" width="2" height="2" fill="currentColor" stroke="none"/><rect x="7" y="7" width="2" height="2" fill="currentColor" stroke="none"/><rect x="10" y="7" width="2" height="2" fill="currentColor" stroke="none"/></svg>',
  diff: '<svg viewBox="0 0 16 16"><path d="M4.5 2.5v6M1.5 5.5h6M8.5 11.5h6"/><path d="M10 2.5l-4 11"/></svg>',
  processes: '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11M2.5 7.5h11M2.5 11.5h7"/></svg>',
  network: '<svg viewBox="0 0 16 16"><path d="M4.5 2.5v9M2.5 9.5l2 2 2-2M11.5 13.5v-9M9.5 6.5l2-2 2 2"/></svg>',
  port: '<svg viewBox="0 0 16 16"><rect x="3.5" y="6.5" width="9" height="7" rx="1.5"/><path d="M5.5 6.5V3.5M10.5 6.5V3.5M6 9.5h4"/></svg>',
  disk: '<svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 9.5h11"/><rect x="10" y="11" width="2" height="1" fill="currentColor" stroke="none"/></svg>',
  stop: '<svg viewBox="0 0 16 16"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5"/></svg>',
  // The title bar's Stop: a solid 6px square, on whole pixels (research/mockups/terminal-titlebar-stop A).
  /** An arrow up: send what's typed. */
  send: '<svg viewBox="0 0 16 16"><path d="M8.5 13.5v-10M4.5 7.5l4-4 4 4"/></svg>',
  stopSquare: pixelIcon('5 5 6 6'),
  chevronUp: '<svg viewBox="0 0 16 16"><path d="M3.5 10L8 5.5 12.5 10"/></svg>',
  reset: '<svg viewBox="0 0 16 16"><path d="M3.5 8.5a4.5 4.5 0 1 0 1.3-3.2M3.5 2.5v3h3"/></svg>',
  chevronDown: '<svg viewBox="0 0 16 16"><path d="M3.5 6L8 10.5 12.5 6"/></svg>',
  // A window with its title bar: the title bar's buttons, as a kind of thing to add.
  titleBar: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M1.5 5.5h13"/></svg>',
  // A window with its title bar and sidebar: the layout, Normal or Minimal.
  layout: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M1.5 5.5h13M5.5 5.5v8"/></svg>',
  pin: '<svg viewBox="0 0 16 16"><path d="M5.5 2.5h5M6.5 2.5v5l-2 2v1h7v-1l-2-2v-5M8 10.5v4"/></svg>',
  // Notification center Auto-open: a side panel with chevrons sliding out of it.
  sidePanelOpen: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1.25"/><path d="M10.5 2.5v11M5.5 6L3.5 8l2 2M8 6L6 8l2 2"/></svg>',
  todo: pixelIcon('2 5 1 1,3 6 1 1,4 5 1 1,5 4 1 1,7 5 6 1,2 10 1 1,3 11 1 1,4 10 1 1,5 9 1 1,7 10 6 1'),
  /** The list at 12 to 14px (a team's chips), where whole pixels drawn for 16px would blur. */
  todoSmall: '<svg viewBox="0 0 16 16"><path d="M2.5 5.5l1 1 2-2M2.5 8.5l1 1 2-2M2.5 11.5l1 1 2-2M7.5 5.5h6M7.5 8.5h6M7.5 11.5h6"/></svg>',
  /** The sidebar's To do mark, whole pixels at 12px (css/notes.css .note-mark). */
  todoMark: smallPixelIconOfRows([
    '............',
    '............',
    '....#.......',
    '#..#..######',
    '.##.........',
    '.#..........',
    '............',
    '....#.......',
    '#..#..######',
    '.##.........',
    '.#..........',
    '............',
  ]),
  /** The pen of text not sent yet, whole pixels at 12px (js/draftmark.js). */
  draftMark: smallPixelIconOfRows([
    '............',
    '........##..',
    '.......#..#.',
    '......#...#.',
    '.....#...#..',
    '....#...#...',
    '...#...#....',
    '..#...#.....',
    '.#...#......',
    '.#.##.......',
    '.##.........',
    '............',
  ]),
  chevronLeft: '<svg viewBox="0 0 16 16"><path d="M10 3.5L5.5 8l4.5 4.5"/></svg>',
  chevronRight: '<svg viewBox="0 0 16 16"><path d="M6 3.5L10.5 8 6 12.5"/></svg>',
  /** A sidebar row's fold, drawn for its 11px (css/sidebar.css .ws-chev). */
  rowChevron: '<svg viewBox="0 0 12 12"><path d="M4.5 3L7.5 6 4.5 9"/></svg>',
  /** The arrow that folds what's under a row: small before a name, as large as the marks at a row's end (css/sidebar.css). */
  foldArrow: '<svg viewBox="0 0 12 12"><path class="fold-near" d="M4.5 3L7.5 6 4.5 9"/><path class="fold-end" d="M3.5 1L8.5 6 3.5 11"/></svg>',
  folder: '<svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h3l1 1h5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>',
  bell: '<svg viewBox="0 0 16 16"><path d="M4.5 11V7.5a3.5 3.5 0 0 1 7 0V11l1.5 1.5h-10z"/><path d="M6.5 14a1.5 1.5 0 0 0 3 0"/></svg>',
  copy: '<svg viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/></svg>',
  /** A disk: save. */
  save: '<svg viewBox="0 0 16 16"><path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5.5 2.5v3h5v-3M4.5 13.5v-4h7v4"/></svg>',
  /** A clipboard with lines. */
  paste: '<svg viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="11" rx="1"/><path d="M6.5 2.5h3v2h-3zM5.5 7.5h5M5.5 10.5h3"/></svg>',
  /** Two links of a chain. */
  web: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><ellipse cx="8" cy="8" rx="2.5" ry="5.5"/><path d="M2.5 8.5h11"/></svg>',
  link: '<svg viewBox="0 0 16 16"><path d="M6.5 5.5h-2a3 3 0 0 0 0 6h2M9.5 5.5h2a3 3 0 0 1 0 6h-2M5.5 8.5h5"/></svg>',
  /** A speech bubble: asking an agent. */
  ask: '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/><path d="M5.5 6.5h5M5.5 8.5h3"/></svg>',
  broadcast: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="1.5"/><path d="M5 5a4.2 4.2 0 0 0 0 6M11 5a4.2 4.2 0 0 1 0 6M3 3a7 7 0 0 0 0 10M13 3a7 7 0 0 1 0 10"/></svg>',
  tag: pixelIcon(`2 2 6 1,2 3 1 5,${stair(8, 3, 6, 1, 1)},${stair(3, 8, 6, 1, 1)},${stair(12, 9, 4, -1, 1)},4 4 2 2`),
  rename: '<svg viewBox="0 0 16 16"><path d="M2.5 12.5H6l6.5-6.5-3-3-7 7z"/></svg>',
  // Into a window of its own (an arrow leaving a frame open at its corner), and back (an arrow going in).
  detach: DETACH_ICON,
  attach: RETURN_ICON,
  move: '<svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M5.5 8.5h6M9.5 6.5l2 2-2 2"/></svg>',
  history: '<svg viewBox="0 0 16 16"><path d="M3.5 8.5a5 5 0 1 0 1.46-3.54M3.5 4v2.5H6"/><path d="M8.5 6v2.5l2 1.5"/></svg>',
  plus: '<svg viewBox="0 0 16 16"><path d="M8.5 4v9M4 8.5h9"/></svg>',
  /** A row's +, on a 13-unit grid for 13px (the sidebar's rows). */
  rowPlus: '<svg viewBox="0 0 13 13"><path d="M6.5 2v9M2 6.5h9"/></svg>',
  markdown: '<svg viewBox="0 0 16 16"><path d="M3.5 2.5h6l3 3v8h-9z"/><path d="M9.5 2.5v3h3M5.5 11.5v-3l1.5 1.5 1.5-1.5v3"/></svg>',
  star: '<svg viewBox="0 0 16 16"><path d="M8 2.5l1.7 3.5 3.8.5-2.8 2.6.7 3.9L8 11.2 4.6 13l.7-3.9-2.8-2.6 3.8-.5z"/></svg>',
  // A branch: two commits on a line and one off it.
  ...GIT_ICONS,
  // Background tasks: a terminal, and the edge of one behind it.
  backgroundTasks: pixelIcon('5 2 9 1,13 3 1 8,2 5 10 1,2 6 1 7,11 6 1 7,2 13 10 1,4 7 1 1,5 8 1 1,4 9 1 1,7 10 3 1'),
  // A GitHub issue: a circle with a dot, the same glyph the Git window shows for an open one.
  issue: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5"/><circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none"/></svg>',
  // A window with a tab on top: terminals as tabs.
  tabs: '<svg viewBox="0 0 16 16"><path d="M2.5 13.5v-8h11v8zM2.5 5.5v-3h5v3"/></svg>',
  /** A file attached to a task, a sheet of paper, and the way back from a task's page. */
  clip: '<svg viewBox="0 0 16 16"><path d="M5.5 5v6a2.5 2.5 0 0 0 5 0V4a1.5 1.5 0 0 0-3 0v6.5"/></svg>',
  file: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3"/></svg>',
  back: '<svg viewBox="0 0 16 16"><path d="M13.5 8.5h-11M6.5 4.5l-4 4 4 4"/></svg>',
  trash: '<svg viewBox="0 0 16 16"><path d="M2.5 4.5h11M6.5 4.5v-2h3v2M4.5 4.5l.75 9h5.5l.75-9"/></svg>',
  palette: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/></svg>',
  /** A framed picture: a hill and the sun, its frame's lines on the pixel grid. */
  picture: '<svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="9" rx="1"/><path d="M2.5 11.5l3.5-3.5 3 3 1.5-1.5 3 3"/><circle cx="10.5" cy="6.5" r="1"/></svg>',
  lock: '<svg viewBox="0 0 16 16"><rect x="3.5" y="7.5" width="9" height="6" rx="1.5"/><path d="M5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5"/></svg>',
  /** The lock with its shackle open, its right end stopping above the body: Allow everything. */
  unlock: '<svg viewBox="0 0 16 16"><rect x="3.5" y="7.5" width="9" height="6" rx="1.5"/><path d="M5.5 7.5V5a2.5 2.5 0 0 1 5 0"/></svg>',
  appearance: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v11A5.5 5.5 0 0 0 8 2.5z" fill="currentColor" stroke="none"/></svg>',
  phone: '<svg viewBox="0 0 16 16"><rect x="4.5" y="1.5" width="7" height="13" rx="1.5"/><path d="M7 12.5h2"/></svg>',
  /** A screen with a phone in front of it: remote access, from phones and other computers. */
  remote: '<svg viewBox="0 0 16 16"><path d="M8.5 10.5h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v2M4.5 13.5h4"/><rect x="10.5" y="7.5" width="4" height="7" rx="1"/></svg>',
  terminal: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M4.5 6.5l2 1.5-2 1.5M8 9.5h3.5"/></svg>',
  workspaces: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M6.5 2.5v11"/></svg>',
  // An agent (Settings): a head with two eyes, every line on the pixel grid.
  agents: '<svg viewBox="0 0 16 16"><rect x="3.5" y="4.5" width="9" height="8" rx="1.5"/><path d="M6.5 4.5v-2h3v2M1.5 7.5v3M14.5 7.5v3M6.5 10.5h3"/><rect x="6" y="7" width="1" height="1" fill="currentColor" stroke="none"/><rect x="9" y="7" width="1" height="1" fill="currentColor" stroke="none"/></svg>',
  keyboard: '<svg viewBox="0 0 16 16"><rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/><path d="M5.5 9.5h5"/><rect x="4" y="6" width="1" height="1" fill="currentColor" stroke="none"/><rect x="6" y="6" width="1" height="1" fill="currentColor" stroke="none"/><rect x="8" y="6" width="1" height="1" fill="currentColor" stroke="none"/><rect x="10" y="6" width="1" height="1" fill="currentColor" stroke="none"/><rect x="12" y="6" width="1" height="1" fill="currentColor" stroke="none"/></svg>',
  info: '<svg viewBox="0 0 16 16"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M8.5 8v3"/><rect x="8" y="5.5" width="1" height="1" fill="currentColor" stroke="none"/></svg>',
  sun: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.8"/><path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1"/></svg>',
  moon: '<svg viewBox="0 0 16 16"><path d="M13 9.6A5.5 5.5 0 0 1 6.4 3 5.5 5.5 0 1 0 13 9.6z"/></svg>',
  /** A speech bubble with a prompt's chevron: what you asked an agent. */
  /** The agent views (compact.js), one window each: Minimal, a prompt and an answer; Compact, a dot and a line per step; Full, the shell prompt. */
  // A split's new half, shaded: to the right, or below (the task viewer's list).
  splitRight: '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11v9h-11zM8.5 3.5v9"/><rect x="9" y="4" width="4" height="8" fill="currentColor" stroke="none" opacity=".45"/></svg>',
  splitDown: '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11v9h-11zM2.5 8.5h11"/><rect x="3" y="9" width="10" height="3" fill="currentColor" stroke="none" opacity=".45"/></svg>',
  viewFull: draftIcon('M2.5 4.5H13.5V12.5H2.5Z M4.5 6.5L6.5 8.5 4.5 10.5 M7.5 10.5H10.5'),
  prompts: draftIcon('M2.5 3.5H13.5V9.5H7.5L4.5 12.5V9.5H2.5Z M4.5 5.5H11.5 M4.5 7.5H9.5'),
  terminalClose: draftIcon('M4.5 4.5L11.5 11.5 M11.5 4.5L4.5 11.5'),
  // Center 1px strokes on half coordinates so both edges land on pixel boundaries.
  viewCompact: draftIcon('M2.5 4.5H13.5V12.5H2.5Z M4.5 6.5H8.5 M7.5 10.5H11.5'),
  viewMinimal: draftIcon('M2.5 4.5H13.5V12.5H2.5Z M4.5 8.5H11.5'),
  viewDetailed: draftIcon('M2.5 4.5H13.5V12.5H2.5Z M4.5 6.5H11.5 M4.5 8.5H11.5 M4.5 10.5H9.5'),
  viewCustom: draftIcon('M2.5 4.5H13.5V12.5H2.5Z M4.5 6.5H11.5 M9.5 5.5V7.5 M4.5 10.5H11.5 M6.5 9.5V11.5'),
  viewTick: draftIcon('M2.5 8L6 11.5 13.5 4'),
  /** The Agents tab among the 13px font tabs (Settings, Appearance): Full's view in lines, as whole pixels would blur there. */
  agentFont: '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11v9h-11z"/><rect x="4" y="5" width="1" height="1" fill="currentColor" stroke="none"/><path d="M6.5 5.5h5"/><rect x="6" y="7" width="6" height="4" fill="currentColor" stroke="none"/></svg>',
  /** A small caret beside a button's icon: it opens a menu. Drawn for 8px. */
  caret: '<svg viewBox="0 0 8 8"><path d="M1.5 3l2.5 2.5L6.5 3"/></svg>',
  /** A tick in a menu's hint column, drawn for 12px. */
  tick: '<svg viewBox="0 0 12 12"><path d="M2.5 6.5l2 2 5-5"/></svg>',
  /** Braces: a snippet (as on termilly.com). */
  snippet: '<svg viewBox="0 0 16 16"><path d="M6.5 2.5h-1a1 1 0 0 0-1 1v3L3 8l1.5 1.5v3a1 1 0 0 0 1 1h1M9.5 2.5h1a1 1 0 0 1 1 1v3L13 8l-1.5 1.5v3a1 1 0 0 1-1 1h-1"/></svg>',
  /** The Chat box's keys (js/compactcomposer.js): a slash on a key for the commands, an at sign for the files. */
  commands: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M9.5 5.5l-3 5"/></svg>',
  mention: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.5"/><path d="M10.5 5.5v3.25a1.5 1.5 0 0 0 3 0V8A5.5 5.5 0 1 0 11 12.6"/></svg>',
  /** A lightning bolt: an action (as on termilly.com). */
  action: '<svg viewBox="0 0 16 16"><path d="M9 1.5l-6 8h4.5l-1 5 6.5-8H8.5z"/></svg>',
  // The approval modes (js/compactmoderules.js): one shield, and inside it a question (ask first), a pencil (edits go
  // through), a tick (checked for you) or a warning (nothing is checked).
  shieldAsk: '<svg viewBox="0 0 16 16"><path d="M8.5 1.5l5 2v4c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-4z"/><path d="M7 6.5a1.5 1.5 0 1 1 2.3 1.3c-.5.3-.8.6-.8 1.2M8.5 11v.5"/></svg>',
  shieldEdit: '<svg viewBox="0 0 16 16"><path d="M8.5 1.5l5 2v4c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-4z"/><path d="M6.5 10.5l.5-2 3-3 1.5 1.5-3 3z"/></svg>',
  shieldCheck: '<svg viewBox="0 0 16 16"><path d="M8.5 1.5l5 2v4c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-4z"/><path d="M6 8l2 2 3-3.5"/></svg>',
  shieldAlert: '<svg viewBox="0 0 16 16"><path d="M8.5 1.5l5 2v4c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-4z"/><path d="M8.5 5v3.5M8.5 10.5v.5"/></svg>',
  // An open book: the docs.
  book: '<svg viewBox="0 0 16 16"><path d="M8.5 4.5v9M8.5 4.5c-1-1-2.5-1.5-6-1.5v9c3.5 0 5 .5 6 1.5 1-1 2.5-1.5 6-1.5v-9c-3.5 0-5 .5-6 1.5z"/></svg>',
  // Discord's mark, as Discord draws it (path from Simple Icons, CC0); a trademark of Discord Inc.
  discord: '<svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>',
  // LinkedIn's, Reddit's and Product Hunt's marks, as they draw them (paths from Simple Icons, CC0); their owners' trademarks.
  linkedin: '<svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>',
  reddit: '<svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z"/></svg>',
  productHunt: '<svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M13.604 8.4h-3.405V12h3.405c.995 0 1.801-.806 1.801-1.801 0-.993-.805-1.799-1.801-1.799zM12 0C5.372 0 0 5.372 0 12s5.372 12 12 12 12-5.372 12-12S18.628 0 12 0zm1.604 14.4h-3.405V18H7.801V6h5.804c2.319 0 4.2 1.88 4.2 4.199 0 2.321-1.881 4.201-4.201 4.201z"/></svg>',
  // A speech bubble: where Termilly is talked about.
  social: '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/></svg>',
  // An arrow down onto a line: a new version to fetch.
  update: '<svg viewBox="0 0 16 16"><path d="M8.5 2.5v8M5.5 7.5l3 3 3-3M3.5 13.5h10"/></svg>',
  // GitHub's mark, from Octicons (github.com/primer/octicons, MIT; THIRD-PARTY-NOTICES.md has its notice).
  github: '<svg viewBox="0 0 16 16"><path fill="currentColor" stroke="none" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>',
  note: '<svg viewBox="0 0 16 16"><path d="M3.5 2.5h6l3 3v8h-9z"/><path d="M9.5 2.5v3h3M5.5 8.5h5M5.5 10.5h3.5"/></svg>',
  // A play triangle: hear a sound.
  play: '<svg viewBox="0 0 16 16"><path d="M5.5 3.5v9l7-4.5z"/></svg>',
  search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3 3"/></svg>',
  /** A funnel: narrow a list down. */
  filter: '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11l-4 5v4l-3 1.5v-5.5z"/></svg>',
  /** Two sliders, as on the title bar's Settings: a panel's own settings. */
  settings: '<svg viewBox="0 0 16 16"><path d="M2.5 4.5h4M10.5 4.5h3M2.5 11.5h2M8.5 11.5h5"/><circle cx="8.5" cy="4.5" r="1.8"/><circle cx="6.5" cy="11.5" r="1.8"/></svg>',
  // A box with an arrow out of its corner: open something outside Termilly.
  launch: '<svg viewBox="0 0 16 16"><path d="M7.5 3.5h-4v9h9v-4M9.5 3.5h3v3M12.5 3.5l-5 5"/></svg>',
  monitor: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="8.5" rx="1.5"/><path d="M5.5 13.5h5M8 11v2.5"/></svg>',
  /** A triangle with "!": the agent itself warns about what it asks. */
  warning: '<svg viewBox="0 0 16 16"><path d="M8.5 2.5l6 11h-12z"/><path d="M8.5 6.5v3.5"/><rect x="8" y="11" width="1" height="1" fill="currentColor" stroke="none"/></svg>',
  /** A clock: time left. */
  clock: '<svg viewBox="0 0 16 16"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M8.5 5.5v3.5h2.5"/></svg>',
};

/** A time of day: "14:05". @param {number} ms */
export const formatTime = ms => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * Formats a past timestamp: "14:05" today, "yesterday 18:40", "Mon 09:12", or a date.
 * @param {number} ms
 */
export function formatWhen(ms) {
  const d = new Date(ms);
  const now = new Date();
  const time = formatTime(ms);
  const startOfDay = (/** @type {Date} */ x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS);
  if (days === 0) return time;
  if (days === 1) return `yesterday ${time}`;
  if (days < WEEK_DAYS) return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** What a button or a toast says once something is on the clipboard. */
export const COPIED = 'Copied';
