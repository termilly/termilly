// Tests for lines the host types into a team member (src/Termilly.Desktop/wwwroot/js/teamterminals.js): none goes into an
// open permission prompt, which the paste or its Enter would answer; it goes once you've answered.
// Run with: node --test tests/js/teamtypeprompt.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
await import(`${js}/teamterminals.js`);
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { AGENT_STATE } = await import(`${js}/constants.js`);
const { HOST, PAGE } = await import(`${js}/protocol.js`);

const ENTER = '\r';
/** Long enough for the wait before Enter. */
const WAIT_MS = 10_000;
const typed = () => sentToHost.filter(m => m.type === PAGE.input).map(m => m.data);
/** Lets what's waiting go on. */
async function settle() {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
    mock.timers.tick(WAIT_MS);
  }
  await Promise.resolve();
}
/** A member's terminal. @param {string} id @param {string} now its agent's state */
function member(id, now) {
  const tab = /** @type {any} */ ({ id, team: { run: 'r1', member: id }, agent: { state: now, kind: 'claude', source: 'hooks' } });
  state.tabs.set(id, tab);
  const becomes = (/** @type {string} */ next) => { tab.agent = { ...tab.agent, state: next }; emit(EVENTS.agent, tab); };
  return { becomes, type: (/** @type {string} */ text) => hear(JSON.stringify({ type: HOST.teamType, pane: id, text })) };
}

test('a line for a member with an open prompt waits until you answered it', async () => {
  const before = typed().length;
  const m = member('a', AGENT_STATE.needsInput);
  m.type('Carry on');
  await settle();
  assert.equal(typed().length, before);
  m.becomes(AGENT_STATE.working);
  await settle();
  const now = typed().slice(before);
  assert.equal(now.length, 2);
  assert.ok(now[0].includes('Carry on'));
  assert.equal(now[1], ENTER);
});

test('a prompt that opens after the paste gets no Enter until you answered it', async () => {
  const before = typed().length;
  const m = member('b', AGENT_STATE.idle);
  m.type('Carry on');
  await Promise.resolve();
  m.becomes(AGENT_STATE.needsInput);
  await settle();
  assert.ok(!typed().slice(before).includes(ENTER));
  m.becomes(AGENT_STATE.working);
  await settle();
  assert.equal(typed().at(-1), ENTER);
});

test('two lines that waited go one after the other, each with its own Enter', async () => {
  const before = typed().length;
  const m = member('c', AGENT_STATE.needsInput);
  m.type('First');
  m.type('Second');
  await settle();
  m.becomes(AGENT_STATE.working);
  await settle();
  const now = typed().slice(before);
  assert.deepEqual(now.map(d => (d === ENTER ? 'Enter' : /First|Second/.exec(d)?.[0])), ['First', 'Enter', 'Second', 'Enter']);
});
