// @ts-check
// The Usage window's Cost: today's and this week's, by computer and workspace, and each day's. It's what Claude Code
// says its sessions cost: Termilly has no such figure for the other agents.

import { escapeHtml } from './ui.js';
import { AGENT_KIND } from './constants.js';
import { WEEK_DAYS } from './util.js';
import { FULL } from './usagerules.js';
import { COST_DAYS, agentName } from './usagereport.js';
import { bigHtml, counted, figureHtml, groupHtml, money, segHtml, shareHtml, whereHtml, whyHtml } from './usageparts.js';

/** @typedef {import('./usageparts.js').UsageData} UsageData */
/** @typedef {import('./usagereport.js').CostUse} CostUse */
/** @typedef {import('./usagereport.js').DayCost} DayCost */

const DAYS = 'data-us-days';
const view = { days: WEEK_DAYS };

/** The computers that say what they cost. @param {UsageData} d */
const costs = d => d.reports.flatMap(({ name, report }, i) => (report.cost ? [{ name, here: i === 0, cost: report.cost }] : []));
/** @param {number[]} list */
const sum = list => list.reduce((a, b) => a + b, 0);

/** @param {string} name @param {string} place @param {number} usd @param {number} most */
const costRow = (name, place, usd, most) => `<div class="us-row"><span class="us-name">${escapeHtml(name)}${whereHtml(place)}</span>${shareHtml(usd, most)}<span class="us-value wide">${money(usd)}</span></div>`;

/** Every computer's days added up, oldest first. @param {CostUse[]} list @param {number} count @returns {DayCost[]} */
export function daysTogether(list, count) {
  /** @type {Map<string, number>} */
  const byDay = new Map();
  for (const { days } of list) for (const { day, usd } of days) byDay.set(day, (byDay.get(day) ?? 0) + usd);
  return [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)).slice(-count).map(([day, usd]) => ({ day, usd }));
}

/** A ledger's day (YYYY-MM-DD) as it reads. @param {string} day @param {Intl.DateTimeFormatOptions} how */
const dayName = (day, how) => new Date(`${day}T00:00`).toLocaleDateString(undefined, how);
const SHORT_DAY = Object.freeze({ month: /** @type {const} */ ('short'), day: /** @type {const} */ ('numeric') });
const WEEKDAY = Object.freeze({ weekday: /** @type {const} */ ('short') });

/** @param {DayCost[]} days */
function chartHtml(days) {
  const most = Math.max(...days.map(d => d.usd), Number.EPSILON);
  const bars = days.map(d => `<i title="${escapeHtml(`${dayName(d.day, SHORT_DAY)}: ${money(d.usd)}`)}"><b style="height:${((d.usd / most) * FULL).toFixed(1)}%"></b></i>`).join('');
  const labels = days.length > WEEK_DAYS ? [days[0], days[days.length - 1]].map(d => dayName(d.day, SHORT_DAY)) : days.map(d => dayName(d.day, WEEKDAY));
  return `<div class="us-days${days.length > WEEK_DAYS ? ' month' : ''}">${bars}</div><div class="us-days-names${days.length > WEEK_DAYS ? ' ends' : ''}">${labels.map(l => `<span>${escapeHtml(l)}</span>`).join('')}</div>
    <div class="us-legend"><i></i>${agentName(AGENT_KIND.claude)} ${money(sum(days.map(d => d.usd)))}</div>`;
}

/** @type {import('./usageparts.js').Topic} */
export const COST_TOPIC = {
  id: 'cost', name: 'Cost',
  hint(d) {
    const all = costs(d);
    return { text: all.length ? money(sum(all.map(c => c.cost.today))) : '' };
  },
  html(d) {
    const title = 'Cost today and this week, by computer and workspace';
    const all = costs(d);
    if (!all.length) return figureHtml(title, '<div class="us-none">Dollars are off in Settings.</div>');
    const most = Math.max(...all.map(c => c.cost.today));
    const spaces = all.flatMap(c => Object.entries(c.cost.workspaces).map(([name, usd]) => ({ name, usd, place: c.here ? '' : c.name }))).sort((a, b) => b.usd - a.usd);
    const where = all.length > 1 ? `, on ${counted(all.length, 'computer')}` : '';
    const plan = all.some(c => c.cost.plan) ? ' On a plan it’s API value, not a bill.' : '';
    const range = segHtml(DAYS, [[WEEK_DAYS, '7 days'], [COST_DAYS, '30 days']], view.days);
    return figureHtml(title, bigHtml(money(sum(all.map(c => c.cost.today))), `today${where} · ${money(sum(all.map(c => c.cost.week)))} this week`)
        + (all.length > 1 ? groupHtml('By computer, today') + all.map(c => costRow(c.name, '', c.cost.today, most)).join('') + whyHtml('An agent over SSH is counted on the computer its terminal is on.') : '')
        + (spaces.length ? groupHtml('By workspace, today') + spaces.map(s => costRow(s.name, s.place, s.usd, spaces[0].usd)).join('') : ''),
      `Claude Code’s only: the other agents’ cost isn’t known.${plan}`)
      + figureHtml('Cost by day', groupHtml('Cost by day', range) + chartHtml(daysTogether(all.map(c => c.cost), view.days)));
  },
  click(target) {
    const days = target.closest(`[${DAYS}]`)?.getAttribute(DAYS);
    if (days) view.days = Number(days);
    return !!days;
  },
};
