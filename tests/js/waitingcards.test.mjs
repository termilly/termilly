// @ts-check
// Tests for the done cards in Waiting for you (src/Termilly.Desktop/wwwroot/js/waitingcards.js): each one listed until
// its work has a place, whatever was cleared in the notification center.
// Run with: node --test tests/js/waitingcards.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, emit, EVENTS } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { SETTING_VALUES } = await import(`${js}constants.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);
const { needsCount, allNotes } = await import(`${js}inbox.js`);
const { wireDone, lookAtWork } = await import(`${js}worktreedone.js`);
const { rowsOf } = await import(`${js}sidebargrouprows.js`);
const { openWaitingCard } = await import(`${js}waitingcards.js`);
const { acknowledgeWork } = await import(`${js}worktreeasks.js`);

/** What git says the branch holds. */
let work = {};
const branch = (/** @type {object} */ extra = {}) => ({ branch: 'agent/x', base: 'main', from: 'a', head: 'h1', commits: 1, files: [], uncommitted: 0, conflicts: [], exists: true, ...extra });
/** Answers what the page asked the host, until it asks nothing more. */
async function settled() {
  for (let i = 0; i < 20; i++) {
    for (const m of sentToHost.splice(0)) {
      if (m.requestId) receiveFromHost({ type: HOST.worktreeReply, requestId: m.requestId, ok: m.type === PAGE.worktreeWork, work, data: { available: false }, message: '' });
    }
    await new Promise(resolve => setImmediate(resolve));
  }
}
/** A terminal with an agent in a worktree, its chat wired as compact.js does. @param {string} id */
function open(id) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], compactView: 'minimal', agentTurns: 0, agent: null, worktree: { repo: '/r', path: `/${id}`, branch: 'agent/x', base: 'main' } });
  state.tabs.set(id, tab);
  /** @type {Record<string, (e: any) => void>} */
  const heard = {};
  wireDone(tab, /** @type {any} */ ({ addEventListener: (/** @type {string} */ type, /** @type {any} */ fn) => { heard[type] = fn; } }), () => {}, () => {});
  const within = (/** @type {Record<string, string>} */ has) => ({ closest: (/** @type {string} */ sel) => { const name = sel.slice(1, -1); return name in has ? { getAttribute: () => has[name] } : null; }, getAttribute: (/** @type {string} */ name) => has[name] ?? null });
  return {
    tab,
    async click(/** @type {string} */ action) { heard.click({ target: within({ 'data-done': action }) }); await settled(); },
    async pick(/** @type {string} */ route) { heard.change({ target: within({ 'data-done-route': route }) }); await settled(); },
  };
}
let clock = 1;
/** @param {any} tab @param {string} said */
async function says(tab, said) {
  tab.agent = { state: said, at: ++clock, unread: false, source: 'hooks', kind: 'claude' };
  emit(EVENTS.agent, tab);
  await settled();
}
/** The user's prompt, and the turn it takes. @param {any} tab */
async function turn(tab) {
  tab.agentTurns++;
  await says(tab, 'working');
  await says(tab, 'done');
}
const close = (/** @type {any} */ tab) => { state.tabs.delete(tab.id); emit(EVENTS.tabClosed, tab); };
/** Whose cards Waiting for you lists. */
const listed = () => rowsOf('waiting').map((/** @type {{ id: string }} */ row) => row.id);

test('Waiting for you lists every card in one chat, also once the notification center is cleared', async () => {
  work = branch();
  const chat = open('w0').tab;
  chat.agent = { state: 'idle', at: 1, unread: false, source: 'hooks', kind: 'claude' };
  chat.worktree = null;
  const cards = ['w1', 'w2', 'w3'].map(id => open(id));
  state.settings.agents.childCard = SETTING_VALUES.childCard.parent;
  for (const { tab } of cards) {
    tab.openedBy = 'w0';
    await turn(tab);
  }
  assert.deepEqual(listed(), ['w1', 'w2', 'w3']);
  acknowledgeWork(new Set(allNotes().notes.map((/** @type {{ key: string }} */ n) => n.key)));
  assert.equal(needsCount(), 0);
  assert.deepEqual(listed(), ['w1', 'w2', 'w3']);
  await cards[0].pick('keep');
  await cards[0].click('go');
  assert.deepEqual(listed(), ['w2', 'w3']);
  work = branch({ commits: 0 });
  await says(cards[1].tab, 'done');
  assert.deepEqual(listed(), ['w3']);
  for (const { tab } of cards) close(tab);
  close(chat);
  assert.deepEqual(listed(), []);
});

test('a prompt that changed nothing leaves the card waiting, with no new notification; not while the agent works', async () => {
  work = branch();
  const { tab } = open('w4');
  await turn(tab);
  tab.agentTurns++;
  await says(tab, 'working');
  assert.deepEqual(listed(), []);
  await says(tab, 'done');
  assert.equal(needsCount(), 0);
  assert.deepEqual(listed(), ['w4']);
  close(tab);
});

test('after a restart, cleared work is listed before git has said anything', () => {
  const tab = /** @type {any} */ ({ id: 'w5', wsId: 'w1', name: 'w5', compactView: 'minimal', agent: null,
    worktree: { repo: '/r', path: '/w5', branch: 'agent/x', base: 'main', ask: { work: 'h1:0', at: 1, turn: '', says: '1 commit ready.', open: false, unplaced: true } } });
  state.tabs.set('w5', tab);
  assert.deepEqual(listed(), ['w5']);
  close(tab);
});

test('a card unfolded after Keep working is listed again', async () => {
  work = branch();
  const { tab, click, pick } = open('w6');
  await turn(tab);
  await pick('keep');
  await click('go');
  assert.deepEqual(listed(), []);
  let told = 0;
  on(EVENTS.tab, (/** @type {any} */ t) => { if (t === tab) told++; });
  await click('unfold');
  assert.deepEqual(listed(), ['w6']);
  assert.ok(told, 'the lists are drawn again');
  close(tab);
});

test('work that came after the row was acknowledged gets a row of its own', async () => {
  work = branch();
  const { tab } = open('w7');
  await turn(tab);
  acknowledgeWork(new Set(allNotes().notes.map((/** @type {{ key: string }} */ n) => n.key)));
  work = branch({ head: 'h2', commits: 2 });
  void lookAtWork(tab);
  await settled();
  await turn(tab);
  assert.equal(needsCount(), 1);
  close(tab);
});

test('a child that wants your attention is listed for itself and for its card in another chat', async () => {
  work = branch();
  const starter = open('w8').tab;
  starter.worktree = null;
  starter.agent = { state: 'idle', at: 1, unread: false, source: 'hooks', kind: 'claude' };
  const { tab } = open('w9');
  tab.worker = { parent: 'w8', agent: 'claude', job: 'Tests', state: 'done' };
  await turn(tab);
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'app', root: { kind: 'leaf', tabId: 'w9' } }]);
  tab.agent.state = 'attention';
  assert.deepEqual(listed(), ['w9', 'w9']);
  state.workspaces = [];
  close(tab);
  close(starter);
});

test('a click on a row scrolls to that card, not to another one in the same chat', () => {
  /** @type {string[]} */
  const shown = [];
  const card = (/** @type {string} */ owner) => ({ closest: () => ({ getAttribute: () => owner }), scrollIntoView: () => shown.push(owner) });
  const chat = open('v0').tab, { tab } = open('v2');
  chat.view = { el: { querySelectorAll: () => [card('v1'), card('v2')] } };
  chat.setAside = false;
  tab.worker = { parent: 'v0', agent: 'claude', job: 'Tests', state: 'done' };
  openWaitingCard('v2');
  assert.deepEqual(shown, ['v2']);
  close(tab);
  close(chat);
});
