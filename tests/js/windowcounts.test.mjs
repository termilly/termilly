// Tests for the window status bar's counts (src/Termilly.Desktop/wwwroot/js/windowcounts.js): "working" is every
// terminal with a spinner, here and on paired computers; "need you" is what the notification center's bell counts.
// Run with: node --test tests/js/windowcounts.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
const { windowCounts } = await import(`${js}/windowcounts.js`);
const { state, agentChanged } = await import(`${js}/store.js`);
const { needsCount } = await import(`${js}/inbox.js`);
const { callApi } = await import(`${js}/api.js`);
const { AGENT_STATE } = await import(`${js}/constants.js`);
const { HOST } = await import(`${js}/protocol.js`);

/** @param {string} id @param {object} more */
function terminal(id, more = {}) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], ...more });
  state.tabs.set(id, tab);
  return tab;
}
/** @param {string} id @param {string} agentState */
function agentSays(id, agentState) {
  const tab = terminal(id);
  tab.agent = { state: agentState, at: Date.now(), kind: 'claude' };
  agentChanged(tab);
}
/** A paired computer reporting its terminals' activities. @param {(string | null)[]} activities */
const laptop = activities => hear(JSON.stringify({ type: HOST.pcList, items: [{ id: 'pc1', name: 'laptop', address: '10.0.0.2', online: true, error: null,
  state: JSON.stringify({ workspaces: [{ id: 'l1', name: 'app', color: '#fff' }], terminals: activities.map((activity, i) => ({ id: `p${i}`, ws: 'l1', title: 'x', activity })) }) }] }));

beforeEach(() => {
  state.tabs = new Map();
  laptop([]);
});

test('every terminal with a spinner counts as working: agents, shells running something, a percentage', () => {
  agentSays('a', AGENT_STATE.working);
  terminal('shell', { busy: 'npm' });
  terminal('build', { progress: { state: 1, percent: 40 } });
  agentSays('waits', AGENT_STATE.needsInput);
  terminal('idle');
  terminal('standin', { virtual: { pane: 'p0' }, busy: 'npm' });
  assert.equal(windowCounts().working, 3);
});

test("a paired computer's terminals with a spinner count too", () => {
  laptop(['spin', 'percent', 'needs', null]);
  assert.equal(windowCounts().working, 2);
});

test("need you is the bell's count, an agent's question with choices included", async () => {
  agentSays('asks', AGENT_STATE.needsInput);
  void callApi('notify', { id: 'q1', from: 'asks', ui: 'options', title: 'Which one?', choices: [{ label: 'A' }, { label: 'B' }] });
  await Promise.resolve();
  assert.equal(needsCount() >= 2, true);
  assert.equal(windowCounts().needs, needsCount());
});
