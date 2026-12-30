// @ts-check
// Tests for a done card whose conflicts are being resolved (src/Termilly.Desktop/wwwroot/js/worktreeresolving.js,
// worktreedone.js): by the agent, asked from the card, or by the user in the Git window.
// Run with: node --test tests/js/worktreeresolving.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

/** @type {any} */ (globalThis.document).removeEventListener = () => {};
const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, on, EVENTS } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);
const { SETTING_VALUES } = await import(`${js}constants.js`);
const { wireDone, doneHtml } = await import(`${js}worktreedone.js`);
await import(`${js}backgroundtasks.js`);
const { workersHtml } = await import(`${js}workercards.js`);

const WHERE = SETTING_VALUES.childCard;
const QUESTION = /Where does the work go/;
const RESOLVING = /Claude is resolving the conflicts with main/;
const IN_GIT = /The conflicts with main are open in Git/;
const CONFLICTS = { branch: 'agent/x', base: 'main', from: 'a1', head: 'h1', commits: 1, files: [], uncommitted: 0, conflicts: ['a.js'], exists: true };
const RESOLVED = { ...CONFLICTS, head: 'h2', commits: 2, conflicts: [] };
let work = /** @type {any} */ (CONFLICTS);

async function settled() {
  for (let i = 0; i < 20; i++) {
    for (const m of sentToHost.splice(0)) {
      if (m.type === PAGE.worktreeUpdate && m.keepConflicts) work = { ...CONFLICTS, uncommitted: 1, merging: true };
      if (m.requestId) receiveFromHost({ type: HOST.worktreeReply, requestId: m.requestId, ok: true, updated: false, work: m.type === PAGE.worktreeWork ? work : undefined, data: { available: false } });
    }
    await new Promise(resolve => setImmediate(resolve));
  }
}

/** @param {string} id @param {object} [extra] */
function open(id, extra = {}) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], compactView: 'minimal', agentTurns: 1, agent: { state: 'done', at: 1, unread: false, source: 'hooks', kind: 'claude' }, ...extra });
  state.tabs.set(id, tab);
  /** @type {Record<string, (e: any) => void>} */
  const wired = {};
  const typed = { text: /** @type {string[]} */ ([]), takes: true };
  wireDone(tab, /** @type {any} */ ({ addEventListener: (/** @type {string} */ type, /** @type {any} */ fn) => { wired[type] = fn; }, querySelectorAll: () => [] }), () => {},
    async (/** @type {string} */ text) => { typed.text.push(text); return typed.takes; });
  /** @param {string} action @param {string} [of] */
  const press = async (action, of) => {
    const box = { getAttribute: () => of, querySelectorAll: () => [], closest: () => null };
    wired.click({ target: { closest: (/** @type {string} */ sel) => (sel === '[data-done-of]' ? (of ? box : null) : sel === '[data-done]' ? { getAttribute: () => action } : null) } });
    await settled();
  };
  return { tab, press, typed };
}

/** A parent, and a child whose branch conflicts with main. @param {string} where */
async function family(where) {
  work = CONFLICTS;
  state.settings.agents.childCard = where;
  const parent = open('parent');
  const child = open('child', { worktree: { repo: '/r', path: '/x', branch: 'agent/x', base: 'main' }, startedFrom: { parent: 'parent', name: 'parent', branch: 'main', at: 1, knows: 'prompt' } });
  emit(EVENTS.agent, child.tab);
  await settled();
  return { parent, child, inParent: () => workersHtml(parent.tab), inChild: () => doneHtml(child.tab) };
}

/** @param {any} tab @param {string} said */
async function says(tab, said) {
  if (said === 'working') tab.agentTurns++;
  tab.agent = { ...tab.agent, state: said, at: Date.now() };
  emit(EVENTS.agent, tab);
  await settled();
}

afterEach(() => { for (const tab of [...state.tabs.values()]) { state.tabs.delete(tab.id); emit(EVENTS.tabClosed, tab); } });

test('conflicts have a button for the Git window, whichever way is picked', async () => {
  const { inParent } = await family(WHERE.parent);
  assert.match(inParent(), /class="btn small" data-done="resolve"[^>]*>Resolve in Git</);
});

test('asked from the parent’s chat, the card says the agent is at it until its turn ends', async () => {
  const { parent, child, inParent, inChild } = await family(WHERE.parent);
  await parent.press('update', 'child');
  assert.match(child.typed.text[0], /resolve the conflicts/);
  assert.match(inParent(), RESOLVING);
  assert.doesNotMatch(inParent(), QUESTION);
  assert.equal(inChild(), '');
  await says(child.tab, 'working');
  assert.match(inParent(), RESOLVING);
  work = RESOLVED;
  await says(child.tab, 'done');
  assert.doesNotMatch(inParent(), RESOLVING);
  assert.match(inParent(), QUESTION);
});

test('it is in both chats, or the child’s alone, as Settings says', async () => {
  const both = await family(WHERE.both);
  await both.child.press('go');
  assert.match(both.inParent(), RESOLVING);
  assert.match(both.inChild(), RESOLVING);
  const own = await family(WHERE.child);
  await own.child.press('update');
  assert.equal(own.inParent(), '');
  assert.match(own.inChild(), RESOLVING);
});

test('while the agent waits for an answer, it says it needs you', async () => {
  const { parent, child, inParent } = await family(WHERE.parent);
  await parent.press('update', 'child');
  await says(child.tab, 'working');
  await says(child.tab, 'needs-input');
  assert.match(inParent(), RESOLVING);
  assert.match(inParent(), /Needs you/);
});

test('an agent stopped before it was done brings the card back, still in conflict', async () => {
  const { parent, child, inParent } = await family(WHERE.parent);
  await parent.press('update', 'child');
  await says(child.tab, 'working');
  await says(child.tab, 'idle');
  assert.doesNotMatch(inParent(), RESOLVING);
  assert.match(inParent(), /Resolve in Git/);
});

test('a later prompt about something else says nothing of conflicts', async () => {
  const { parent, child, inParent } = await family(WHERE.parent);
  await parent.press('update', 'child');
  await says(child.tab, 'working');
  await says(child.tab, 'done');
  await says(child.tab, 'working');
  assert.doesNotMatch(inParent(), RESOLVING);
});

test('a prompt sent before git said what the resolving left is not taken for it', async () => {
  const { parent, child, inParent } = await family(WHERE.parent);
  await parent.press('update', 'child');
  await says(child.tab, 'working');
  child.tab.agent = { ...child.tab.agent, state: 'done' };
  emit(EVENTS.agent, child.tab);
  await says(child.tab, 'working');
  assert.doesNotMatch(inParent(), RESOLVING);
});

test('a prompt that began no turn is not remembered for a much later one', async t => {
  const { parent, child, inParent } = await family(WHERE.parent);
  await parent.press('update', 'child');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 10 * 60_000 });
  await says(child.tab, 'working');
  assert.doesNotMatch(inParent(), RESOLVING);
});

test('while its background tasks run, it says what it waits for', async () => {
  const { parent, child, inParent } = await family(WHERE.parent);
  await parent.press('update', 'child');
  await says(child.tab, 'working');
  receiveFromHost({ type: HOST.agentTasks, id: 'child', tasks: [{ id: 't', state: 'running' }] });
  await says(child.tab, 'done');
  assert.match(inParent(), RESOLVING);
  assert.match(inParent(), /Waiting for 1 background task/);
});

test('a prompt the agent didn’t take leaves the card as it was', async () => {
  const { parent, child, inParent } = await family(WHERE.parent);
  child.typed.takes = false;
  await parent.press('update', 'child');
  assert.doesNotMatch(inParent(), RESOLVING);
  assert.match(inParent(), QUESTION);
});

test('resolved by hand, the card says so until the merge is over in Git', async () => {
  const { parent, inParent } = await family(WHERE.parent);
  let opened = 0;
  on(EVENTS.openGit, () => { opened++; });
  await parent.press('resolve', 'child');
  assert.equal(opened, 1);
  assert.match(inParent(), IN_GIT);
  assert.doesNotMatch(inParent(), QUESTION);
  // Something else changed in git: the merge is still there.
  emit(EVENTS.gitChanged);
  await settled();
  assert.match(inParent(), IN_GIT);
  work = RESOLVED;
  emit(EVENTS.gitChanged);
  await settled();
  assert.doesNotMatch(inParent(), IN_GIT);
  assert.match(inParent(), QUESTION);
});

test('the open merge stays said while the parent answers a prompt', async () => {
  const { parent, inParent } = await family(WHERE.parent);
  await parent.press('resolve', 'child');
  await says(parent.tab, 'working');
  assert.match(inParent(), IN_GIT);
});

test('a merge left open can be handed to the agent', async () => {
  const { parent, child, inParent } = await family(WHERE.parent);
  await parent.press('resolve', 'child');
  assert.match(inParent(), /Ask Claude to finish it/);
  await parent.press('finish-merge', 'child');
  assert.match(child.typed.text[0], /commit the merge/);
  assert.match(inParent(), RESOLVING);
});
