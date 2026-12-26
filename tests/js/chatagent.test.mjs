// Tests for the Chat view of a paired computer's terminal (src/Termilly.Desktop/wwwroot/js/chatagent.js, phonechat.js):
// what a computer says of its terminals' agents, how the one that shows them takes it, where the view's typing and its
// session go, and that to the rest of the app such a terminal still has no agent.
// Run with: node --test tests/js/chatagent.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, on, runningAgent, activityOf, EVENTS } = await import(`${js}/store.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_STATE, AGENT_KIND, CLAUDE_TOOL } = await import(`${js}/constants.js`);
const { chatForComputers } = await import(`${js}/phonechat.js`);
const { chatAgent, chatKind, chatReports, chatSession, typeInChat, followSession, takeChatAgent, reachesAgent } = await import(`${js}/chatagent.js`);
const { hasCompact, isCompact } = await import(`${js}/compact.js`);
const { needsYou } = await import(`${js}/dock.js`);

const SESSION = '0f0e0d0c-0b0a-4908-8706-050403020100';
let tabs = 0;
const add = over => {
  const tab = /** @type {any} */ ({ id: `ca${++tabs}`, wsId: 'w', tags: [], view: null, ...over });
  state.tabs.set(tab.id, tab);
  return tab;
};
/** A terminal whose Claude Code waits for a permission. */
const asking = () => add({ agent: { state: AGENT_STATE.needsInput, source: 'hooks', kind: AGENT_KIND.claude, tool: CLAUDE_TOOL.bash, target: 'npm test', session: SESSION, folder: '/secret/place', at: 5, askedAt: 5 } });
/** A paired computer's terminal, shown here. */
const shownHere = () => add({ virtual: { kind: 'pc', client: 'pc1', pane: 't1', cols: 80, rows: 24 } });
const share = on => { state.settings.phone = { ...state.settings.phone, sharePrompts: on }; };

beforeEach(() => { sentToHost.length = 0; share(true); });

test('a computer says which agent runs in a terminal, its session and what it reported', () => {
  const chat = chatForComputers(asking());
  assert.equal(chat.kind, AGENT_KIND.claude);
  assert.equal(chat.session, SESSION);
  assert.equal(chat.report.state, AGENT_STATE.needsInput);
  assert.equal(chat.report.target, 'npm test');
  assert.ok(!JSON.stringify(chat).includes('/secret/place'), 'not what the view has no use for');
});

test('nothing is said with Prompt history off for computers, nor of a shell or an agent without a Chat view', () => {
  share(false);
  assert.equal(chatForComputers(asking()), null);
  share(true);
  assert.equal(chatForComputers(add({})), null);
  assert.equal(chatForComputers(add({ agent: { state: AGENT_STATE.idle, source: 'hooks', kind: AGENT_KIND.openCode, at: 1 } })), null);
});

test('an agent that has not reported yet is said with no report', () => {
  const chat = chatForComputers(add({ interactive: AGENT_KIND.codex }));
  assert.deepEqual(chat, { kind: AGENT_KIND.codex, session: null, report: null });
});

test('the computer that shows it offers its Chat view, and only the view hears of its agent', () => {
  const tab = shownHere();
  const heard = { chat: 0, agent: 0 };
  on(EVENTS.chatAgent, t => { if (t === tab) heard.chat++; });
  on(EVENTS.agent, t => { if (t === tab) heard.agent++; });
  assert.equal(hasCompact(tab), false);
  const chat = chatForComputers(asking());
  takeChatAgent(tab, chat);
  takeChatAgent(tab, structuredClone(chat)); // said again, the same
  assert.deepEqual(heard, { chat: 1, agent: 0 });
  assert.equal(hasCompact(tab), true);
  assert.equal(isCompact(tab), false, 'Native until the user picks the view');
  assert.equal(chatKind(tab), AGENT_KIND.claude);
  assert.equal(chatReports(tab), true);
  assert.equal(chatAgent(tab).state, AGENT_STATE.needsInput);
  assert.equal(chatSession(tab), SESSION);
  // To the rest of the app it has none, as before.
  assert.equal(tab.agent, undefined);
  assert.equal(runningAgent(tab), null);
  assert.equal(activityOf(tab), null);
  assert.equal(needsYou(tab), false);
});

test('its view goes when the agent leaves, sharing ends, or the computer has an older Termilly', () => {
  for (const gone of [null, undefined]) {
    const tab = shownHere();
    takeChatAgent(tab, chatForComputers(asking()));
    takeChatAgent(tab, gone);
    assert.equal(hasCompact(tab), false);
  }
});

test('an agent this version does not know has no Chat view', () => {
  const tab = shownHere();
  takeChatAgent(tab, { kind: 'someday', session: null, report: null });
  assert.equal(hasCompact(tab), false);
});

test('what the view types and the session it follows go to that computer, and for a terminal here stay here', () => {
  const there = shownHere();
  takeChatAgent(there, chatForComputers(asking()));
  sentToHost.length = 0;
  typeInChat(there, 'hi');
  followSession(there, SESSION);
  const here = asking();
  typeInChat(here, 'yo');
  followSession(here, SESSION);
  assert.deepEqual(sentToHost.map(({ type, ...m }) => [type, m]), [
    [PAGE.pcInput, { tab: there.id, data: 'hi' }],
    [PAGE.pcChat, { tab: there.id, session: SESSION, agent: AGENT_KIND.claude }],
    [PAGE.input, { id: here.id, data: 'yo' }],
    [PAGE.compactWatch, { id: here.id, session: SESSION, agent: AGENT_KIND.claude }],
  ]);
});

test('a key typed after the agent has gone still goes to that computer, never to a terminal here', () => {
  const tab = shownHere();
  takeChatAgent(tab, chatForComputers(asking()));
  takeChatAgent(tab, null);
  sentToHost.length = 0;
  typeInChat(tab, 'x');
  assert.deepEqual(sentToHost.map(m => m.type), [PAGE.pcInput]);
});

test('nothing can be sent while the connection to that computer is gone', () => {
  const tab = shownHere();
  assert.equal(reachesAgent(tab), true);
  tab.virtual.lost = true;
  assert.equal(reachesAgent(tab), false);
  assert.equal(reachesAgent(asking()), true);
});
