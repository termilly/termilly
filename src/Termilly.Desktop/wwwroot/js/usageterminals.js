// @ts-check
// The Usage window's Terminals: each one's memory, CPU over the last minute, the ports it listens on, and what runs in
// it, where a runaway process can be ended. Only this PC's.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, tabTitle } from './store.js';
import { escapeHtml, tabBadgeHtml } from './ui.js';
import { MINUTE_MS } from './util.js';
import { focusTab } from './panes.js';
import { openPort, portsOf } from './gitstatus.js';
import { HIGH } from './usagerules.js';
import { looksOf } from './usagesamples.js';
import { chevron, figureHtml, memory, percent, shareHtml, sparkHtml, whyHtml } from './usageparts.js';

/** @typedef {import('./usageparts.js').UsageData} UsageData */
/** @typedef {import('./protocol.js').TerminalUse} TerminalUse */
/** @typedef {import('./protocol.js').ProcessUse} ProcessUse */
/** A terminal's use with its terminal. @typedef {TerminalUse & { tab: Tab }} OpenUse */

const GO_TO = 'data-us-go';
const PORT = 'data-us-port';
const UNFOLD = 'data-us-unfold';
const END = 'data-us-end';
const END_IN = 'data-us-end-in';
const ANSWER = 'data-us-end-answer';
const END_NOW = 'end';

const view = {
  /** The terminals unfolded to their processes. @type {Set<string>} */ unfolded: new Set(),
  /** The process End was pressed for, until it's answered. @type {{ id: string, process: ProcessUse } | null} */ asking: null,
  /** How the last one went. */ said: '', failed: false,
  /** @type {() => void} */ changed: () => {},
};
/** What to run when an ended process's answer comes. @param {() => void} changed */
export const onTerminalsChanged = changed => { view.changed = changed; };

/** @param {UsageData} d @returns {OpenUse[]} */
const uses = d => (d.measured?.terminals ?? []).flatMap(t => {
  const tab = state.tabs.get(t.id);
  return tab ? [{ ...t, tab }] : [];
});
/** @param {number} cpu */
const hot = cpu => cpu >= HIGH;
/** @param {number} cpu */
const cpuHtml = cpu => `<span class="us-value${hot(cpu) ? ' hot' : ''}">${percent(cpu)}</span>`;
/** A terminal's badge and name; a click goes to it. @param {OpenUse} t */
const nameHtml = t => `${tabBadgeHtml(t.tab)}<button class="us-name" ${GO_TO}="${t.id}">${escapeHtml(tabTitle(t.tab))}</button>`;

/** @param {OpenUse[]} list */
function memoryHtml(list) {
  const sorted = [...list].sort((a, b) => b.memory - a.memory);
  return sorted.map(t => `<div class="us-row">${nameHtml(t)}${shareHtml(t.memory, sorted[0].memory)}<span class="us-value wide">${memory(t.memory)}</span></div>`).join('');
}

/** @param {(look: import('./usagesamples.js').Look) => number} of @param {number} cpu @param {number} now */
const lastMinute = (of, cpu, now) => sparkHtml(looksOf(MINUTE_MS).map(l => ({ at: l.at, value: of(l) })), { now, ms: MINUTE_MS, mini: true, hot: hot(cpu) });

/** @param {OpenUse[]} list @param {UsageData} d */
function cpuRows(list, d) {
  const rows = [...list].sort((a, b) => b.cpu - a.cpu).map(t => `<div class="us-row">${nameHtml(t)}${lastMinute(l => l.terminals[t.id] ?? 0, t.cpu, d.now)}${cpuHtml(t.cpu)}</div>`);
  const own = d.measured?.appCpu ?? 0;
  return `<div class="us-row us-heads"><span class="us-name"></span><span class="us-value wide">last minute</span><span class="us-value" title="Of one core">CPU</span></div>${rows.join('')}
    <div class="us-row"><span class="us-own"></span><span class="us-name">Termilly</span>${lastMinute(l => l.app, own, d.now)}${cpuHtml(own)}</div>`;
}

/** @param {OpenUse[]} list */
function portsHtml(list) {
  const rows = list.filter(t => portsOf(t.tab).length).map(t => `<div class="us-row">${nameHtml(t)}<span class="us-ports">${portsOf(t.tab).map(p =>
    `<button class="port-chip" ${PORT}="${p}" title="Open localhost:${p}">:${p}</button>`).join('')}</span><span class="us-value wide">${memory(t.memory)}</span></div>`);
  return rows.join('') || '<div class="us-none">None listens on a port.</div>';
}

/** @param {OpenUse} t @param {ProcessUse} p */
const processRow = (t, p) => `<div class="us-row"><span class="us-name${hot(p.cpu) ? ' hot' : ''}">${escapeHtml(p.name)}</span>${cpuHtml(p.cpu)}<span class="us-value wide">${memory(p.memory)}</span>
  <span class="us-end">${p.shell ? '' : `<button class="btn small danger-outline${hot(p.cpu) ? ' always' : ''}" ${END}="${p.pid}" ${END_IN}="${t.id}">End process</button>`}</span></div>`;

/** The question, under its terminal. @param {OpenUse} t */
const askHtml = t => (view.asking?.id === t.id ? `<div class="us-confirm">End ${escapeHtml(view.asking.process.name)} and what it started? The terminal stays open.
  <div class="btn-row"><button class="btn small danger-outline" ${ANSWER}="${END_NOW}">End process</button><button class="btn small" ${ANSWER}="">Cancel</button></div></div>` : '');

/** @param {OpenUse[]} list */
function processesHtml(list) {
  const rows = list.filter(t => t.processes.length > 1).sort((a, b) => b.cpu - a.cpu).map(t => {
    const open = view.unfolded.has(t.id);
    const tree = open ? `<div class="us-tree">${[...t.processes].sort((a, b) => b.cpu - a.cpu || b.memory - a.memory).map(p => processRow(t, p)).join('')}</div>${askHtml(t)}` : '';
    return `<button class="us-row us-fold" ${UNFOLD}="${t.id}" aria-expanded="${open}">${chevron(open)}${tabBadgeHtml(t.tab)}<span class="us-name">${escapeHtml(tabTitle(t.tab))}</span>${cpuHtml(t.cpu)}<span class="us-value wide">${memory(t.memory)}</span></button>${tree}`;
  });
  const said = view.said ? `<div class="us-confirm${view.failed ? '' : ' done'}">${escapeHtml(view.said)}</div>` : '';
  return (rows.join('') || '<div class="us-none">Nothing runs in a terminal but its shell.</div>') + said;
}

async function endAsked() {
  const asked = view.asking;
  view.asking = null;
  if (!asked) return;
  const { pid, name, started } = asked.process;
  const answer = await request(PAGE.usageEndProcess, { id: asked.id, pid, started });
  view.failed = !!answer?.error;
  view.said = answer?.error || `Ended ${name}. The terminal is still open.`;
  view.changed();
}

/** @param {string} id @param {number} pid @param {UsageData} d */
function ask(id, pid, d) {
  const process = d.measured?.terminals.find(t => t.id === id)?.processes.find(p => p.pid === pid);
  view.said = '';
  view.asking = process ? { id, process } : null;
}

/** The data last drawn, for the process a click is on. @type {UsageData | null} */
let drawn = null;

/** @param {Element} target @returns {boolean} */
function click(target) {
  const of = (/** @type {string} */ name) => target.closest(`[${name}]`)?.getAttribute(name);
  const [port, end, answer, fold, go] = [of(PORT), of(END), of(ANSWER), of(UNFOLD), of(GO_TO)];
  if (port) openPort(port);
  else if (end && drawn) ask(of(END_IN) ?? '', Number(end), drawn);
  else if (answer === END_NOW) void endAsked();
  else if (answer === '') view.asking = null;
  else if (fold) { if (!view.unfolded.delete(fold)) view.unfolded.add(fold); }
  else if (go) focusTab(state.tabs.get(go) ?? null);
  else return false;
  return true;
}

/** @type {import('./usageparts.js').Topic} */
export const TERMINALS_TOPIC = {
  id: 'terminals', name: 'Terminals',
  hint(d) {
    const list = uses(d);
    const top = Math.max(0, ...list.map(t => t.cpu));
    return { text: list.length ? percent(top) : '', tone: hot(top) ? 'full' : '' };
  },
  html(d) {
    drawn = d;
    const list = uses(d);
    if (!list.length) return figureHtml('Memory of each terminal', `<div class="us-none">${d.measured ? 'No terminal is running.' : 'Measuring…'}</div>`);
    return figureHtml('Memory of each terminal', memoryHtml(list) + whyHtml('Only this PC’s terminals. An agent over SSH or on a paired computer uses that machine’s memory and CPU: see Other computers.'))
      + figureHtml('CPU of each terminal and of Termilly', cpuRows(list, d))
      + figureHtml('Ports each terminal listens on', portsHtml(list))
      + figureHtml('Stop a terminal’s runaway process', processesHtml(list));
  },
  click,
};
