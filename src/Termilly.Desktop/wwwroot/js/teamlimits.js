// @ts-check
// A run whose members wait for a usage limit (C#: Teams/TeamEngine.Limits.cs), in words: its bar, its row in the sidebar,
// its members and their tasks say until when.

import { escapeHtml, ICONS } from './ui.js';
import { MEMBER_STATE, RUN_STATE, LIMIT_WINDOW } from './constants.js';
import { agentKind } from './agentkinds.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */
/** @typedef {import('./teamstate.js').RunMember} RunMember */
/** @typedef {import('./teamstate.js').RunLimit} RunLimit */

/** @type {Readonly<Record<string, string>>} */
const WINDOW_WORD = Object.freeze({ [LIMIT_WINDOW.fiveHour]: '5-hour ', [LIMIT_WINDOW.weekly]: 'weekly ' });
/** The states in which nothing goes on, so nothing is waited for either. @type {readonly string[]} */
const STILL = Object.freeze([RUN_STATE.closed, RUN_STATE.finished, RUN_STATE.done]);

/** "14:20", or "Thu 09:00" on another day, as the host writes it in Activity. @param {string} at @param {Date} [now] */
export function untilText(at, now = new Date()) {
  const then = new Date(at);
  const time = then.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return then.toDateString() === now.toDateString() ? time : `${then.toLocaleDateString('en-GB', { weekday: 'short' })} ${time}`;
}

/** The limit a member waits for; null when it doesn't. @param {TeamRun} run @param {RunMember} m */
const limitOf = (run, m) => (m.state === MEMBER_STATE.limited ? run.limits?.find(l => l.agent === m.agent) ?? null : null);

/** "Waits until 14:20"; empty when the member waits for no limit. @param {TeamRun} run @param {RunMember} m */
export function waitsText(run, m) {
  const limit = limitOf(run, m);
  return limit ? `Waits until ${untilText(limit.until)}` : '';
}

/** The limits a run's members wait for now, the first one back first. @param {TeamRun} run @returns {RunLimit[]} */
function waitedFor(run) {
  if (STILL.includes(run.state)) return [];
  return (run.limits ?? []).filter(l => run.members.some(m => limitOf(run, m) === l)).sort((a, b) => Date.parse(a.until) - Date.parse(b.until));
}

/** "Waiting for Claude until 14:20" in a run's bar; empty when it waits for no limit. @param {TeamRun} run */
export function waitingText(run) {
  const [limit] = waitedFor(run);
  return limit ? `Waiting for ${agentKind(limit.agent).short} until ${untilText(limit.until)}` : '';
}

/** A clock and the time, in place of a run's progress in the sidebar; empty when it waits for no limit. @param {TeamRun} run */
export function limitClockHtml(run) {
  const [limit] = waitedFor(run);
  if (!limit) return '';
  const until = untilText(limit.until);
  const title = `${agentKind(limit.agent).short}'s ${WINDOW_WORD[limit.window] ?? ''}limit is used up. Goes on by itself: ${until}`;
  return `<span class="tm-limit" title="${escapeHtml(title)}"><span class="ic">${ICONS.clock}</span>${until}</span>`;
}
