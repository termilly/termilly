// Tests for the Usage window's rules (js/usagerules.js) and for reading another computer's report (js/usagereport.js).
// Run with: node --test tests/js/usagerules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { paceOf, mergeAccounts, limitStep, resetOf, level, liveWindow, LIMIT_NEWS } = await import('../../src/Termilly.Desktop/wwwroot/js/usagerules.js');
const { readReport } = await import('../../src/Termilly.Desktop/wwwroot/js/usagereport.js');

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;
/** A window used this much that resets in so many hours. */
const window = (used, hours) => ({ used, resetsAt: (NOW + hours * HOUR) / 1000 });
const BOTH = { high: true, nearlyFull: true };

test('a limit used faster than its time runs out before it resets', () => {
  // Half of the five hours gone, 80% used: the rest lasts 37.5 minutes.
  const pace = paceOf(window(80, 2.5), 'fiveHour', NOW);
  assert.equal(pace.gone, 0.5);
  assert.equal(pace.runsOutAt, NOW + 0.625 * HOUR);
});

test('on pace, just started or unused, it lasts', () => {
  assert.equal(paceOf(window(40, 2.5), 'fiveHour', NOW).runsOutAt, null);
  assert.equal(paceOf(window(0, 2.5), 'fiveHour', NOW).runsOutAt, null);
  assert.deepEqual([paceOf(window(9, 4.9), 'fiveHour', NOW).runsOutAt, paceOf(window(9, 4.9), 'fiveHour', NOW).early], [null, true]);
  assert.equal(paceOf({ used: 50, resetsAt: null }, 'fiveHour', NOW), null);
});

test('used up, it runs out now and not in the past', () => {
  assert.equal(paceOf(window(100, 1), 'fiveHour', NOW).runsOutAt, NOW);
});

test('a window that has reset is no figure', () => {
  assert.equal(liveWindow(window(90, -1), NOW), null);
  assert.equal(level(79.9) + level(80) + level(95), 'highfull');
});

const account = (o = {}) => ({ agent: 'claude', key: 'org:A', plan: 'max', places: [''], limits: { fiveHour: window(10, 1), sevenDay: window(5, 90), at: 1 }, ...o });

test('one account on three machines is one, with the newest limits', () => {
  const merged = mergeAccounts([
    { name: 'This PC', accounts: [account({ places: ['', 'web-01'] })] },
    { name: 'OptiPlex', accounts: [account({ plan: null, limits: { fiveHour: window(72, 1), sevenDay: null, at: 9 } }), account({ key: 'org:B', plan: 'pro' })] },
  ]);
  assert.deepEqual(merged.map(m => [m.key, m.places, m.limits.fiveHour.used]), [['org:A', ['This PC', 'web-01', 'OptiPlex'], 72], ['org:B', ['OptiPlex'], 10]]);
});

test('accounts whose organization isn’t known are never taken for one', () => {
  const unknown = account({ key: 'machine:' });
  assert.equal(mergeAccounts([{ name: 'A', accounts: [unknown] }, { name: 'B', accounts: [unknown] }]).length, 2);
});

test('Codex on two computers is one account when its weeks reset together', () => {
  const codex = hours => account({ agent: 'codex', key: 'codex', plan: null, limits: { fiveHour: null, sevenDay: window(12, hours), at: 1 } });
  assert.equal(mergeAccounts([{ name: 'A', accounts: [codex(90)] }, { name: 'B', accounts: [codex(90)] }]).length, 1);
  assert.equal(mergeAccounts([{ name: 'A', accounts: [codex(90)] }, { name: 'B', accounts: [codex(50)] }]).length, 2);
});

test('a limit is told about once at 80% and once at 95%', () => {
  const steps = [];
  let told;
  for (const used of [50, 81, 85, 96, 99]) {
    const step = limitStep(told, window(used, 1), BOTH);
    told = step.told;
    steps.push(step.news);
  }
  assert.deepEqual(steps, [null, LIMIT_NEWS.high, null, LIMIT_NEWS.nearlyFull, null]);
  assert.equal(limitStep(told, window(82, 6), BOTH).news, LIMIT_NEWS.high, 'the next window is told about again');
});

test('a step that’s off says nothing, and past 95% with only 80% on it says that', () => {
  assert.equal(limitStep(undefined, window(85, 1), { high: false, nearlyFull: true }).news, null);
  assert.equal(limitStep(undefined, window(97, 1), { high: true, nearlyFull: false }).news, LIMIT_NEWS.high);
  assert.equal(limitStep(undefined, window(97, 1), { high: false, nearlyFull: false }).news, null);
});

test('an idle terminal that still says the last window changes nothing', () => {
  const { told } = limitStep(undefined, window(81, 5), BOTH);
  assert.deepEqual(limitStep(told, window(99, 0.1), BOTH), { told, news: null });
});

test('a reset is news for a while only', () => {
  const told = { resetsAt: NOW / 1000, used: 40, told: 0 };
  assert.deepEqual(resetOf(told, NOW - 1000).over, false);
  assert.deepEqual(resetOf(told, NOW + 1000), { over: true, news: true });
  assert.deepEqual(resetOf(told, NOW + HOUR), { over: true, news: false });
});

test('a reset time moved a little later is followed, so the reset is told once', () => {
  const { told } = limitStep(undefined, window(85, 1), BOTH);
  const moved = limitStep(told, { used: 86, resetsAt: told.resetsAt + 120 }, BOTH);
  assert.deepEqual(moved, { told: { resetsAt: told.resetsAt + 120, used: 86, told: 80 }, news: null });
});

test('an agent a computer made up brings no markup along', () => {
  const report = readReport(JSON.stringify({ accounts: [{ agent: '<img src=x>', limits: {} }, { agent: 'constructor' }], agents: [{ agent: '<b>', title: 'x' }] }));
  assert.deepEqual([report.accounts, report.agents[0].agent], [[], 'unknown']);
});

test('another computer’s report is read field by field', () => {
  assert.equal(readReport('nonsense'), null);
  assert.equal(readReport(null), null);
  const report = readReport(JSON.stringify({ accounts: 'x', cost: { today: '<b>', workspaces: { api: 2 } }, agents: [null, { id: 'a', title: 5, percent: 'x' }], computer: { cpu: -4, memoryUsed: 10 } }));
  assert.deepEqual(report.accounts, []);
  assert.deepEqual([report.cost.today, report.cost.workspaces.api], [0, 2]);
  assert.deepEqual([report.agents.length, report.agents[0].title, report.agents[0].percent], [1, '', null]);
  assert.deepEqual(report.computer, { cpu: 0, memoryUsed: 10, memoryTotal: 0 });
});
