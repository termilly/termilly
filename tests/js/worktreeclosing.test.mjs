// Tests for closing a terminal that works in a worktree by hand (src/Termilly.Desktop/wwwroot/js/worktreeclose.js): asked
// first what to clean up, or closed with everything left as it is.
// Run with: node --test tests/js/worktreeclosing.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

/** @type {any[]} */
let sent = [];
/** @type {any} */ (globalThis.document).removeEventListener = () => {};
/** @type {(message: string) => void} */
let answer = () => {};
const EMPTY = { commits: 0, uncommitted: 0, ignored: 0, base: 'main', exists: true };
/** What the host says the worktree holds, each time it's asked; the last goes on. @type {any[]} */
let holds = [];
/** @type {any} */ (globalThis.window).external = {
  receiveMessage: (/** @type {(message: string) => void} */ fn) => { answer = fn; },
  sendMessage: (/** @type {string} */ json) => {
    const m = JSON.parse(json);
    sent.push(m);
    if (m.type === 'worktree:work') answer(JSON.stringify({ type: 'worktree:reply', requestId: m.requestId, ok: !!holds[0], message: '', work: holds.length > 1 ? holds.shift() : holds[0] }));
    if (m.type === 'worktree:remove') answer(JSON.stringify({ type: 'worktree:reply', requestId: m.requestId, ok: true, message: '' }));
  },
};

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { closeAsking } = await import(`${js}worktreeclose.js`);

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const layers = () => globalThis.document.body.children.filter((/** @type {any} */ e) => e.className === 'modal-layer');
const dialog = () => layers().at(-1)?.firstElementChild;
const removals = () => sent.filter(m => m.type === 'worktree:remove').map(({ path, deleteBranch, force, branchMerged }) => ({ path, deleteBranch, force, branchMerged }));

/** @param {string} id @param {object} [more] what else its worktree says */
function terminal(id, more = {}) {
  const tab = /** @type {any} */ ({ id, wsId: null, name: 'Login', tags: [], worktree: { repo: 'D:/r', path: 'D:/r.worktrees/a', branch: 'agent/a', base: 'main', ...more } });
  state.tabs.set(id, tab);
  return tab;
}

/** Answers the question. @param {{ folder: boolean, branch: boolean }} ticks */
async function close({ folder, branch }) {
  dialog().querySelector('[name="folder"]').checked = folder;
  dialog().querySelector('[name="branch"]').checked = branch;
  dialog().querySelector('[data-ok]').click();
  await settle();
  mock.timers.tick(1000);
  await settle();
}

beforeEach(() => {
  state.tabs.clear();
  for (const l of [...layers()]) l.remove();
  [sent, holds] = [[], [EMPTY]];
});

test('asked before it closes: Cancel leaves the terminal and its worktree', async () => {
  holds = [{ ...EMPTY, uncommitted: 2 }];
  const asked = closeAsking(terminal('t1'));
  await settle();
  assert.ok(dialog(), 'asked');
  assert.ok(state.tabs.has('t1'), 'still open');
  dialog().querySelector('[data-cancel]').click();
  await asked;
  assert.ok(state.tabs.has('t1'));
  assert.deepEqual(removals(), []);
});

test('nothing ticked: the terminal closes and everything stays, with no second question', async () => {
  holds = [{ ...EMPTY, commits: 1, uncommitted: 2 }];
  closeAsking(terminal('t1'));
  await settle();
  await close({ folder: false, branch: false });
  assert.equal(state.tabs.has('t1'), false);
  assert.deepEqual(removals(), []);
  assert.equal(layers().length, 0);
});

test('an empty worktree can be left too: it isn’t removed unasked', async () => {
  closeAsking(terminal('t1'));
  await settle();
  await close({ folder: false, branch: false });
  assert.deepEqual(removals(), []);
});

test('what is ticked goes: the folder alone, or the branch with it', async () => {
  holds = [{ ...EMPTY, uncommitted: 1, commits: 1 }];
  closeAsking(terminal('t1'));
  await settle();
  await close({ folder: true, branch: false });
  assert.deepEqual(removals(), [{ path: 'D:/r.worktrees/a', deleteBranch: false, force: true, branchMerged: false }]);
  sent = [];
  holds = [EMPTY];
  closeAsking(terminal('t2'));
  await settle();
  await close({ folder: true, branch: true });
  assert.deepEqual(removals(), [{ path: 'D:/r.worktrees/a', deleteBranch: true, force: false, branchMerged: true }]);
});

test('work that came in while it closed is never removed', async () => {
  holds = [EMPTY, { ...EMPTY, commits: 1 }];
  closeAsking(terminal('t1'));
  await settle();
  await close({ folder: true, branch: true });
  assert.equal(state.tabs.has('t1'), false);
  assert.deepEqual(removals(), []);
});

test('closed at once: no worktree, another terminal in it, its folder gone, or git can’t say', async () => {
  const plain = terminal('t0');
  plain.worktree = undefined;
  closeAsking(plain);
  assert.equal(state.tabs.has('t0'), false);
  terminal('t2');
  closeAsking(terminal('t1'));
  assert.equal(state.tabs.has('t1'), false);
  for (const work of [{ ...EMPTY, exists: false }, null]) {
    state.tabs.clear();
    holds = [work];
    closeAsking(terminal('t3'));
    await settle();
    assert.equal(state.tabs.has('t3'), false);
  }
  assert.equal(layers().length, 0);
  assert.deepEqual(removals(), []);
});

test('Close pressed twice asks once', async () => {
  const tab = terminal('t1');
  closeAsking(tab);
  closeAsking(tab);
  await settle();
  assert.equal(layers().length, 1);
});
