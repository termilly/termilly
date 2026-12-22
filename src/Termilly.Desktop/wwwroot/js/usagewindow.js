// @ts-check
// The Quick bar's Usage window (research/mockups/usage-meter-window A): topics on the left, each with its number of the
// moment, and the picked one's figures on the right. Its button opens and closes it, and it stays open beside the work
// until then or its ×. Everything is measured only while it's open (js/usagesamples.js).

import { on, emit, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { SIDE } from './popups.js';
import { placeBy } from './anchored.js';
import { find, targetOf } from './dom.js';
import { patchHtml } from './patchdom.js';
import { restoreFocus } from './panes.js';
import { SECTION } from './settings/page.js';
import { SECOND_MS, MINUTE_MS, timeAgo } from './util.js';
import { windowOf } from './claudeusage.js';
import { PLAN_WINDOW } from './plan.js';
import { AGENTS, agentKind } from './agentkinds.js';
import { agentName } from './usagereport.js';
import { FULL, level, mergeAccounts } from './usagerules.js';
import { askServersNow, measuredHere, pairedUses, reports, serverUses, startSampling } from './usagesamples.js';
import { ACCOUNTS_TOPIC, LIMITS_TOPIC } from './usagelimits.js';
import { COST_TOPIC } from './usagecost.js';
import { CONTEXT_TOPIC, RUNS_TOPIC } from './usageagents.js';
import { warningsTopic } from './usagewarnings.js';
import { COMPUTER_TOPIC, OTHERS_TOPIC, TERMILLY_TOPIC } from './usagecomputers.js';
import { onTerminalsChanged, TERMINALS_TOPIC } from './usageterminals.js';
import { percent } from './usageparts.js';

/** @typedef {import('./usageparts.js').Topic} Topic */
/** @typedef {import('./usageparts.js').UsageData} UsageData */

/** @type {{ name: string, topics: Topic[] }[]} */
const GROUPS = [
  { name: 'Usage', topics: [LIMITS_TOPIC, ACCOUNTS_TOPIC, COST_TOPIC, CONTEXT_TOPIC, RUNS_TOPIC, warningsTopic(() => pick(LIMITS_TOPIC))] },
  { name: 'Resources', topics: [COMPUTER_TOPIC, TERMILLY_TOPIC, TERMINALS_TOPIC, OTHERS_TOPIC] },
];
const TOPICS = GROUPS.flatMap(g => g.topics);
const TOPIC = 'data-us-topic';

document.body.insertAdjacentHTML('beforeend', `<div class="usage-window" role="dialog" aria-label="Usage" hidden>
  <div class="us-head"><span>Usage</span><button class="pane-btn us-close" title="Close" aria-label="Close">${ICONS.close}</button></div>
  <div class="us-body"><nav class="us-nav"></nav><div class="us-shown"></div></div>
  <div class="us-foot"><span class="us-updated"></span><button class="us-more">More in Settings</button></div></div>`);
const panel = /** @type {HTMLElement} */ (document.body.lastElementChild);
const nav = find(panel, '.us-nav'), shown = find(panel, '.us-shown'), updated = find(panel, '.us-updated');

/** @type {{ topic: Topic, anchor: HTMLElement | null, side: string, stop: () => void }} */
const view = { topic: LIMITS_TOPIC, anchor: null, side: SIDE.above, stop: () => {} };

export const isUsageOpen = () => !panel.hidden;

/** @returns {UsageData} */
function data() {
  const all = reports();
  return { now: Date.now(), reports: all, accounts: mergeAccounts(all.map(r => ({ name: r.name, accounts: r.report.accounts }))), measured: measuredHere(), paired: pairedUses(), servers: serverUses() };
}

/** @param {Topic} t @param {UsageData} d */
function topicHtml(t, d) {
  const { text, tone = '' } = t.hint(d);
  const on = t === view.topic;
  return `<button class="us-topic${on ? ' on' : ''}" ${TOPIC}="${t.id}"${on ? ' aria-current="true"' : ''}>${t.name}${text ? `<span class="us-hint ${tone}">${escapeHtml(text)}</span>` : ''}</button>`;
}

/** @param {number} at */
const ageText = at => (!at ? '' : Date.now() - at < MINUTE_MS ? `Updated ${Math.max(1, Math.round((Date.now() - at) / SECOND_MS))}s ago` : `Updated ${timeAgo(at)}`);

function draw() {
  if (panel.hidden || document.hidden) return;
  const d = data();
  patchHtml(nav, GROUPS.map(g => `<div class="us-nav-group">${g.name}</div>${g.topics.map(t => topicHtml(t, d)).join('')}`).join(''));
  patchHtml(shown, view.topic.html(d));
  updated.textContent = ageText(view.topic.updated?.(d) ?? d.now);
}

/** @param {Topic} topic */
function pick(topic) {
  if (topic === view.topic) return;
  view.topic = topic;
  if (topic === OTHERS_TOPIC) askServersNow(draw);
  draw();
  shown.scrollTop = 0;
}

/** By its button; without one that shows, in the middle. */
function place() {
  if (view.anchor?.isConnected && view.anchor.offsetParent) return placeBy(panel, view.anchor, view.side);
  panel.style.left = `${Math.max(0, Math.round((innerWidth - panel.offsetWidth) / 2))}px`;
  panel.style.top = `${Math.max(0, Math.round((innerHeight - panel.offsetHeight) / 2))}px`;
}

/**
 * Opens it on Limits, by a Quick bar button or, without one, in the middle; open already, it goes to Limits.
 * @param {HTMLElement | null} button
 * @param {string} side where it goes from the button (popups.js SIDE)
 */
export function openUsage(button, side) {
  if (isUsageOpen()) return pick(LIMITS_TOPIC);
  Object.assign(view, { topic: LIMITS_TOPIC, anchor: button, side });
  panel.hidden = false;
  view.stop = startSampling(draw, () => view.topic === OTHERS_TOPIC);
  draw();
  shown.scrollTop = 0;
  place();
  emit(EVENTS.usageWindow);
}

function closeUsage() {
  view.stop();
  panel.hidden = true;
  emit(EVENTS.usageWindow);
}

/** @param {HTMLElement} button @param {string} side */
export const toggleUsage = (button, side) => (isUsageOpen() ? closeUsage() : openUsage(button, side));

panel.addEventListener('click', e => {
  const target = targetOf(e);
  const topic = TOPICS.find(t => t.id === target.closest(`[${TOPIC}]`)?.getAttribute(TOPIC));
  if (topic) pick(topic);
  else if (target.closest('.us-close')) closeUsage();
  else if (target.closest('.us-more')) emit(EVENTS.openSettings, SECTION.notifications);
  else if (view.topic.click?.(target)) draw();
});
// It stays open beside the work, so a click in it leaves the keyboard with the terminal, as the Quick bar's do.
panel.addEventListener('mousedown', e => { if (targetOf(e).closest('button')) e.preventDefault(); });
panel.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  closeUsage();
  restoreFocus();
});
onTerminalsChanged(draw);
for (const event of [EVENTS.planChanged, EVENTS.settings, EVENTS.teams]) on(event, draw);
document.addEventListener('visibilitychange', draw);
addEventListener('resize', () => { if (isUsageOpen()) place(); });

// ---- Its button ----

/** This PC's agent whose 5-hour limit is fullest, or null while none is known. */
function fullestHere() {
  const known = Object.keys(AGENTS).filter(kind => agentKind(kind).limits).map(kind => ({ kind, fiveHour: windowOf(PLAN_WINDOW.fiveHour, kind, null), week: windowOf(PLAN_WINDOW.sevenDay, kind, null) })).filter(a => a.fiveHour || a.week);
  return known.sort((a, b) => (b.fiveHour?.used ?? 0) - (a.fiveHour?.used ?? 0))[0] ?? null;
}

/** The icon's two bars: where each starts, and how wide it fills. */
const ICON_BAR = Object.freeze({ tops: [2, 9], width: 14 });

/** The button's icon, the meter itself, and its name. @returns {{ icon: string, name: string }} */
export function usageButton() {
  const top = fullestHere();
  const icon = [top?.fiveHour, top?.week].map((w, i) => {
    const y = ICON_BAR.tops[i], used = w?.used ?? 0;
    return `<g class="${level(used)}"><path d="M.5 ${y}.5h15v3H.5z"/><path class="fill" d="M1 ${y + 1}h${Math.round((Math.min(FULL, used) / FULL) * ICON_BAR.width)}v2H1z"/></g>`;
  }).join('');
  const says = top ? [top.fiveHour && `5-hour ${percent(top.fiveHour.used)}`, top.week && `week ${percent(top.week.used)}`].filter(Boolean).join(', ') : '';
  return { icon: `<svg class="us-icon" viewBox="0 0 16 16" aria-hidden="true">${icon}</svg>`, name: top ? `Usage: ${agentName(top.kind)} ${says}` : 'Usage' };
}
