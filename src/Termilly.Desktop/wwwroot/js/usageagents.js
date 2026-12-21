// @ts-check
// The Usage window's Context and Team runs: every agent terminal, fullest first, and what each running team used, on
// this computer and the paired ones.

import { state } from './store.js';
import { escapeHtml } from './ui.js';
import { RUN_STATE } from './constants.js';
import { formatTokens } from './util.js';
import { focusTab } from './panes.js';
import { openTerminalThere } from './remotepc.js';
import { FULL, HIGH, level } from './usagerules.js';
import { agentBadge, bigHtml, counted, figureHtml, groupHtml, money, percent, stackHtml, whereHtml, whyHtml } from './usageparts.js';

/** @typedef {import('./usageparts.js').UsageData} UsageData */
/** @typedef {import('./usagereport.js').AgentUse} AgentUse */
/** @typedef {import('./usagereport.js').RunUse} RunUse */

const GO_TO = 'data-us-terminal';
const ON_COMPUTER = 'data-us-computer';
const RING = Object.freeze({ size: 18, middle: 9, radius: 7 });

/** Every agent terminal, fullest first. @param {UsageData} d */
const agents = d => d.reports.flatMap(({ id, name, report }) => report.agents.map(a => ({ ...a, computer: id, place: [id ? name : '', a.where].filter(Boolean).join(' · ') })))
  .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1));

/** @param {number} used */
function ringHtml(used) {
  const round = 2 * Math.PI * RING.radius;
  const circle = `cx="${RING.middle}" cy="${RING.middle}" r="${RING.radius}"`;
  return `<svg class="us-ring ${level(used)}" viewBox="0 0 ${RING.size} ${RING.size}" aria-hidden="true"><circle class="all" ${circle}/><circle class="part" ${circle} stroke-dasharray="${((round * Math.min(FULL, used)) / FULL).toFixed(1)} ${round.toFixed(1)}"/></svg>`;
}

/** @param {AgentUse & { computer: string, place: string }} a */
function agentRow(a) {
  const figures = a.percent === null ? '<span class="us-value context">No figures yet</span>'
    : `${ringHtml(a.percent)}<span class="us-value context">${percent(a.percent)} · ${formatTokens(a.tokens)} / ${formatTokens(a.size)}</span>`;
  return `<button class="us-row tall" ${GO_TO}="${escapeHtml(a.id)}" ${ON_COMPUTER}="${escapeHtml(a.computer)}">${agentBadge(a.agent)}<span class="us-name">${escapeHtml(a.title)}${whereHtml(a.place)}<span class="us-sub">${escapeHtml(a.model)}</span></span>${figures}</button>`;
}

/** @type {import('./usageparts.js').Topic} */
export const CONTEXT_TOPIC = {
  id: 'context', name: 'Context',
  hint(d) {
    const top = agents(d)[0]?.percent ?? null;
    return top === null ? { text: '' } : { text: percent(top), tone: top >= HIGH ? level(top) : '' };
  },
  html(d) {
    const rows = agents(d).map(agentRow).join('');
    return figureHtml('Context fill and model, each agent terminal', groupHtml('Agent terminals, everywhere') + (rows || '<div class="us-none">No agent is running.</div>'),
      'Every agent terminal in one list, fullest first; tokens beside the percent. A click goes to the terminal.');
  },
  click(target) {
    const row = target.closest(`[${GO_TO}]`);
    if (!row) return false;
    const id = row.getAttribute(GO_TO) ?? '';
    const computer = row.getAttribute(ON_COMPUTER);
    if (computer) openTerminalThere(computer, id);
    else focusTab(state.tabs.get(id) ?? null);
    return true;
  },
};

/** A run's state, as its row says it. @type {Readonly<Record<string, string>>} */
const STATE_WORD = Object.freeze({ [RUN_STATE.planning]: 'planning', [RUN_STATE.planReady]: 'plan waits for you', [RUN_STATE.running]: 'running', [RUN_STATE.paused]: 'paused' });

/** @param {RunUse} run @param {string} place */
function runHtml(run, place) {
  const known = run.members.filter(m => m.cost > 0);
  const tokens = run.tokens ? `${formatTokens(run.tokens)} tokens` : '';
  const members = run.members.map(m => `<div class="us-row">${agentBadge(m.agent)}<span class="us-name">${escapeHtml(m.name)}</span><span class="us-value wide">${m.cost ? money(m.cost) : '-'}</span></div>`);
  return `<div class="us-account-head">${escapeHtml(run.name)}${whereHtml(place)}<span class="us-plan">${STATE_WORD[run.state] ?? ''} · ${counted(run.members.length, 'member')}</span></div>
    ${bigHtml(money(run.cost), tokens)}${known.length > 1 ? stackHtml(known.map(m => m.cost)) : ''}${members.join('')}`;
}

/** @type {import('./usageparts.js').Topic} */
export const RUNS_TOPIC = {
  id: 'runs', name: 'Team runs',
  hint(d) {
    const count = d.reports.reduce((n, r) => n + r.report.runs.length, 0);
    return { text: count ? `${count} running` : '' };
  },
  html(d) {
    const runs = d.reports.flatMap(({ id, name, report }) => report.runs.map(run => runHtml(run, id ? name : '')));
    return figureHtml('Team runs', runs.length ? runs.join('') + whyHtml('The cost is Claude Code’s only.') : '<div class="us-none">No team is running.</div>',
      'What a running team used so far, and each member’s share.');
  },
};
