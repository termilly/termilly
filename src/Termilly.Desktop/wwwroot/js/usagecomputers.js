// @ts-check
// The Usage window's This PC, Termilly and Other computers: CPU and memory of the whole computer, of Termilly's own
// parts, and of the paired computers and the servers SSH terminals are on.

import { state } from './store.js';
import { escapeHtml } from './ui.js';
import { APP_PART } from './constants.js';
import { MINUTE_MS } from './util.js';
import { FULL, level } from './usagerules.js';
import { KEEP_MS, looksOf } from './usagesamples.js';
import { barHtml, bigHtml, clock, figureHtml, groupHtml, memory, memoryOf, percent, segHtml, sparkHtml, stackHtml, whereHtml } from './usageparts.js';

/** @typedef {import('./usageparts.js').UsageData} UsageData */
/** @typedef {import('./usagereport.js').ComputerUse} ComputerUse */

const SPAN = 'data-us-span';
const MINUTES = KEEP_MS / MINUTE_MS;
const view = { minutes: MINUTES };
const NOT_READ = '<div class="us-none">Measuring…</div>';

/** @type {import('./usageparts.js').Topic} */
export const COMPUTER_TOPIC = {
  id: 'computer', name: 'This PC',
  hint: d => ({ text: d.measured?.computer ? percent(d.measured.computer.cpu) : '' }),
  html(d) {
    const c = d.measured?.computer;
    const range = segHtml(SPAN, [[1, '1 min'], [MINUTES, `${MINUTES} min`]], view.minutes);
    const ms = view.minutes * MINUTE_MS;
    const line = (/** @type {'cpu' | 'memory'} */ of) => sparkHtml(looksOf(ms).map(l => ({ at: l.at, value: l[of] })), { now: d.now, ms });
    const body = c ? `${groupHtml('This PC', range)}<div class="us-meter-head"><b>CPU</b><span class="us-pct">${percent(c.cpu)}</span></div>${line('cpu')}
      <div class="us-meter-head"><b>Memory</b><span class="us-pct">${memoryOf(c.memoryUsed, c.memoryTotal)}</span></div>${line('memory')}`
      : d.measured ? '<div class="us-none">Its figures can’t be read.</div>' : NOT_READ;
    return figureHtml('The computer’s CPU and memory', body, 'Everything on this PC, not only Termilly. The last 1 or 5 minutes.');
  },
  click(target) {
    const minutes = target.closest(`[${SPAN}]`)?.getAttribute(SPAN);
    if (minutes) view.minutes = Number(minutes);
    return !!minutes;
  },
};

/** Termilly's parts, as they read. @type {[string, string][]} */
const PARTS = [[APP_PART.app, 'App'], [APP_PART.pages, 'Pages (main window, detached windows)'], [APP_PART.graphics, 'Graphics'], [APP_PART.engine, 'Browser engine']];
/** @param {{ memory: number }[]} list */
const memoryTogether = list => list.reduce((sum, p) => sum + p.memory, 0);

/** @type {import('./usageparts.js').Topic} */
export const TERMILLY_TOPIC = {
  id: 'termilly', name: 'Termilly',
  hint: d => ({ text: d.measured ? memory(memoryTogether(d.measured.parts)) : '' }),
  html(d) {
    const m = d.measured;
    const parts = PARTS.flatMap(([id, name]) => (m?.parts ?? []).filter(p => p.part === id).map(p => ({ name, memory: p.memory })));
    const body = m ? bigHtml(memory(memoryTogether(m.parts)), `Termilly · terminals ${memory(memoryTogether(m.terminals))} more`) + stackHtml(parts.map(p => p.memory))
      + parts.map(p => `<div class="us-row"><span class="us-name">${p.name}</span><span class="us-value wide">${memory(p.memory)}</span></div>`).join('') : NOT_READ;
    return figureHtml('Termilly’s own memory', body, 'The app and its browser engine, split into its parts; terminals counted apart.');
  },
};

/** @param {number} used @param {string} text */
const cell = (used, text) => `<span class="us-cell">${barHtml(used)}<span class="${level(used)}">${text}</span></span>`;
/** @param {ComputerUse} c */
const cells = c => cell(c.cpu, percent(c.cpu)) + cell(c.memoryTotal ? (c.memoryUsed / c.memoryTotal) * FULL : 0, memory(c.memoryUsed));

/**
 * @param {string} name
 * @param {string} says beside its name
 * @param {ComputerUse | null} computer
 * @param {string} without what it says when it has no figures
 * @param {boolean} [online]
 */
const computerRow = (name, says, computer, without, online = true) => `<div class="us-row${online ? '' : ' offline'}"><span class="us-online"></span><span class="us-name">${escapeHtml(name)}${whereHtml(says)}</span>${computer ? cells(computer) : `<span class="us-sub">${without}</span>`}</div>`;

/** @param {number} count */
const agentsText = count => (count ? `${count} agent${count === 1 ? '' : 's'}` : 'no agents');

/** @param {import('./usagesamples.js').PairedUse} p */
function pairedRow(p) {
  if (p.online) return computerRow(p.name, p.report ? agentsText(p.report.agents.length) : '', p.report?.computer ?? null, p.asked ? 'Its Termilly gives no figures' : 'Measuring…');
  const says = p.offSince ? `Offline since ${clock(p.offSince)}` : 'Offline';
  return computerRow(p.name, p.report ? `${says}, figures from ${p.offSince ? 'then' : clock(p.at)}` : '', p.report?.computer ?? null, says, false);
}

/** @param {import('./usagesamples.js').ServerUse} s @param {UsageData} d */
function serverRow(s, d) {
  const here = d.reports[0].report.agents.filter(a => state.tabs.get(a.id)?.profile === s.id).length;
  return computerRow(`${s.name} (SSH)`, agentsText(here), s.computer, s.asked ? 'No figures' : 'Measuring…');
}

/** @type {import('./usageparts.js').Topic} */
export const OTHERS_TOPIC = {
  id: 'others', name: 'Other computers',
  hint(d) {
    const count = d.paired.length + d.servers.length;
    return { text: count ? String(count) : '' };
  },
  html(d) {
    const rows = d.paired.map(pairedRow).join('') + d.servers.map(s => serverRow(s, d)).join('');
    const head = '<div class="us-row us-heads"><span class="us-name"></span><span class="us-cell">CPU</span><span class="us-cell">Memory</span></div>';
    return figureHtml('Paired computers and SSH hosts', rows ? head + rows : '<div class="us-none">None paired, and no SSH terminal is open.</div>',
      'Their CPU and memory through the paired connection or SSH; an offline one says since when.');
  },
};
