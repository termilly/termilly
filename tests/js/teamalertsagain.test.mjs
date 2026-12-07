// Tests for what a team tells you again when you don't answer (src/Termilly.Desktop/wwwroot/js/teamalerts.js, notify.js):
// it goes to the desktop and the phones also while Termilly is in front.
// Run with: node --test tests/js/teamalertsagain.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
await import(`${js}/teamalerts.js`);
const { state } = await import(`${js}/store.js`);
const { AGENT_STATE, TEAM_INBOX } = await import(`${js}/constants.js`);
const { HOST } = await import(`${js}/protocol.js`);

/** What the host was told after a message of its own: the desktop's and the phones' alerts. @param {any} message */
function alertsAfter(message) {
  const before = sentToHost.length;
  hear(JSON.stringify(message));
  return sentToHost.slice(before).filter(m => m.type === 'notify' || m.type === 'phone:alert');
}

const needsYou = (/** @type {boolean} */ again) => ({ type: HOST.teamNeedsYou, run: 'r1', runName: 'Export', again, item: { id: 'i1', kind: TEAM_INBOX.question, text: 'Which format?' } });

test('a question told again goes to the desktop and the phone while Termilly is in front; the first time it is a notice', () => {
  assert.deepEqual(alertsAfter(needsYou(false)).map(m => [m.type, m.inFront]), [['phone:alert', true]]);
  const again = alertsAfter(needsYou(true));
  assert.deepEqual(again.map(m => m.type), ['phone:alert', 'notify']);
  assert.deepEqual([again[0].inFront, again[0].again], [false, true]);
});

test('a permission prompt nobody answered is told again, an answered one is not', () => {
  const tab = /** @type {any} */ ({ id: 'p1', title: 'Builder 1', team: { run: 'r1', member: 'b1' }, agent: { state: AGENT_STATE.needsInput, tool: 'Bash', at: 1 } });
  state.tabs.set(tab.id, tab);
  state.settings.notifications = /** @type {any} */ ({ ...state.settings.notifications, needsInput: true });
  const still = { type: HOST.teamStillAsks, pane: 'p1' };
  const told = alertsAfter(still);
  assert.deepEqual(told.map(m => m.type), ['phone:alert', 'notify']);
  assert.ok(told.every(m => m.id === 'p1' && m.title.startsWith('Still needs you: ')));
  state.settings.notifications.needsInput = false;
  assert.deepEqual(alertsAfter(still), [], 'turned off in Settings');
  state.settings.notifications.needsInput = true;
  tab.agent.state = AGENT_STATE.working;
  assert.deepEqual(alertsAfter(still), []);
  assert.deepEqual(alertsAfter({ ...still, pane: 'gone' }), []);
});
