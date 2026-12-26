// Tests for which agent session a restart brings back (src/Termilly.Desktop/wwwroot/js/snapshot.js): not a new one that
// never had a turn, as Claude Code saves no conversation for it ("No conversation found with session ID").
// Run with: node --test tests/js/snapshotsession.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_KIND, AGENT_STATE, HOOK_EVENT, SETTING_VALUES } = await import(`${js}/constants.js`);
const { startsUnused } = await import(`${js}/agentsession.js`);
await import(`${js}/snapshot.js`);

const SESSION = '29ac2111-1bb5-45e4-8315-0f59b38200f0';
const OTHER = '1f5555b2-41d1-4c87-8c3f-aaa5ffcfb700';
const SAVE_EVERY_MS = 30_000;
let tabs = 0;

/** What the next snapshot keeps of a terminal with this agent. @param {any} agent */
async function savedWith(agent) {
  state.settings.session.restore = SETTING_VALUES.restoreSession.scrollback;
  const tab = /** @type {any} */ ({ id: `t${++tabs}`, profile: 'claude', setAside: true, view: { el: null }, agent });
  state.tabs.set(tab.id, tab);
  mock.timers.tick(SAVE_EVERY_MS);
  await new Promise(done => { setImmediate(done); });
  return sentToHost.findLast(m => m.type === PAGE.snapshotSave)?.snapshot.tabs[tab.id];
}

beforeEach(() => { sentToHost.length = 0; state.tabs.clear(); });

test('a new session without a turn is not resumed at the next start', async () => {
  const saved = await savedWith({ session: SESSION, kind: AGENT_KIND.claude, state: AGENT_STATE.idle, unused: true });
  assert.ok(saved);
  assert.equal(saved.agentSession, null);
});

test('a session with a conversation is resumed at the next start', async () => {
  const saved = await savedWith({ session: SESSION, kind: AGENT_KIND.claude, state: AGENT_STATE.idle });
  assert.equal(saved.agentSession, SESSION);
});

const started = (/** @type {boolean} */ fresh, session = SESSION) => ({ event: HOOK_EVENT.sessionStart, state: AGENT_STATE.idle, session, fresh });

test('a session is unused from its new start until its first turn', () => {
  assert.equal(startsUnused(null, started(true)), true);
  const idle = { session: SESSION, state: AGENT_STATE.idle, unused: true, at: 0 };
  assert.equal(startsUnused(idle, { state: AGENT_STATE.idle, session: SESSION }), true, 'still no turn');
  assert.equal(startsUnused(idle, { state: AGENT_STATE.working, session: SESSION }), false);
  assert.equal(startsUnused({ ...idle, state: AGENT_STATE.working, unused: false }, { state: AGENT_STATE.idle, session: SESSION }), false);
});

test('a session brought back (claude --resume typed by the user) or not heard starting has its conversation', () => {
  assert.equal(startsUnused(null, started(false)), false);
  assert.equal(startsUnused(null, { state: AGENT_STATE.idle, session: SESSION }), false);
  assert.equal(startsUnused({ session: OTHER, state: AGENT_STATE.idle, unused: true, at: 0 }, { state: AGENT_STATE.idle, session: SESSION }), false, 'another session');
});

test('a start heard after its first turn does not make a session unused again', () => {
  assert.equal(startsUnused({ session: SESSION, state: AGENT_STATE.working, hadTurn: true, at: 0 }, started(true)), false);
});

test('the session /clear starts is unused again', () => {
  assert.equal(startsUnused({ session: OTHER, state: AGENT_STATE.done, hadTurn: true, at: 0 }, started(true)), true);
});
