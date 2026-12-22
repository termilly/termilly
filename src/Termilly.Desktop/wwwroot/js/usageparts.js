// @ts-check
// What the Usage window's topics are drawn from: a figure with its title, a limit's bar, a line over time, a row, and
// how their numbers read. Only markup, no state.

import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { agentKind } from './agentkinds.js';
import { dollars } from './cost.js';
import { FULL, level } from './usagerules.js';
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from './util.js';

/** @typedef {import('./usagereport.js').UsageReport} UsageReport */
/** Everything the topics draw, taken once per redraw. @typedef {{ now: number, reports: { id: string, name: string, report: UsageReport }[], accounts: import('./usagerules.js').AccountUse[], measured: import('./usagesamples.js').Measured | null, paired: import('./usagesamples.js').PairedUse[], servers: import('./usagesamples.js').ServerUse[] }} UsageData */
/** The number beside a topic's name, and how loud it is (usagerules.js level). @typedef {{ text: string, tone?: string }} Hint */
/** A topic: click is offered every click in its figures and says whether it was its. @typedef {{ id: string, name: string, hint: (d: UsageData) => Hint, html: (d: UsageData) => string, click?: (target: Element) => boolean, updated?: (d: UsageData) => number }} Topic */

const KB = 1024;
const MB = KB * KB;
const GB = KB * MB;
const MINUTES_PER_HOUR = HOUR_MS / MINUTE_MS;

/** @param {number} n a percent, as it reads */
export const percent = n => `${Math.round(n)}%`;
/** @param {number} bytes */
export const memory = bytes => (bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.round(bytes / MB)} MB`);
/** "21.4 / 32 GB". @param {number} used @param {number} total */
export const memoryOf = (used, total) => `${(used / GB).toFixed(1)} / ${Math.round(total / GB)} GB`;
/** @param {number} usd */
export const money = usd => (usd ? dollars(usd) : '$0.00');
/** @param {number} ms */
export const clock = ms => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
/** "1h 22m", "58m". @param {number} ms */
function span(ms) {
  const min = Math.max(1, Math.round(ms / MINUTE_MS));
  const hours = Math.floor(min / MINUTES_PER_HOUR);
  return hours ? `${hours}h ${String(min % MINUTES_PER_HOUR).padStart(2, '0')}m` : `${min}m`;
}
/**
 * When a window resets: "Resets in 1h 22m", or its day and time when that's over a day off; '' when it isn't said.
 * @param {number | null | undefined} resetsAt in seconds
 * @param {number} now
 */
export function resetsText(resetsAt, now) {
  if (!resetsAt) return '';
  const at = resetsAt * SECOND_MS;
  return at - now < DAY_MS ? `Resets in ${span(at - now)}` : `Resets ${new Date(at).toLocaleDateString(undefined, { weekday: 'short' })} ${clock(at)}`;
}

/** @param {string} kind an agent */
export const agentBadge = kind => badgeHtml({ icon: agentKind(kind).icon });
/** Where something runs, when that isn't this PC. @param {string} place */
export const whereHtml = place => (place ? `<span class="us-where">${escapeHtml(place)}</span>` : '');
/** @param {string} heading @param {string} [side] */
export const groupHtml = (heading, side = '') => `<div class="us-group">${escapeHtml(heading)}${side}</div>`;
/** @param {string} text */
export const whyHtml = text => `<p class="us-why">${escapeHtml(text)}</p>`;
/** @param {string} title @param {string} html @param {string} [why] */
export const figureHtml = (title, html, why = '') => `<section class="us-figure"><h5>${escapeHtml(title)}</h5>${why ? whyHtml(why) : ''}${html}</section>`;
/** @param {string} value @param {string} rest */
export const bigHtml = (value, rest) => `<div class="us-big"><b>${escapeHtml(value)}</b><span>${escapeHtml(rest)}</span></div>`;

/** @param {number} n */
const within = n => Math.max(0, Math.min(FULL, n));

/**
 * A bar, amber from 80% and red from 95%.
 * @param {number} used in percent
 * @param {number | null} [time] where time is in the window, 0 to 1
 */
export const barHtml = (used, time = null) => `<span class="us-bar ${level(used)}"><i style="width:${within(used).toFixed(1)}%"></i>${time === null ? ''
  : `<u style="left:${within(time * FULL).toFixed(1)}%" title="Where time is in the window"></u>`}</span>`;

/** A share of the largest, as a small bar. @param {number} part @param {number} most */
export const shareHtml = (part, most) => `<span class="us-share"><b style="width:${most ? within((part / most) * FULL).toFixed(1) : 0}%"></b></span>`;

/** Parts of a whole side by side, each a shade lighter. @param {number[]} parts */
export const stackHtml = parts => `<div class="us-stack">${parts.map((p, i) => `<i class="s${i % STACK_SHADES}" style="flex:${p}"></i>`).join('')}</div>`;
/** How many shades css/usage.css has for them (.us-stack .s0…). */
const STACK_SHADES = 4;

const SPARK = Object.freeze({ width: 300, height: 34 });
const MINI = Object.freeze({ width: 60, height: 16 });

/**
 * A line over time: where each figure is along the span, so a line that's just begun starts at the right.
 * @param {{ at: number, value: number }[]} points oldest first
 * @param {{ now: number, ms: number, most?: number, mini?: boolean, hot?: boolean }} o
 */
export function sparkHtml(points, { now, ms, most = FULL, mini = false, hot = false }) {
  const { width, height } = mini ? MINI : SPARK;
  const at = points.map(p => `${Math.max(0, width - ((now - p.at) / ms) * width).toFixed(1)},${(height - 1 - Math.min(1, p.value / most) * (height - 2)).toFixed(1)}`);
  const line = at.length > 1 ? `<path d="M${at.join(' L')}"/>` : '';
  const area = at.length > 1 && !mini ? `<path class="area" d="M${at[0].split(',')[0]},${height} L${at.join(' L')} L${width},${height} Z"/>` : '';
  return `<svg class="${mini ? 'us-mini' : 'us-spark'}${hot ? ' hot' : ''}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${area}${line}</svg>`;
}

/**
 * A choice beside a heading (.seg).
 * @param {string} data the buttons' data attribute
 * @param {[number, string][]} options
 * @param {number} picked
 */
export const segHtml = (data, options, picked) => `<span class="seg">${options.map(([value, label]) =>
  `<button class="${value === picked ? 'on' : ''}" ${data}="${value}" aria-pressed="${value === picked}">${label}</button>`).join('')}</span>`;

/** A row's chevron. @param {boolean} open */
export const chevron = open => (open ? ICONS.chevronDown : ICONS.chevronRight);

/** @param {number} n @param {string} one */
export const counted = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
