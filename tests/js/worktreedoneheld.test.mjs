// @ts-check
// Tests for when the done card comes (src/Termilly.Desktop/wwwroot/js/worktreedone.js, worktreeheld.js): a worker's only
// once its starter is done too, one for work no agent reported, and one again after each change that follows.
// Run with: node --test tests/js/worktreedoneheld.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);
const { forgetGitHub } = await import(`${js}github.js`);
const { needsCount } = await import(`${js}inbox.js`);
const { wireDone, doneHtml, workerDoneHtml, LOOK_AGAIN_MS, LOOKS_AGAIN } = await import(`${js}worktreedone.js`);
const { GOES_ON_MS } = await import(`${js}worktreebusy.js`);
const { tellStarter } = await import(`${js}workerwake.js`);
await import(`${js}workers.js`);

const QUESTION = /Where does the work go/;
const branch = (/** @type {object} */ extra = {}) => ({ branch: 'worker/x', base: 'main', from: 'a', head: 'h1', commits: 1, files: [], uncommitted: 0, conflicts: [], exists: true, ...extra });
/** What git says of each worktree's folder; a string: why it can't say. @type {Record<string, any>} */
const git = {};
/** The pull request GitHub has for any branch. @type {any} */
let pull = null;
/** Whether a merge is refused over changes not committed in the repository's folder. */
let uncommitted = false;
/** The merges asked for. @type {any[]} */
const mergesAsked = [];
/** The branches brought up to date, by what came in; whether the next one conflicts. @type {any[]} */
const updatesAsked = [];
let conflicting = false;
/** Why the next one can't be made; empty: it can. */
let updateFails = '';

/** Answers what the page asked the host, until it asks nothing more. */
async function settled() {
  for (let i = 0; i < 40; i++) {
    for (const m of sentToHost.splice(0)) {
      if (m.type === PAGE.worktreeMerge) mergesAsked.push(m);
      if (m.type === PAGE.worktreeUpdate) {
        updatesAsked.push(m.into);
        receiveFromHost({ type: HOST.worktreeReply, requestId: m.requestId, ok: !updateFails, message: updateFails, updated: !conflicting });
        continue;
      }
      if (!m.requestId) continue;
      const said = m.type === PAGE.worktreeWork ? git[m.path] : undefined;
      const ok = typeof said === 'object';
      receiveFromHost({ type: HOST.worktreeReply, requestId: m.requestId, ok, work: said, data: m.type === PAGE.githubPrFor ? pull : { available: !!pull }, message: ok ? '' : String(said ?? (uncommitted ? 'a.txt is changed' : '')), ...(uncommitted && m.type === PAGE.worktreeMerge ? { inTheWay: ['a.txt'], canStash: true } : {}),
        ...(pull && m.type !== PAGE.worktreeWork ? { ok: true } : {}) });
    }
    await new Promise(resolve => setImmediate(resolve));
  }
}
/** What is typed to an agent gets there, and the wait for it to go on passes. */
async function quiet() {
  for (let i = 0; i < 20; i++) {
    mock.timers.tick(GOES_ON_MS);
    await settled();
  }
}
let clock = 1;
/** @param {string} id @param {object} [extra] */
function open(id, extra = {}) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], compactView: 'minimal', agentTurns: 0, agent: null, ...extra });
  state.tabs.set(id, tab);
  /** @type {Record<string, (e: any) => void>} */
  const on = {};
  wireDone(tab, /** @type {any} */ ({ addEventListener: (/** @type {string} */ type, /** @type {any} */ fn) => { on[type] = fn; } }), () => {}, () => {});
  const click = async (/** @type {string} */ action) => {
    const has = /** @type {Record<string, string>} */ ({ 'data-done': action });
    on.click({ target: { closest: (/** @type {string} */ sel) => { const name = sel.slice(1, -1); return name in has ? { getAttribute: () => has[name] } : null; } } });
    await settled();
  };
  const tick = (/** @type {string} */ name, /** @type {boolean} */ checked) => on.change({ target: { checked, hasAttribute: (/** @type {string} */ a) => a === name, getAttribute: () => null, closest: () => null } });
  return { tab, click, tick };
}
const worktree = (/** @type {string} */ id) => ({ worktree: { repo: '/r', path: `/${id}`, branch: 'worker/x', base: 'main' } });
/** @param {any} tab @param {string} said */
async function says(tab, said) {
  tab.agent = { state: said, at: ++clock, unread: false, source: 'hooks', kind: 'claude' };
  emit(EVENTS.agent, tab);
  await settled();
}
/** @param {any} tab @param {string} [ends] */
async function turn(tab, ends = 'done') {
  tab.agentTurns++;
  await says(tab, 'working');
  await says(tab, ends);
}
const close = (/** @type {any[]} */ ...tabs) => { for (const tab of tabs) { state.tabs.delete(tab.id); emit(EVENTS.tabClosed, tab); } };
/** An agent in the main folder and its worker in a worktree, which reported. @param {string} id */
async function pair(id) {
  git[`/${id}w`] = branch();
  const starter = open(id).tab;
  const worker = open(`${id}w`, { ...worktree(`${id}w`), worker: { parent: id, agent: 'claude', job: 'Tests', state: 'working', started: true, turnOpen: true, report: null, question: null } }).tab;
  await says(starter, 'working');
  await says(worker, 'working');
  worker.worker.state = 'done';
  worker.worker.report = 'Done.';
  await says(worker, 'done');
  return { starter, worker };
}

test("a worker's card asks nothing while its starter still works, and asks once the starter's turn ends", async () => {
  const { starter, worker } = await pair('s1');
  assert.doesNotMatch(workerDoneHtml(worker), QUESTION);
  assert.doesNotMatch(workerDoneHtml(worker), /<button/);
  assert.match(workerDoneHtml(worker), /Claude is still working/);
  assert.equal(needsCount(), 0);
  await says(starter, 'done');
  assert.match(workerDoneHtml(worker), QUESTION);
  assert.equal(needsCount(), 1);
  close(worker, starter);
});

test('a starter that waits for the user holds the card too; the answer and what it leads to come first', async () => {
  const { starter, worker } = await pair('s2');
  await says(starter, 'needs-input');
  assert.doesNotMatch(workerDoneHtml(worker), QUESTION);
  await says(starter, 'working');
  git['/s2w'] = branch({ head: 'h2', commits: 2 });
  await says(starter, 'done');
  assert.match(workerDoneHtml(worker), /2 commits/);
  assert.match(workerDoneHtml(worker), QUESTION);
  close(worker, starter);
});

test('a starter just told of the report has not begun its turn yet: no card in between', async () => {
  const { starter, worker } = await pair('s3');
  await says(starter, 'idle');
  tellStarter(starter, 'Your worker reports.');
  assert.doesNotMatch(workerDoneHtml(worker), QUESTION);
  // It doesn't go on with it: the card comes after all.
  await quiet();
  assert.match(workerDoneHtml(worker), QUESTION);
  close(worker, starter);
});

test("a starter's later turn that changes the worker's branch brings a folded card back", async () => {
  const { starter, worker } = await pair('s4');
  await says(starter, 'done');
  const { click } = open('s4w', worker);
  const tab = state.tabs.get('s4w');
  await settled();
  await click('keep');
  assert.match(workerDoneHtml(tab), /resting/);
  await turn(starter);
  assert.match(workerDoneHtml(tab), /resting/, 'nothing new: it stays folded');
  git['/s4w'] = branch({ head: 'h2', commits: 2 });
  await turn(starter);
  assert.match(workerDoneHtml(tab), QUESTION);
  assert.equal(needsCount(), 1);
  close(tab, starter);
});

test('a starter closed while it works leaves the card to the worker, asking', async () => {
  const { starter, worker } = await pair('s5');
  close(starter);
  await settled();
  assert.match(doneHtml(worker), QUESTION);
  assert.equal(needsCount(), 1);
  close(worker);
});

test('an agent whose own workers are still at it is not done: its card waits for them', async () => {
  git['/o1'] = branch();
  const { tab } = open('o1', worktree('o1'));
  const worker = open('o1w', { worker: { parent: 'o1', agent: 'codex', job: 'Tests', state: 'working', started: true, turnOpen: true } }).tab;
  await turn(tab);
  assert.match(doneHtml(tab), /Waiting for 1 worker/);
  assert.doesNotMatch(doneHtml(tab), QUESTION);
  assert.equal(needsCount(), 0);
  worker.worker.state = 'done';
  emit(EVENTS.workers, tab);
  await settled();
  assert.match(doneHtml(tab), QUESTION);
  assert.equal(needsCount(), 1);
  close(worker, tab);
});

for (const ends of ['idle', 'error', 'exited']) {
  test(`work left by a turn that ended with no word of success (${ends}) is asked about too`, async () => {
    git['/e1'] = branch();
    const { tab } = open('e1', worktree('e1'));
    await turn(tab, ends);
    assert.match(doneHtml(tab), QUESTION);
    assert.ok(tab.worktree.ask?.open);
    close(tab);
  });
}

test('a worker that stopped without a report has its card', async () => {
  git['/e2w'] = branch();
  const starter = open('e2').tab;
  await says(starter, 'done');
  const worker = open('e2w', { ...worktree('e2w'), worker: { parent: 'e2', agent: 'claude', job: 'Tests', state: 'working', started: false, turnOpen: false } }).tab;
  await turn(worker, 'error');
  await quiet();
  assert.equal(worker.worker.state, 'stopped');
  assert.match(workerDoneHtml(worker), QUESTION);
  assert.ok(worker.worktree.ask?.open);
  close(worker, starter);
});

test('git that cannot say what the branch holds is asked again, then the card says so', async () => {
  git['/g1'] = 'index.lock exists';
  const { tab, click } = open('g1', worktree('g1'));
  await turn(tab);
  for (let i = 0; i < LOOKS_AGAIN; i++) {
    assert.equal(doneHtml(tab), '');
    mock.timers.tick(LOOK_AGAIN_MS);
    await settled();
  }
  assert.match(doneHtml(tab), /index\.lock exists/);
  git['/g1'] = branch();
  await click('look-again');
  assert.match(doneHtml(tab), QUESTION);
  close(tab);
});

test('files changed after a merge offer the commit; those left out of it do not', async () => {
  git['/m1'] = branch({ commits: 0, uncommitted: 1, editedAt: 50 });
  const { tab } = open('m1', worktree('m1'));
  tab.worktree.merged = { commit: 'c', base: 'main', commits: 1, head: 'h1', at: 100 };
  await turn(tab);
  assert.match(doneHtml(tab), /Merged into main/);
  git['/m1'] = branch({ commits: 0, uncommitted: 1, editedAt: 150 });
  await turn(tab);
  assert.match(doneHtml(tab), /to commit it/);
  assert.doesNotMatch(doneHtml(tab), /Merged into main/);
  close(tab);
});

test('files changed after an open pull request offer the commit; after a merged one, the ways are back', async () => {
  forgetGitHub();
  pull = { number: 7, url: 'https://example.invalid/7', state: 'OPEN', base: 'main' };
  git['/p1'] = branch({ uncommitted: 2, editedAt: 5 });
  const { tab } = open('p1', worktree('p1'));
  await turn(tab);
  assert.match(doneHtml(tab), /Pull request #7/);
  assert.match(doneHtml(tab), /Ask Claude to commit it/);
  pull = { ...pull, state: 'MERGED' };
  await turn(tab);
  assert.match(doneHtml(tab), QUESTION);
  pull = null;
  close(tab);
});

test('commits pushed after a request was merged have the ways back, also after a restart', async () => {
  forgetGitHub();
  pull = { number: 8, url: 'https://example.invalid/8', state: 'MERGED', base: 'main' };
  git['/p2'] = branch();
  const { tab } = open('p2', worktree('p2'));
  await turn(tab);
  assert.match(doneHtml(tab), /Pull request #8/);
  git['/p2'] = branch({ head: 'h2', commits: 2 });
  const again = open('p2', { worktree: JSON.parse(JSON.stringify(tab.worktree)) }).tab;
  await turn(again);
  assert.match(doneHtml(again), QUESTION);
  pull = null;
  forgetGitHub();
  close(again);
});

test('a file deleted after a merge offers the commit', async () => {
  git['/m2'] = branch({ commits: 0, uncommitted: 1, editedAt: 0 });
  const { tab } = open('m2', worktree('m2'));
  tab.worktree.merged = { commit: 'c', base: 'main', commits: 1, head: 'h1', at: 100, left: 1 };
  await turn(tab);
  assert.match(doneHtml(tab), /Merged into main/, 'left out of the merge: known');
  git['/m2'] = branch({ commits: 0, uncommitted: 2, editedAt: 0 });
  await turn(tab);
  assert.match(doneHtml(tab), /to commit it/);
  close(tab);
});

test('the steps after a merge refused over uncommitted changes stay as Git is opened, and go with the next try', async () => {
  git['/u1'] = branch();
  const { tab, click } = open('u1', worktree('u1'));
  await turn(tab);
  uncommitted = true;
  await click('go');
  assert.match(doneHtml(tab), /cv-stop/);
  await click('open-repo');
  assert.match(doneHtml(tab), /cv-stop/, 'still there to follow');
  uncommitted = false;
  await click('go');
  assert.doesNotMatch(doneHtml(tab), /cv-stop/);
  close(tab);
});

test('Stash and merge asks for the same merge again, stashing what was in its way', async () => {
  git['/u2'] = branch();
  const { tab, click } = open('u2', worktree('u2'));
  await turn(tab);
  uncommitted = true;
  mergesAsked.length = 0;
  await click('go');
  uncommitted = false;
  await click('stash-merge');
  assert.deepEqual(mergesAsked.map(m => [m.into, m.stash]), [['main', false], ['main', true]]);
  assert.doesNotMatch(doneHtml(tab), /cv-stop/);
  close(tab);
});

test('Commit and merge asks for the same merge again, committing what was in its way', async () => {
  git['/u3'] = branch();
  const { tab, click } = open('u3', worktree('u3'));
  await turn(tab);
  uncommitted = true;
  mergesAsked.length = 0;
  await click('go');
  uncommitted = false;
  await click('commit-merge');
  assert.deepEqual(mergesAsked.map(m => [m.into, m.stash, m.commit ?? null]), [['main', false, null], ['main', false, 'Changes before merging worker/x']]);
  assert.doesNotMatch(doneHtml(tab), /cv-stop/);
  close(tab);
});

/** A card whose base moved on after it was drawn, with Merge pressed. @param {string} id @param {object} [extra] */
async function movedOn(id, extra = {}) {
  git[`/${id}`] = branch();
  const { tab, click, tick } = open(id, worktree(id));
  await turn(tab);
  git[`/${id}`] = branch({ behind: 2, ...extra });
  mergesAsked.length = 0;
  updatesAsked.length = 0;
  await click('go');
  return { tab, click, tick };
}

test('Merge asks first when the base has moved on: Update only updates, and Merge then merges', async () => {
  const { tab, click } = await movedOn('b1');
  assert.equal(mergesAsked.length, 0);
  assert.match(doneHtml(tab), /main has 2 new commits/);
  assert.match(doneHtml(tab), /data-done="update-first"/);
  git['/b1'] = branch();
  await click('update-first');
  assert.deepEqual([updatesAsked, mergesAsked], [['main'], []]);
  assert.doesNotMatch(doneHtml(tab), /update-first/);
  await click('go');
  assert.deepEqual([updatesAsked, mergesAsked.map(m => m.into)], [['main'], ['main']]);
  close(tab);
});

test('a base that moved on can be merged into as it is', async () => {
  const { tab, click } = await movedOn('b2');
  await click('merge-as-is');
  assert.deepEqual([updatesAsked, mergesAsked.map(m => m.into)], [[], ['main']]);
  close(tab);
});

test('an update that conflicts merges nothing', async () => {
  const { tab, click } = await movedOn('b3');
  conflicting = true;
  await click('update-first');
  conflicting = false;
  assert.deepEqual([updatesAsked, mergesAsked], [['main'], []]);
  close(tab);
});

test('Always update the branch first is kept in Settings, and does nothing else by itself', async () => {
  const { tab, tick } = await movedOn('b6');
  // Beside Update, in its row.
  assert.match(doneHtml(tab), /data-done-always>[^<]*<\/label><button[^>]*update-first/);
  tick('data-done-always', true);
  await settled();
  assert.equal(state.settings.agents.updateBeforeMerge, true);
  assert.match(doneHtml(tab), /data-done-always checked>/);
  assert.deepEqual([updatesAsked, mergesAsked], [[], []]);
  tick('data-done-always', false);
  assert.equal(state.settings.agents.updateBeforeMerge, false);
  close(tab);
});

test('with it on, Merge updates the branch and merges without asking; a conflict or a failure merges nothing', async () => {
  state.settings.agents.updateBeforeMerge = true;
  const { tab } = await movedOn('b7');
  assert.deepEqual([updatesAsked, mergesAsked.map(m => m.into)], [['main'], ['main']]);
  assert.doesNotMatch(doneHtml(tab), /update-first/);
  close(tab);
  conflicting = true;
  close((await movedOn('b8')).tab);
  conflicting = false;
  assert.deepEqual([updatesAsked, mergesAsked], [['main'], []]);
  updateFails = 'index.lock exists';
  const failed = await movedOn('b9');
  updateFails = '';
  assert.deepEqual([updatesAsked, mergesAsked], [['main'], []]);
  assert.match(doneHtml(failed.tab), /index\.lock exists/);
  close(failed.tab);
  state.settings.agents.updateBeforeMerge = false;
});

test('with it on, a base that conflicts by now goes to the agent, and git that cannot say updates before it merges', async () => {
  state.settings.agents.updateBeforeMerge = true;
  conflicting = true;
  close((await movedOn('c1', { conflicts: ['a.txt'] })).tab);
  conflicting = false;
  assert.deepEqual([updatesAsked, mergesAsked], [['main'], []]);
  git['/c2'] = branch();
  const { tab, click } = open('c2', worktree('c2'));
  await turn(tab);
  git['/c2'] = 'index.lock exists';
  updatesAsked.length = 0;
  await click('go');
  assert.deepEqual([updatesAsked, mergesAsked.map(m => m.into)], [['main'], ['main']]);
  close(tab);
  state.settings.agents.updateBeforeMerge = false;
});

test('a rebase, which updates the branch itself, does not ask, nor does a base that conflicts by now', async () => {
  state.settings.agents.mergeKind = 'rebase';
  const rebased = await movedOn('b4');
  state.settings.agents.mergeKind = 'merge';
  assert.equal(mergesAsked.length, 1);
  close(rebased.tab);
  const { tab } = await movedOn('b5', { conflicts: ['a.txt'] });
  assert.equal(mergesAsked.length, 0);
  assert.doesNotMatch(doneHtml(tab), /update-first/);
  assert.match(doneHtml(tab), /would conflict with main/);
  close(tab);
});

/** Git fails until the card says so. @param {any} tab */
async function lost(tab) {
  git[`/${tab.id}`] = 'index.lock exists';
  await turn(tab);
  for (let i = 0; i < LOOKS_AGAIN; i++) {
    mock.timers.tick(LOOK_AGAIN_MS);
    await settled();
  }
  assert.match(doneHtml(tab), /index\.lock exists/);
}

test('git that fails after a merge is said too', async () => {
  const { tab } = open('m3', worktree('m3'));
  tab.worktree.merged = { commit: 'c', base: 'main', commits: 1, head: 'h1', at: 100, left: 0 };
  await lost(tab);
  close(tab);
});

test('Keep working on a card git failed stays folded as git recovers, until a later turn', async () => {
  const { tab, click } = open('g2', worktree('g2'));
  await lost(tab);
  git['/g2'] = branch();
  await click('keep');
  assert.match(doneHtml(tab), /resting/);
  git['/g2'] = branch({ head: 'h2', commits: 2 });
  await turn(tab);
  assert.match(doneHtml(tab), QUESTION);
  close(tab);
  const other = open('g3', worktree('g3'));
  await lost(other.tab);
  await other.click('keep');
  git['/g3'] = branch();
  await turn(other.tab);
  assert.match(doneHtml(other.tab), QUESTION, 'what a later turn left is asked about');
  close(other.tab);
});

test('work an agent left as it crashed, with no last word from it, is asked about', async () => {
  git['/e3'] = branch();
  const { tab } = open('e3', worktree('e3'));
  tab.agentTurns++;
  await says(tab, 'working');
  tab.agent = null;
  emit(EVENTS.agent, tab);
  await settled();
  assert.ok(tab.worktree.ask?.open);
  close(tab);
});
