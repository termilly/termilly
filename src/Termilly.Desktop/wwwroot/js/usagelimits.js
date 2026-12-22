// @ts-check
// The Usage window's Limits and Accounts: every account once, with its 5-hour and weekly limit and how fast the 5-hour
// one goes; and what's signed in on each computer.

import { state, isSshProfile, runningAgent } from './store.js';
import { escapeHtml } from './ui.js';
import { isOrgKey } from './planchoice.js';
import { PLAN_WINDOW } from './plan.js';
import { SECOND_MS, timeAgo } from './util.js';
import { canRefresh, refreshLimits } from './planrefresh.js';
import { LIMITS_STALE_MS, liveWindow, paceOf, level, WINDOWS, FULL } from './usagerules.js';
import { limitPoints } from './limitpoints.js';
import { agentName } from './usagereport.js';
import { agentBadge, barHtml, clock, figureHtml, groupHtml, percent, resetsText, whereHtml } from './usageparts.js';

/** @typedef {import('./usageparts.js').UsageData} UsageData */
/** @typedef {import('./usageparts.js').Topic} Topic */
/** @typedef {import('./usagerules.js').AccountUse} AccountUse */
/** @typedef {import('./usagerules.js').WindowName} WindowName */

const LABEL = Object.freeze({ fiveHour: '5-hour', sevenDay: 'Week' });
const REFRESH = 'data-us-refresh';
/** The burn chart's box, and how far its lines keep from the edge. */
const BURN = Object.freeze({ width: 300, height: 64, edge: 4 });

/** @param {string | null} plan */
const planLabel = plan => (plan ? plan[0].toUpperCase() + plan.slice(1) : '');
/** @param {AccountUse} a */
const used5 = a => a.limits?.fiveHour?.used ?? 0;
/** @param {AccountUse} a @param {number} now */
const isStale = (a, now) => !!a.limits && now - a.limits.at > LIMITS_STALE_MS;

/** @param {AccountUse} a @param {WindowName} name @param {number} now */
function meterHtml(a, name, now) {
  const w = liveWindow(a.limits?.[name], now);
  if (!w) return '';
  const pace = paceOf(w, name, now);
  const says = !pace || pace.early || name !== PLAN_WINDOW.fiveHour ? '' : pace.runsOutAt ? `Runs out around ${clock(pace.runsOutAt)}` : 'On pace';
  const exact = w.resetsAt ? new Date(w.resetsAt * SECOND_MS).toLocaleString() : '';
  return `<div class="us-meter" title="${escapeHtml(exact ? `Resets ${exact}` : '')}"><div class="us-meter-head"><b>${LABEL[name]}</b><span class="us-pct">${percent(w.used)}</span></div>
    ${barHtml(w.used, pace?.gone ?? null)}
    <div class="us-under"><span>${resetsText(w.resetsAt, now)}</span>${says ? `<span class="us-pace${pace?.runsOutAt ? ' warn' : ''}">${says}</span>` : ''}</div></div>`;
}

/** How old the numbers are, once they are, with Refresh where this PC can ask. @param {AccountUse} a @param {UsageData} d */
function oldHtml(a, d) {
  if (!a.limits || !isStale(a, d.now)) return '';
  const here = a.places.includes(d.reports[0].name);
  const running = [...state.tabs.values()].some(t => runningAgent(t) === a.agent);
  const button = here && canRefresh(a.agent) ? `<button class="btn small" ${REFRESH}="${a.agent}">Refresh</button>` : '';
  return `<div class="us-under us-old"><span>Updated ${timeAgo(a.limits.at)}${here && !running ? `, no ${escapeHtml(agentName(a.agent))} running` : ''}</span>${button}</div>`;
}

/** @param {AccountUse} a @param {UsageData} d */
function accountHtml(a, d) {
  const meters = meterHtml(a, PLAN_WINDOW.fiveHour, d.now) + meterHtml(a, PLAN_WINDOW.sevenDay, d.now);
  return `<div class="us-account${isStale(a, d.now) ? ' old' : ''}"><div class="us-account-head">${agentBadge(a.agent)}<span>${escapeHtml(agentName(a.agent))}</span><span class="us-plan">${escapeHtml(planLabel(a.plan))}</span><span class="us-places">${escapeHtml(a.places.join(', '))}</span></div>
    ${meters || '<div class="us-none">No figures yet.</div>'}</div>${oldHtml(a, d)}`;
}

/**
 * The 5-hour window so far: what was seen of it, even use, and where it goes at this pace.
 * @param {AccountUse} a
 * @param {number} now
 */
function burnHtml(a, now) {
  const w = liveWindow(a.limits?.fiveHour, now);
  const pace = w && paceOf(w, PLAN_WINDOW.fiveHour, now);
  if (!w?.resetsAt || !pace) return '';
  const { width, height, edge } = BURN;
  const start = w.resetsAt * SECOND_MS - WINDOWS.fiveHour.ms;
  const x = (/** @type {number} */ at) => (((at - start) / WINDOWS.fiveHour.ms) * width).toFixed(1);
  const y = (/** @type {number} */ used) => (height - edge - (Math.min(FULL, used) / FULL) * (height - 2 * edge)).toFixed(1);
  const seen = [...limitPoints(a.agent, a.key, w.resetsAt), { at: now, used: w.used }];
  const first = seen[0];
  // From the window's start to the first figure seen nothing is known: a faint line joins them.
  const before = `<line class="before" x1="0" y1="${y(0)}" x2="${x(first.at)}" y2="${y(first.used)}"/>`;
  const end = pace.runsOutAt ?? start + WINDOWS.fiveHour.ms;
  const there = pace.runsOutAt ? FULL : w.used / Math.max(pace.gone, Number.EPSILON);
  const ahead = pace.early ? '' : `<line class="ahead" x1="${x(now)}" y1="${y(w.used)}" x2="${x(end)}" y2="${y(there)}"/>`;
  return `${groupHtml(`This window, ${agentName(a.agent)}`)}<div class="us-burn ${level(w.used)}${pace.runsOutAt ? ' runs-out' : ''}"><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
    <line class="limit" x1="0" y1="${edge}" x2="${width}" y2="${edge}"/><line class="even" x1="0" y1="${height - edge}" x2="${width}" y2="${edge}"/>
    ${before}<polyline class="used" points="${seen.map(p => `${x(p.at)},${y(p.used)}`).join(' ')}"/>${ahead}</svg>
    <span class="us-burn-limit">limit</span><span class="us-burn-even">even use</span></div>
    <div class="us-under"><span>${percent(w.used)} used, ${percent(pace.gone * FULL)} of the window gone</span></div>`;
}

/** @param {AccountUse[]} accounts @param {number} now the one whose 5-hour limit is fullest */
const fullest = (accounts, now) => accounts.filter(a => liveWindow(a.limits?.fiveHour, now)).sort((a, b) => used5(b) - used5(a))[0] ?? null;

/** @type {Topic} */
export const LIMITS_TOPIC = {
  id: 'limits', name: 'Limits',
  hint(d) {
    const top = fullest(d.accounts, d.now);
    return top ? { text: percent(used5(top)), tone: level(used5(top)) } : { text: '' };
  },
  html(d) {
    const limits = d.accounts.filter(a => a.limits);
    if (!limits.length) return figureHtml('Limits, by account', `<div class="us-none">${state.settings.agents.claudeLimits ? 'None yet. They come with an agent’s next reply.' : 'Reading them is off in Settings.'}</div>`);
    const top = fullest(limits, d.now);
    const burn = top ? burnHtml(top, d.now) : '';
    return figureHtml('Limits, by account', limits.map(a => accountHtml(a, d)).join('')) + (burn ? figureHtml('Pace', burn) : '');
  },
  updated: d => Math.max(0, ...d.accounts.map(a => a.limits?.at ?? 0)),
  click(target) {
    const kind = target.closest(`[${REFRESH}]`)?.getAttribute(REFRESH);
    if (!kind) return false;
    refreshLimits(kind);
    return true;
  },
};

/** What's signed in, in words. @param {AccountUse[]} accounts */
const signedIn = accounts => accounts.map(a => `${agentName(a.agent)} ${planLabel(a.plan)}`.trim()).join(' · ') || 'Nothing known yet';

/** @param {string} name @param {string} tag @param {AccountUse[]} accounts */
const signedInRow = (name, tag, accounts) => `<div class="us-row"><span class="us-name">${escapeHtml(name)}${whereHtml(tag)}</span><span class="us-sub">${escapeHtml(signedIn(accounts))}</span></div>`;

/** Whether a computer's account is another one than this PC's. @param {AccountUse[]} there @param {AccountUse[]} here */
function isSecond(there, here) {
  const keyIn = (/** @type {AccountUse[]} */ list) => list.find(a => isOrgKey(a.key))?.key;
  const [mine, theirs] = [keyIn(here), keyIn(there)];
  return !!mine && !!theirs && mine !== theirs;
}

/** @type {Topic} */
export const ACCOUNTS_TOPIC = {
  id: 'accounts', name: 'Accounts',
  hint: d => ({ text: d.accounts.length ? String(d.accounts.length) : '' }),
  html(d) {
    const own = (/** @type {AccountUse[]} */ list) => list.filter(a => a.places.includes(''));
    const here = own(d.reports[0].report.accounts);
    const computers = d.reports.map(({ name, report }, i) => signedInRow(name, i && isSecond(own(report.accounts), here) ? 'second account' : '', own(report.accounts)));
    const servers = [...new Set(d.reports.flatMap(r => r.report.accounts.flatMap(a => a.places.filter(Boolean))))].map(place => {
      const ssh = state.profiles.some(p => p.name === place && isSshProfile(p));
      return signedInRow(place, ssh ? 'SSH' : '', d.reports.flatMap(r => r.report.accounts).filter(a => a.places.includes(place)));
    });
    return figureHtml('Accounts, by computer', groupHtml('Signed in') + computers.join('') + servers.join(''),
      'What is signed in on each computer. An account’s limits are under Limits, once, however many computers use it.');
  },
};
