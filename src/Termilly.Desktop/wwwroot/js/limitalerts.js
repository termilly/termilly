// @ts-check
// Tells the user when a plan's limit reaches 80% or 95%, and when it resets (Settings › Notifications): on the
// desktop, in the notification center and on the phones, once per limit and window, a restart included. A click opens
// the Usage window (EVENTS.openUsage). What was told last is kept for the window's Warnings.

import { HOST, PAGE } from './protocol.js';
import { onHost, send } from './host.js';
import { state, on, emit, persist, getSetting, profileOf, EVENTS } from './store.js';
import { knownAccounts } from './plan.js';
import { isOrgKey } from './planchoice.js';
import { addScheduleNote } from './inbox.js';
import { windowInFront } from './windowshown.js';
import { agentName } from './usagereport.js';
import { clock, resetsText } from './usageparts.js';
import { FULL, LIMIT_NEWS, limitStep, liveWindow, paceOf, resetOf, WINDOWS, WINDOW_NAMES } from './usagerules.js';
import { MINUTE_MS } from './util.js';

/** @typedef {import('./usagerules.js').WindowName} WindowName */
/** @typedef {import('./plan.js').KnownAccount} KnownAccount */

export const LIMIT_SETTING = Object.freeze({ high: 'notifications.limitHigh', nearlyFull: 'notifications.limitNearlyFull', reset: 'notifications.limitReset' });
/** A phone alert's state for these (C#: Phone.UsageAlert): no agent is involved. */
const PHONE_STATE = 'usage';
const NOTE_ID = 'usage:';
/** This PC's account before its organization is known (planchoice.js); it moves to its own key then. */
const UNKNOWN_HERE = 'here';
const RECENT = 3;
let notes = 0;

/** @param {KnownAccount} a */
const accountId = a => (a.here && !isOrgKey(a.key) ? UNKNOWN_HERE : a.key);
/** @param {string} agent @param {string} account @param {WindowName} name */
const toldKey = (agent, account, name) => [agent, account, name].join('|');

/** @param {string} title @param {string} detail @param {boolean} warn */
function tell(title, detail, warn) {
  const at = Date.now();
  const id = `${NOTE_ID}${at.toString(36)}${notes++}`;
  state.usage.news = [{ title, detail, warn, at }, ...state.usage.news].slice(0, RECENT);
  send(PAGE.notify, { id, title, body: detail });
  addScheduleNote({ id, title, detail, failed: false, at, usage: true });
  send(PAGE.phoneAlert, { id, state: PHONE_STATE, title, body: detail, inFront: windowInFront() });
}

/** "Codex’s weekly limit reset", for windows that ended since. @param {number} now */
function checkResets(now) {
  for (const [key, told] of Object.entries(state.usage.told)) {
    const { over, news } = resetOf(told, now);
    if (!over) continue;
    delete state.usage.told[key];
    const [agent, , name] = key.split('|');
    if (news && getSetting(LIMIT_SETTING.reset)) tell(`${agentName(agent)}’s ${WINDOWS[/** @type {WindowName} */ (name)].name} limit reset`, 'Back to 0%.', false);
  }
}

/** @param {KnownAccount} a @param {WindowName} name @param {number} now */
function checkWindow(a, name, now) {
  const w = liveWindow(a.limits?.[name], now);
  if (!w) return;
  const key = toldKey(a.agent, accountId(a), name);
  const early = toldKey(a.agent, UNKNOWN_HERE, name);
  if (a.here && key !== early && state.usage.told[early]) {
    state.usage.told[key] ??= state.usage.told[early];
    delete state.usage.told[early];
  }
  const { told, news } = limitStep(state.usage.told[key], w, { high: !!getSetting(LIMIT_SETTING.high), nearlyFull: !!getSetting(LIMIT_SETTING.nearlyFull) });
  state.usage.told[key] = told;
  if (news !== LIMIT_NEWS.high && news !== LIMIT_NEWS.nearlyFull) return;
  const place = a.here ? '' : ` on ${profileOf(a.tabs[0])?.name}`;
  const runsOut = paceOf(w, name, now)?.runsOutAt;
  const pace = runsOut && w.used < FULL ? `At this pace it runs out around ${clock(runsOut)}.` : '';
  const resets = resetsText(w.resetsAt, now);
  tell(`${agentName(a.agent)}${place} at ${Math.floor(w.used)}% of its ${WINDOWS[name].name} limit`, [resets && `${resets}.`, pace].filter(Boolean).join(' '), true);
}

/** Whether the saved state is in (initLimitAlerts): what was told before isn't known until then. */
let ready = false;

function check() {
  if (!ready || !state.settings.agents.claudeLimits) return;
  const before = JSON.stringify(state.usage);
  const now = Date.now();
  checkResets(now);
  for (const a of knownAccounts()) for (const name of WINDOW_NAMES) checkWindow(a, name, now);
  if (JSON.stringify(state.usage) !== before) persist();
}

/** At start, once the saved state is in (main.js). */
export function initLimitAlerts() {
  ready = true;
  on(EVENTS.planChanged, check);
  setInterval(check, MINUTE_MS);
  check();
}

/** A notification's click. */
onHost(HOST.focusTerminal, m => {
  if (m.id.startsWith(NOTE_ID)) emit(EVENTS.openUsage);
});
