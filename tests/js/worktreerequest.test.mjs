// @ts-check
// Tests for the done card's pull request dialog (src/Termilly.Desktop/wwwroot/js/worktreerequest.js) with a merge here
// picked in it: the button says so, and the merge keeps the terminal, as the card's own Merge does.
// Run with: node --test tests/js/worktreerequest.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

/** Held until a test answers it. */
const PUSH = 'worktree:pushOnto';
/** @type {any[]} */
const asked = [];
/** @type {(text: string) => void} */
let toPage = () => {};
const work = { branch: 'agent/x', base: 'feature/y', from: 'a', head: 'h1', commits: 1, ahead: 149, baseOnRemote: true, files: [], uncommitted: 0, conflicts: [], exists: true };
const ANSWER = { ok: true, work, message: '', commits: [{ hash: 'h1', subject: 'One' }], total: 1, commit: 'm1', base: 'feature/y' };
const BRANCHES = [{ ref: 'refs/remotes/origin/feature/y', name: 'origin/feature/y', remote: true }];
/** @type {Record<string, any>} */
const DATA = { 'gitview:branches': BRANCHES, 'github:status': { available: true, defaultBranch: 'main', isPublic: true } };
Object.assign(globalThis.document, { removeEventListener() {} });
Object.assign(globalThis.window.external, {
  receiveMessage: (/** @type {any} */ fn) => { toPage = fn; },
  sendMessage: (/** @type {string} */ text) => {
    const m = JSON.parse(text);
    asked.push(m);
    if (m.type === PUSH) return;
    if (m.requestId) queueMicrotask(() => toPage(JSON.stringify({ type: 'answer', requestId: m.requestId, ...ANSWER, data: DATA[m.type] ?? null })));
  },
});

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { isBeingRemoved } = await import(`${js}worktree.js`);
const { wireDone, doneHtml } = await import(`${js}worktreedone.js`);
const { openRequest, REQUEST_RESULT } = await import(`${js}worktreerequest.js`);
const { PUBLISH } = await import(`${js}worktreerequestrules.js`);
const { ROUTE } = await import(`${js}worktreeroutes.js`);
const { CARD_DO } = await import(`${js}worktreedonecard.js`);
const { PAGE } = await import(`${js}protocol.js`);

const settled = async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve)); };
const WT = { repo: '/r', path: '/x', branch: 'agent/x', base: 'feature/y' };
const newTab = (/** @type {string} */ id) => {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, title: id, tags: [], view: null, agentTurns: 0, agent: null, worktree: { ...WT, path: `/${id}` } });
  state.tabs.set(id, tab);
  return tab;
};
/** The dialog that's open: the last one made that listens for a pick. */
const dialogNow = () => {
  const dialog = made.findLast(e => e.key === ':first-child' && e.listeners.change);
  assert.ok(dialog, 'the dialog is open');
  return dialog;
};
/** Picks a way out, as a click on its row does. @param {any} dialog @param {string} way */
function pick(dialog, way) {
  dialog.querySelector('[name=way]:checked').value = way;
  dialog.dispatch('change', { target: { name: 'way' } });
}

test('with a merge here picked the button says so, and the request’s fields go; another way brings them back', async () => {
  const tab = newTab('r1');
  const ended = openRequest(tab, tab.worktree, work, globalThis.document, { pushOnly: false, failed: (/** @type {string} */ m) => assert.fail(m) });
  await settled();
  const dialog = dialogNow();
  const fields = [{ hidden: false }, { hidden: false }];
  dialog.querySelectorAll = (/** @type {string} */ sel) => (sel === '[data-request-only]' ? fields : []);
  pick(dialog, PUBLISH.mergeHere);
  assert.equal(dialog.querySelector('[data-ok]').text, 'Merge here');
  assert.ok(fields.every(f => f.hidden));
  pick(dialog, PUBLISH.only);
  assert.equal(dialog.querySelector('[data-ok]').text, 'Push and open');
  assert.ok(fields.every(f => !f.hidden));
  pick(dialog, PUBLISH.mergeHere);
  dialog.querySelector('[data-ok]').click();
  assert.equal(await ended, REQUEST_RESULT.mergeHere);
  state.tabs.delete(tab.id);
});

test('a merge here picked in the dialog keeps the terminal, whatever Merge and close leaves', async () => {
  state.settings.agents.afterMerge = 'remove-branch';
  const tab = newTab('r2');
  /** @type {Record<string, (e: any) => void>} */
  const on = {};
  wireDone(tab, /** @type {any} */ ({ addEventListener: (/** @type {string} */ type, /** @type {any} */ fn) => { on[type] = fn; } }), () => {}, () => {});
  const within = (/** @type {Record<string, string>} */ has) => ({ closest: (/** @type {string} */ sel) => { const name = sel.slice(1, -1); return name in has ? { getAttribute: () => has[name] } : null; }, getAttribute: (/** @type {string} */ name) => has[name] ?? null });
  doneHtml(tab);
  await settled();
  on.change({ target: within({ 'data-done-route': ROUTE.pullRequest }) });
  on.click({ target: within({ 'data-done': CARD_DO.go }) });
  await settled();
  const dialog = dialogNow();
  pick(dialog, PUBLISH.mergeHere);
  dialog.querySelector('[data-ok]').click();
  await settled();
  assert.ok(asked.some(m => m.type === PAGE.worktreeMerge), 'it merges');
  assert.ok(!asked.some(m => m.type === PAGE.kill), 'its shell isn’t ended');
  assert.ok(!isBeingRemoved(tab.worktree), 'the worktree stays');
  assert.ok(state.tabs.has(tab.id), 'the terminal stays');
});

test('while the push runs no other way can be picked; when it fails they can again', async () => {
  const tab = newTab('r3');
  const ended = openRequest(tab, tab.worktree, work, globalThis.document, { pushOnly: false });
  await settled();
  const dialog = dialogNow();
  const ways = [{ disabled: false }, { disabled: false }];
  dialog.querySelectorAll = (/** @type {string} */ sel) => (sel.includes('[name=way]') ? ways : []);
  dialog.querySelector('[name=way]:checked').value = PUBLISH.only;
  dialog.querySelector('[name=into]').value = 'feature/y';
  dialog.querySelector('[name=title]').value = 'One';
  dialog.querySelector('[data-ok]').click();
  await settled();
  const push = asked.find(m => m.type === PUSH);
  assert.ok(push, 'it pushes');
  assert.ok(ways.every(w => w.disabled));
  toPage(JSON.stringify({ type: 'answer', requestId: push.requestId, ok: false, message: 'No.' }));
  await settled();
  assert.ok(ways.every(w => !w.disabled));
  dialog.querySelector('[data-cancel]').click();
  assert.equal(await ended, null);
  state.tabs.delete(tab.id);
});
