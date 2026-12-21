// Tests for telling the user about plan limits (js/limitalerts.js) and the Usage window's days of cost (js/usagecost.js).
// Run with: node --test tests/js/limitalerts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost as sent } from './domstub.mjs';

const JS = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${JS}store.js`);
const { receiveFromHost } = await import(`${JS}host.js`);
const { allNotes } = await import(`${JS}inbox.js`);
const { initLimitAlerts } = await import(`${JS}limitalerts.js`);
const { daysTogether } = await import(`${JS}usagecost.js`);

const inHours = h => Math.round(Date.now() / 1000 + h * 3600);
const RESETS = inHours(1);
/** This PC's Claude reaches this much of its 5-hour limit. */
const reach = (used, resetsAt = RESETS) => receiveFromHost({ type: 'claude:limits', id: null, session: null, fiveHour: { used, resetsAt }, sevenDay: null });
const titles = () => sent.filter(m => m.type === 'notify').map(m => m.title);

state.settings.agents = { ...state.settings.agents, claudeLimits: true };
Object.assign(state.settings.notifications, { limitHigh: true, limitNearlyFull: true, limitReset: false });

test('80% and 95% are told once each: desktop, phone and notification center', () => {
  initLimitAlerts();
  reach(60);
  assert.deepEqual(titles(), []);
  reach(81);
  reach(82);
  assert.deepEqual(titles(), ['Claude Code at 81% of its 5-hour limit']);
  assert.equal(sent.filter(m => m.type === 'phone:alert').length, 1);
  assert.equal(allNotes().scheduleNotes[0].usage, true);
  reach(96);
  assert.equal(titles().length, 2);
});

test('an account whose organization comes later isn’t told about again', () => {
  receiveFromHost({ type: 'claude:plan', subscription: 'max', authMethod: 'claude.ai', org: 'A', billing: 'plan' });
  reach(97);
  assert.equal(titles().length, 2);
  assert.deepEqual(Object.keys(state.usage.told), ['claude|org:A|fiveHour']);
});

test('switched off, nothing is said', () => {
  state.settings.notifications.limitHigh = false;
  state.settings.notifications.limitNearlyFull = false;
  reach(99, inHours(9));
  assert.equal(titles().length, 2);
});

test('days of several computers are added up, the last ones kept in order', () => {
  const cost = days => ({ today: 0, week: 0, plan: false, workspaces: {}, days: days.map(([day, usd]) => ({ day, usd })) });
  assert.deepEqual(daysTogether([cost([['2026-12-20', 1], ['2026-12-21', 2]]), cost([['2026-12-19', 5], ['2026-12-21', 3]])], 2),
    [{ day: '2026-12-20', usd: 1 }, { day: '2026-12-21', usd: 5 }]);
});
