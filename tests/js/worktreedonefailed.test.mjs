// @ts-check
// Tests for what the done card says when a button's work fails (src/Termilly.Desktop/wwwroot/js/worktreedoneacts.js,
// worktreedonecard.js, worktreerequestcard.js): git's or GitHub's own words on the card, over its buttons, not in a
// note that goes away. Run with: node --test tests/js/worktreedonefailed.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { merge, undoMerge, updateBranch, resolveInGit } = await import(`${js}worktreedoneacts.js`);
const { askingHtml, failedHtml, CARD_DO } = await import(`${js}worktreedonecard.js`);
const { requestCardHtml } = await import(`${js}worktreerequestcard.js`);
const { state, on, EVENTS } = await import(`${js}store.js`);
const { openRepository } = await import(`${js}worktreedoneacts.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);
const { DONE } = await import(`${js}worktreedonerules.js`);
const { ROUTE } = await import(`${js}worktreeroutes.js`);

const GIT_SAID = 'error: Your local changes to the following files would be overwritten by merge:\n\tsrc/protocol.js\nPlease commit your changes or stash them before you merge.';
const WORKTREE = { repo: '/r', path: '/r.worktrees/a', branch: 'agent/a', merged: { commit: 'c', base: 'main', before: 'b' } };

/** Lets what waits on the host's answer go on. */
async function pass() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** Runs a button's work, answers its request with a failure, and gives what the card was told. */
async function failing(/** @type {string} */ type, /** @type {(failed: (message: string) => void) => Promise<unknown>} */ work) {
  sentToHost.length = 0;
  const told = /** @type {string[]} */ ([]);
  const done = work(message => told.push(message));
  await pass();
  const asked = sentToHost.find(m => m.type === type);
  assert.ok(asked, `${type} is asked`);
  receiveFromHost({ type: HOST.worktreeReply, requestId: asked.requestId, ok: false, message: GIT_SAID });
  await done;
  return told;
}

test('a merge git refuses tells the card why, in git\'s words, and keeps the worktree as it was', async () => {
  const worktree = { ...WORKTREE, merged: null };
  const tab = /** @type {any} */ ({ id: 't1', wsId: null, tags: [], view: null, worktree });
  state.tabs.set(tab.id, tab);
  const told = await failing(PAGE.worktreeMerge, failed => merge(tab, worktree, { into: 'main', kind: 'merge' }, globalThis.document, undefined, failed));
  assert.deepEqual(told, [GIT_SAID]);
  assert.equal(worktree.merged, null);
});

test('a merge refused over uncommitted changes in the repository\'s folder tells the card so', async () => {
  const worktree = { ...WORKTREE, merged: null };
  const tab = /** @type {any} */ ({ id: 't2', wsId: null, tags: [], view: null, worktree });
  sentToHost.length = 0;
  const told = /** @type {any[]} */ ([]);
  const done = merge(tab, worktree, { into: 'main', kind: 'merge' }, globalThis.document, undefined, (...said) => told.push(said));
  await pass();
  receiveFromHost({ type: HOST.worktreeReply, requestId: sentToHost.find(m => m.type === PAGE.worktreeMerge)?.requestId, ok: false, message: 'a.txt is changed', inTheWay: ['a.txt'], canStash: true });
  await done;
  assert.deepEqual(told, [['a.txt is changed', { files: ['a.txt'], canStash: true }]]);
});

test('the card then says what to do, with the repository\'s folder a click away in Git', () => {
  const html = failedHtml('a.txt is changed', { files: ['a.txt', 'b<.txt'], canStash: true });
  assert.match(html, /class="cv-stop"/);
  assert.match(html, /b&lt;\.txt/, 'every file is named');
  assert.match(html, new RegExp(`data-done="${CARD_DO.stashMerge}"`));
  assert.doesNotMatch(failedHtml('a.txt is changed', { files: ['a.txt'], canStash: false }), new RegExp(CARD_DO.stashMerge), 'no stash that wouldn’t go back');
  assert.match(html, new RegExp(`data-done="${CARD_DO.openRepo}"`));
  assert.ok(html.indexOf('a.txt is changed') < html.indexOf('cv-stop-way'), 'the reason first');
  assert.doesNotMatch(failedHtml('a.txt is changed'), /cv-stop/);

  const opened = /** @type {any[]} */ ([]);
  on(EVENTS.openGit, (/** @type {any} */ at) => opened.push(at));
  const chat = /** @type {any} */ ({ id: 't', wsId: 'w' });
  openRepository(/** @type {any} */ (WORKTREE), chat);
  assert.deepEqual(opened, [{ folder: '/r', show: 'changes', pageOf: chat }]);
});

test('Undo, Update the branch and Resolve in Git tell the card too', async () => {
  const wt = /** @type {any} */ (WORKTREE);
  assert.deepEqual(await failing(PAGE.worktreeUndoMerge, failed => undoMerge(wt, globalThis.document, failed)), [GIT_SAID]);
  assert.deepEqual(await failing(PAGE.worktreeUpdate, failed => updateBranch(wt, 'main', globalThis.document, failed)), [GIT_SAID]);
  assert.deepEqual(await failing(PAGE.worktreeUpdate, failed => resolveInGit(wt, 'main', /** @type {any} */ ({ id: 't', wsId: 'w' }), globalThis.document, failed)), [GIT_SAID]);
});

test('the card says it over its buttons, each of git\'s lines kept, and nothing when all went well', () => {
  assert.equal(failedHtml(null), '');
  assert.equal(failedHtml('a <b> & c\n'), '<div class="cv-done-failed" role="alert">a &lt;b&gt; &amp; c</div>');
  const view = /** @type {any} */ ({
    state: DONE.ready, work: { commits: 1, files: [], uncommitted: 0, conflicts: [], base: 'main', baseOnRemote: true }, branch: 'agent/a', agent: 'Claude',
    acting: false, warn: '', routes: [ROUTE.merge, ROUTE.keep], route: ROUTE.merge, allFiles: false, filter: '', folded: new Set(), into: 'main', kind: 'merge', reviewer: '',
  });
  const html = askingHtml({ ...view, failed: GIT_SAID });
  assert.ok(html.indexOf('cv-done-failed') > html.indexOf('cv-routes'), 'under the ways');
  assert.ok(html.indexOf('cv-done-failed') < html.indexOf('cv-done-acts'), 'over the buttons');
  assert.match(html, /would be overwritten by merge:\n\tsrc\/protocol\.js/);
  assert.doesNotMatch(askingHtml(view), /cv-done-failed/);
});

test('the pull request card says it the same way', () => {
  const pr = /** @type {any} */ ({ number: 7, state: 'open', url: 'u', base: 'main', checks: null, review: null });
  assert.match(requestCardHtml({ pr, unpushed: 1, acting: false, failed: 'rejected by origin' }), /cv-done-failed" role="alert">rejected by origin<\/div><div class="cv-done-acts"/);
  assert.doesNotMatch(requestCardHtml({ pr, unpushed: 1, acting: false }), /cv-done-failed/);
});
