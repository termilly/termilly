// @ts-check
// The agent session in a terminal's status bar (Claude Code's or Codex's): the model, how full the context is, the
// plan's 5-hour limit and the cost, in a few small items; clicking one shows the rest. The host reads the numbers from
// the session's own file (ClaudeUsage.cs, CodexUsage.cs), and Claude's plan limits from its status line
// (Termilly.Agent/StatusLine.cs), Codex's from its session file. On a server or in WSL there's no file on this PC: the
// status line's figures (model, context, cost, limits; shell/remote/termilly-hook.sh) are all there is.

import { HOST } from './protocol.js';
import { onHost } from './host.js';
import { state, on, emit, wsById, runningAgent, EVENTS } from './store.js';
import { planLimits, anyLimits, currentPlan, isSubscription, refreshedByThisPc, PLAN_WINDOW } from './plan.js';
import { formatTokens, SECOND_MS, MINUTE_MS, HOUR_MS, DAY_MS } from './util.js';
import { costOf, costText, costTitle, costMode, dollars, workspaceCost, ledgerTotals, COST_LABEL } from './cost.js';
import { openPopover, SIDE } from './popups.js';
import { escapeHtml, formatWhen } from './ui.js';
import { SETTING_VALUES, AGENT_KIND } from './constants.js';
import { agentKind } from './agentkinds.js';
import { codexModelName } from './codexmodels.js';
import { claudeModelName } from './agentmodels.js';
import { LIMITS_STALE_MS } from './usagerules.js';

/**
 * A session's usage as the host read it from the transcript (ClaudeUsage.cs).
 * @typedef {{ session: string, model: string | null, input: number, output: number, cacheWrite: number,
 *   cacheRead: number, context: number, contextWindow: number, replies: number, compactions?: number,
 *   started?: string | null, last?: string | null, branch?: string | null, version?: string | null,
 *   estimatedUsd?: number | null }} ClaudeUsage
 */

/** @typedef {import('./plan.js').PlanLimits} PlanLimits */
/** @typedef {import('./plan.js').Plan} Plan */

/** The choices of the settings used here (C#'s SettingValues). */
const { costDisplay } = SETTING_VALUES;


/** How often the plan figures are redrawn while no new ones come. */
const REDRAW_MS = MINUTE_MS;
const MINUTES_PER_HOUR = HOUR_MS / MINUTE_MS;

/** A whole, in percent: the most a context can be full. */
const PERCENT = 100;
/** How full a context is, in percent, when its meter turns "high" and then "full". */
const HIGH_PERCENT = 70;
const FULL_PERCENT = 90;

/**
 * Claude Code's context figures from its status line, for one session.
 * @typedef {{ session: string | null, used: number, size: number, tokens: number | null }} ClaudeContext
 */
/**
 * Claude's figures for a terminal (tab.claude): from the transcript, and from the status line (with its model and its
 * effort level, Shared/EffortLevels.cs).
 * @typedef {{ usage: ClaudeUsage | null, context: ClaudeContext | null, model?: string | null, effort?: { level: string, session: string | null } | null }} ClaudeFigures
 */

/**
 * Claude's figures for a terminal, kept here: the usage read from the session's transcript, and the context figures
 * its status line reported ({ session, used, size, tokens }).
 * @param {Tab} tab
 */
const claudeOf = tab => (tab.claude ??= { usage: null, context: null, model: null });

/** Another agent takes the terminal: the figures, model and effort of the one before aren't its. @param {Tab} tab */
export function forgetUsage(tab) {
  tab.claude = undefined;
  emit(EVENTS.claudeUsage, tab);
}

/**
 * Each model's context window as Claude Code's status line gave it, so a session without those figures yet (just
 * started, or started before the status line was set) isn't measured against the transcript's 200k guess: a model
 * without "[1m]" in its name can still have a 1M window.
 * @type {Map<string, number>}
 */
const knownWindows = new Map();

/**
 * Remembers the window of the model a terminal's session runs, once its status line has reported it.
 * @param {Tab} tab
 */
function learnWindow(tab) {
  const c = tab.claude?.context;
  const u = tab.claude?.usage;
  if (c?.size && u?.model && (!c.session || c.session === u.session)) knownWindows.set(u.model, c.size);
}

const redrawAll = () => {
  for (const tab of state.tabs.values()) if (tab.claude || tab.agent) emit(EVENTS.claudeUsage, tab);
  if (!pop.hidden && popTab) fillUsage(popTab);
};

onHost(HOST.claudeUsage, m => {
  const tab = state.tabs.get(m.id);
  if (!tab) return;
  claudeOf(tab).usage = m.usage;
  learnWindow(tab);
  emit(EVENTS.claudeUsage, tab);
  if (!pop.hidden && popTab === tab) fillUsage(tab); // the details follow too
});

// The plan or its limits moved (plan.js).
on(EVENTS.planChanged, () => redrawAll());

// Claude Code's own context figures for a terminal's session, from its status line ({ session, used, size, tokens }).
onHost(HOST.claudeContext, m => {
  const tab = state.tabs.get(m.id);
  if (!tab) return;
  claudeOf(tab).context = { session: m.session ?? null, used: m.used, size: m.size, tokens: m.tokens ?? null };
  if (m.model) claudeOf(tab).model = m.model;
  learnWindow(tab);
  emit(EVENTS.claudeUsage, tab);
  if (!pop.hidden && popTab === tab) fillUsage(tab);
});

// The effort level Claude Code's status line says a terminal's session runs at (the model picker shows it).
onHost(HOST.claudeEffort, m => {
  const tab = state.tabs.get(m.id);
  if (!tab) return;
  claudeOf(tab).effort = { level: m.effort, session: m.session ?? null };
  emit(EVENTS.claudeUsage, tab);
});

// The plan figures age while nobody's replies bring new ones: redraw now and then so "as of" and the dimming follow.
const refreshLimits = () => { if (!document.hidden && anyLimits()) redrawAll(); };
setInterval(refreshLimits, REDRAW_MS);
document.addEventListener('visibilitychange', refreshLimits);

/**
 * @param {string} kind
 * @param {Tab} tab
 */
const limitsStale = (kind, tab) => !!planLimits(kind, tab) && Date.now() - /** @type {PlanLimits} */ (planLimits(kind, tab)).at > LIMITS_STALE_MS;
/** @param {number} ms */
const clock = ms => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * The agent a terminal's session is (AGENT_KIND): Claude Code unless its hooks said otherwise.
 * @param {Tab} tab
 */
export const sessionKind = tab => runningAgent(tab) ?? tab.agent?.kind ?? AGENT_KIND.claude;

/**
 * A limit window of the plan a terminal's agent runs on, still running (Claude Code drops one once it has reset), or null.
 * @param {'fiveHour' | 'sevenDay'} name
 * @param {string} kind the agent (AGENT_KIND)
 * @param {Tab | null} tab null for the account signed in on this PC
 */
export function windowOf(name, kind, tab) {
  const w = state.settings.agents.claudeLimits ? planLimits(kind, tab)?.[name] : null;
  return w && (!w.resetsAt || w.resetsAt * SECOND_MS > Date.now()) ? w : null;
}

/**
 * As /usage puts it, "Resets 8:19 AM" (or "Resets Oct 12, 1:59 AM"), with how long that is within a day.
 * @param {number | null} resetsAt
 */
function resetText(resetsAt) {
  if (!resetsAt) return '';
  const d = new Date(resetsAt * SECOND_MS);
  const ms = d.getTime() - Date.now();
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (ms >= DAY_MS) return `Resets ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
  const min = Math.max(1, Math.round(ms / MINUTE_MS));
  return `Resets ${time} · in ${min >= MINUTES_PER_HOUR ? `${Math.floor(min / MINUTES_PER_HOUR)} h ${min % MINUTES_PER_HOUR} min` : `${min} min`}`;
}

/** "max" → "Claude Max". */

/** @param {Plan | null} p */
const planName = p => (p?.subscription ? `Claude ${p.subscription[0].toUpperCase()}${p.subscription.slice(1)}` : null);

/** "claude-opus-5-5" → "Opus 5.5", "claude-sonnet-4-5-20250929" → "Sonnet 4.5", "claude-3-5-haiku-20241022" → "Haiku 3.5";
 * a Codex model by the name Codex gives it ("gpt-6.1-sol" → "GPT-6.1-Sol").
 * @param {string | null | undefined} model
 */
export function modelName(model) {
  if (!model) return 'Claude';
  return model.startsWith(AGENT_KIND.claude) ? claudeModelName(model) : codexModelName(model);
}

/**
 * Whether the status bar shows this agent's session (Settings › Terminal › Status bar).
 * @param {string} kind
 */
export function sessionShown(kind) {
  const { usage } = agentKind(kind);
  return !!state.settings.agents.integration && !!usage && !!state.settings.agents[usage.setting];
}

/**
 * The usage for the session the terminal runs now, or null (none yet, another session, or turned off).
 * @param {Tab} tab
 * @returns {ClaudeUsage | null}
 */
export function usageOf(tab) {
  const u = tab.claude?.usage;
  if (!u || !tab.agent || !sessionShown(sessionKind(tab))) return null;
  return !tab.agent.session || tab.agent.session === u.session ? u : null;
}

/**
 * How full the context is: Claude Code's own figures when its status line has reported them for this session (they
 * match its /context), else the transcript's last reply (input and cache, as Claude Code counts it). Without a
 * transcript (a server, WSL) the status line's figures or nothing.
 * @param {Tab} tab
 * @param {ClaudeUsage | null} u
 * @returns {{ percent: number, tokens: number, size: number, official: boolean } | null}
 */
function contextOf(tab, u) {
  const c = tab.claude?.context;
  const session = u?.session ?? tab.agent?.session;
  if (c && (!c.session || !session || c.session === session)) {
    return { percent: Math.min(PERCENT, Math.round(c.used)), tokens: c.tokens ?? Math.round((c.used / PERCENT) * c.size), size: c.size, official: true };
  }
  if (!u) return null;
  // Codex names its model before its first token count, which brings the window's size. For Claude, the window its
  // status line gave for this model wins over the transcript's guess.
  const known = u.model ? knownWindows.get(u.model) : undefined;
  const size = known ? Math.max(known, u.context) : u.contextWindow;
  const percent = size ? Math.min(PERCENT, Math.round((u.context / size) * PERCENT)) : 0;
  return { percent, tokens: u.context, size, official: false };
}

/**
 * A terminal's model and how full its context is, as its status bar says them; null for what isn't known yet.
 * @param {Tab} tab
 */
export function contextFigures(tab) {
  const u = usageOf(tab);
  return { model: u?.model ?? tab.claude?.model ?? null, context: contextOf(tab, u) };
}

/** @param {number} p */
const level = p => (p >= FULL_PERCENT ? 'full' : p >= HIGH_PERCENT ? 'high' : '');

/**
 * A meter (when they're on), or nothing: the status bar then shows the number alone.
 * @param {number} percent
 * @param {boolean} meters
 */
const meterHtml = (percent, meters) => (meters ? `<span class="cu-meter ${level(percent)}"><i style="width:${Math.min(PERCENT, percent)}%"></i></span>` : '');

/**
 * The status bar's agent items, after its model: how full the context is, the plan's 5-hour limit and the cost; with
 * meters off, numbers only ("ctx 38%"), coloured as the meter would be. A click on any shows the details.
 * @param {Tab} tab
 * @param {boolean} meters
 * @param {boolean} plan whether the plan's limits are on this bar (else the window's bar has them: windowbar.js)
 */
export function statusUsageHtml(tab, meters, plan) {
  const u = usageOf(tab);
  const kind = sessionKind(tab);
  const cost = agentKind(kind).usage?.statusLine ? costOf(tab) : null;
  // The context once the session has figures (on a server only the status line's); the plan's limits always (this
  // terminal's account's: plan.js).
  const shown = state.settings.terminal.statusContext !== false && (u ? !!(u.contextWindow || tab.claude?.context) : !!tab.claude?.context);
  const context = shown ? contextOf(tab, u)?.percent ?? null : null;
  return (context === null ? '' : `<button class="sb-item sb-usage ${meters ? '' : level(context)}" data-sb="usage" title="${escapeHtml(usageTitle(tab, u))}">${meters ? '' : 'ctx '}${meterHtml(context, meters)}<span>${context}%</span></button>`)
    + (plan ? planItemsHtml(kind, meters, tab) : '')
    + (cost && costText(cost) ? `<span class="sb-item sb-cost" title="${escapeHtml(costTitle(cost, tab))}">${escapeHtml(costText(cost))}</span>` : '');
}

/** The status bar's short names for the plan's windows, and the words on hover. */
const WINDOW_LABEL = Object.freeze({ [PLAN_WINDOW.fiveHour]: ['5h', '5-hour limit'], [PLAN_WINDOW.sevenDay]: ['wk', 'Weekly limit'] });

/**
 * The plan's limits in a status bar, those Settings has on: the 5-hour one, then the weekly one.
 * @param {string} kind the agent (AGENT_KIND)
 * @param {boolean} meters
 * @param {Tab | null} tab the terminal whose account's they are; null for the account signed in on this PC
 */
export function planItemsHtml(kind, meters, tab) {
  return (state.settings.terminal.statusFiveHour !== false ? planItemHtml(PLAN_WINDOW.fiveHour, kind, meters, tab) : '')
    + (state.settings.terminal.statusWeek !== false ? planItemHtml(PLAN_WINDOW.sevenDay, kind, meters, tab) : '');
}

/**
 * One of the plan's windows in the status bar: how much of it is used, and when it resets on hover.
 * @param {'fiveHour' | 'sevenDay'} name
 * @param {string} kind the agent (AGENT_KIND)
 * @param {boolean} meters
 * @param {Tab | null} tab
 */
function planItemHtml(name, kind, meters, tab) {
  const w = windowOf(name, kind, tab);
  if (!w) return '';
  const [short, long] = WINDOW_LABEL[name];
  const title = `${agentKind(kind).short} plan, ${long.toLowerCase()}: ${Math.round(w.used)}% used${w.resetsAt ? `. ${resetText(w.resetsAt)}` : ''}. Click for details.`;
  return `<button class="sb-item sb-plan ${meters ? '' : level(w.used)}" data-sb="usage" title="${escapeHtml(title)}">${short} ${meterHtml(w.used, meters)}<span>${Math.round(w.used)}%</span></button>`;
}

/**
 * @param {Tab} tab
 * @param {ClaudeUsage | null} u null on a server or in WSL, where only the status line's figures come
 */
export function usageTitle(tab, u) {
  const kind = sessionKind(tab);
  const ctx = contextOf(tab, u);
  const five = windowOf(PLAN_WINDOW.fiveHour, kind, tab);
  return modelName(u?.model ?? tab.claude?.model)
    + (ctx ? ` · context ${formatTokens(ctx.tokens)} of ${formatTokens(ctx.size)}` : '')
    + (u ? ` · ${formatTokens(u.output)} tokens written` : '')
    + (five ? ` · ${Math.round(five.used)}% of the plan's 5-hour limit used, as of ${clock(/** @type {PlanLimits} */ (planLimits(kind, tab)).at)}` : '') + '. Click for details.';
}

/**
 * Cost in the details: this session (Claude's figure or an estimate), its workspace, today and this week.
 * @param {Tab} tab
 */
function costRowsHtml(tab) {
  const cost = costOf(tab);
  if (!cost || costMode() === costDisplay.off) return '';
  const { today, week } = ledgerTotals();
  const label = isSubscription(tab) ? 'API value' : COST_LABEL;
  return `<div class="cu-rows cu-cost-rows" title="${escapeHtml(costTitle(cost, tab))}">
      ${row(`${label}, this session${cost.estimated ? ' (est.)' : ''}`, dollars(cost.usd))}
      ${row('This workspace now', dollars(workspaceCost(/** @type {Workspace} */ (wsById(tab.wsId)))))}
      ${row('Today, all terminals', dollars(today))}
      ${row('Last 7 days', dollars(week))}
      ${isSubscription(tab) ? '<div class="cu-reset cu-note">On a Pro or Max plan this is what the work would cost on the API, not a bill.</div>' : ''}
    </div>`;
}

/**
 * The plan's limits in the details: a meter and reset time per window, under the plan's name.
 * @param {string} kind the agent (AGENT_KIND)
 * @param {Tab} tab
 */
function limitsHtml(kind, tab) {
  // Only the windows still running are kept.
  const windows = /** @type {[import('./plan.js').PlanWindow, string][]} */ (
    /** @type {['fiveHour' | 'sevenDay', string][]} */ ([[PLAN_WINDOW.fiveHour, 'Current session'], [PLAN_WINDOW.sevenDay, 'Current week (all models)']])
      .map(([name, label]) => [windowOf(name, kind, tab), label]).filter(([w]) => w));
  const { limits, short: agent } = agentKind(kind);
  if (!limits || !state.settings.agents.claudeLimits) return '';
  const name = limits.byAccount ? planName(currentPlan(tab)) : null;
  // An account's figures come with the replies of any terminal on it; the refresh also asks this PC's (plan.js).
  const refreshed = state.settings.agents.refreshLimits && (!limits.byAccount || refreshedByThisPc(tab));
  return `<div class="cu-plan">
      <div class="cu-plan-head">Plan usage${name ? `<b>${escapeHtml(name)}</b>` : ''}</div>
      ${windows.length ? `<div class="cu-reset${limitsStale(kind, tab) ? ' stale' : ''}">As of ${clock(/** @type {PlanLimits} */ (planLimits(kind, tab)).at)} · ${refreshed ? 'kept up to date while Termilly is in front' : `updated with ${agent}’s replies`}</div>` : ''}
      ${windows.map(([w, label]) => `
        <div class="cu-limit-row"><span>${label}</span><b>${Math.round(w.used)}% used</b></div>
        <div class="cu-meter big ${level(w.used)}"><i style="width:${Math.min(PERCENT, w.used)}%"></i></div>
        <div class="cu-reset">${escapeHtml(resetText(w.resetsAt))}</div>`).join('')}
      ${windows.length
        ? `<div class="cu-reset cu-note">The very latest figures: <code>${limits.command}</code> in ${agent}.</div>`
        : `<div class="cu-reset cu-note">${refreshed ? `Asking ${agent} for the 5-hour and weekly limits.` : `The 5-hour and weekly limits come with ${agent}’s next reply${limits.plans ? ` (${limits.plans})` : ''}.`}</div>`}
    </div>`;
}

const pop = document.createElement('section');
pop.className = 'popover cu-pop';
pop.hidden = true;

/** @type {Tab | null} */
let popTab = null;

/**
 * The session's details, over its status bar.
 * @param {Tab} tab
 * @param {import('./popups.js').Anchor} anchor
 */
export function openUsage(tab, anchor) {
  if (!fillUsage(tab)) return;
  popTab = tab;
  openPopover(pop, anchor, { side: SIDE.above, dynamic: true, onClose: () => { popTab = null; } });
}

/**
 * One label and value in the details.
 * @param {string} label
 * @param {string} value
 */
const row = (label, value) => `<div class="cu-row"><span>${label}</span><b>${value}</b></div>`;

/**
 * Without the session's transcript: before its first reply, or on a server or in WSL, where its status line's figures
 * (model, context, cost) are all there is. Then those, and the plan's limits.
 * @param {Tab} tab
 */
function fillWithoutTranscript(tab) {
  const kind = sessionKind(tab);
  const ctx = contextOf(tab, null);
  const cost = agentKind(kind).usage?.statusLine ? costRowsHtml(tab) : '';
  const limits = limitsHtml(kind, tab);
  if (!ctx && !cost && !limits) return false;
  const model = tab.claude?.model;
  pop.innerHTML = `<div class="cu-head">${escapeHtml(model ? modelName(model) : agentKind(kind).name)}${model ? `<span>${escapeHtml(model)}</span>` : ''}</div>
    ${ctx ? `<div class="cu-ctx">
      <div class="cu-meter big ${level(ctx.percent)}"><i style="width:${ctx.percent}%"></i></div>
      <div class="cu-ctx-text" title="As Claude Code reports it (its status line, after the last reply)">Context <b>${formatTokens(ctx.tokens)}</b> of ${formatTokens(ctx.size)} · ${ctx.percent}%</div>
    </div>` : ''}
    ${cost}${limits}`;
  return true;
}

/** @param {Tab} tab */
function fillUsage(tab) {
  const u = usageOf(tab);
  if (!u) return fillWithoutTranscript(tab);
  const ctx = /** @type {NonNullable<ReturnType<typeof contextOf>>} */ (contextOf(tab, u));
  const p = ctx.percent;
  const kind = sessionKind(tab);
  const usage = /** @type {import('./agentkinds.js').AgentUsageKind} */ (agentKind(kind).usage); // shown only for an agent that has it (usageOf)
  pop.innerHTML = `
    <div class="cu-head">${escapeHtml(modelName(u.model))}<span>${escapeHtml(u.model ?? '')}</span></div>
    <div class="cu-ctx">
      <div class="cu-meter big ${level(p)}"><i style="width:${p}%"></i></div>
      <div class="cu-ctx-text" title="${!usage.statusLine ? `From ${agentKind(kind).short}’s last token count` : ctx.official ? 'As Claude Code reports it (its status line, after the last reply)' : 'From the transcript’s last reply; Claude Code’s own figure follows its next status line'}">Context <b>${formatTokens(ctx.tokens)}</b> of ${formatTokens(ctx.size)} · ${p}%${u.compactions ? ` · compacted ${u.compactions}×` : ''}</div>
    </div>
    <div class="cu-rows">
      ${row('Written (output)', formatTokens(u.output))}
      ${row('Read fresh (input)', formatTokens(u.input))}
      ${usage.cacheWritten ? row('Cache written', formatTokens(u.cacheWrite)) : ''}
      ${row('Cache read', formatTokens(u.cacheRead))}
      ${row(usage.turns, u.replies.toLocaleString())}
    </div>
    ${usage.statusLine ? costRowsHtml(tab) : ''}
    ${limitsHtml(kind, tab)}
    <div class="cu-rows">
      ${u.started ? row('Started', escapeHtml(formatWhen(Date.parse(u.started)))) : ''}
      ${u.last ? row('Last reply', escapeHtml(formatWhen(Date.parse(u.last)))) : ''}
      ${u.branch ? row('Branch', escapeHtml(u.branch)) : ''}
      ${u.version ? row(agentKind(kind).name, escapeHtml(u.version)) : ''}
      ${row('Session', `<span class="cu-id" title="${escapeHtml(u.session)}">${escapeHtml(u.session.slice(0, 8))}</span>`)}
    </div>`;
  return true;
}
