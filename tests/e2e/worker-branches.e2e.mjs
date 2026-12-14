// @ts-check
// Workers in worktrees (research/mockups/worker-children): listed in a tree under their starter that folds; a worker's
// branch comes back as the done card in its starter's chat, with Merge into on the starter's branch, and the starter
// hears what the user picked; with a reviewer, the branch is reviewed before the report goes on, the notes go back to
// the worker once, and the report then says what the review found.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/workers.js js/workerreview.js js/workerrules.js js/workercards.js js/workerrows.js js/worktreedone.js js/workspaceworktrees.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until } from './gitsteps.mjs';

let app;
let repo;
let failed = false;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** start_worker, called as the starter's MCP server would; its error message when it's refused. */
const startWorker = args => app.eval(async (t, args) => {
  const { state, runningAgent } = await t.import('store.js');
  const { callApi } = await t.import('api.js');
  const from = [...state.tabs.values()].find(tab => runningAgent(tab) === 'codex' && !tab.worker)?.id;
  try {
    return await callApi('worker_start', { ...args, from });
  } catch (e) {
    return { error: e.message };
  }
}, args);

/** A worker by id: its state, rounds, what its review found, and its branch. */
const worker = id => app.eval(async (t, id) => {
  const tab = (await t.import('store.js')).state.tabs.get(id);
  return tab?.worker ? { state: tab.worker.state, rounds: tab.worker.rounds ?? 0, reviewed: tab.worker.reviewed ?? null, branch: tab.worktree?.branch ?? null, base: tab.worktree?.base ?? null } : null;
}, id);

/** The prompts the starter (the fake Codex) was sent. */
async function prompts() {
  try {
    return (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(e => e.event === 'prompt').map(e => e.text);
  } catch { return []; }
}

/** The shown workspace's list: rows (">" before a worker's), fold rows and worker lines, in order. */
const list = () => app.eval(() => [...globalThis.document.querySelectorAll('.ws-item .tab-tree :is(.tab-row, .worker-fold, .worker-line)')].map(el =>
  el.classList.contains('tab-row') ? `${el.classList.contains('worker-row') ? '> ' : ''}${el.querySelector('.name').textContent}`
    : el.classList.contains('worker-fold') ? `[${el.textContent.trim()}${el.querySelector('.worker-fold-need') ? ' !' : ''}]` : `  ${el.textContent.trim()}`));

/** A worker's card in the starter's chat: its heading, ways, the way picked and the merge's target; null when none. */
const doneCard = id => app.eval((t, id) => {
  const box = globalThis.document.querySelector(`[data-done-of="${id}"]`);
  if (!box) return null;
  return {
    from: box.querySelector('.cv-worker-from')?.textContent ?? '',
    ways: [...box.querySelectorAll('.cv-route-title')].map(w => w.textContent.trim()),
    picked: box.querySelector('.cv-route.on .cv-route-title')?.textContent.trim() ?? '',
    buttons: [...box.querySelectorAll('.cv-done-acts button')].map(b => b.textContent),
  };
}, id);

/** Picks a way on a worker's card, then presses its button. */
async function sendWay(id, title) {
  await until(() => app.eval((t, id, title) => {
    const row = [...globalThis.document.querySelectorAll(`[data-done-of="${id}"] .cv-route`)].find(r => r.querySelector('.cv-route-title')?.textContent.trim().startsWith(title));
    const radio = row?.querySelector('input');
    if (!radio || radio.disabled) return false;
    radio.click();
    return true;
  }, id, title), `the way ${title}`);
  await until(() => app.eval((t, id) => {
    const b = globalThis.document.querySelector(`[data-done-of="${id}"] .cv-done-acts button.primary`);
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }, id), 'its button');
}

before(async () => {
  repo = await makeRepo({ files: { 'a.txt': 'one\n' } });
  app = await startApp({ name: 'worker-branches', folder: repo.path, agents: { codex: { stdout: '', prompt: { lines: ['Fake Codex'], input: '› ', picks: [], timeoutMs: 600_000 } } } });
  await app.waitFor('.pane .xterm');
  await app.eval(async (t, folder) => {
    const { state, wsById, emit, EVENTS, GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    Object.assign(/** @type {any} */ (wsById(state.activeId)), { cwd: folder });
    emit(EVENTS.workspaces);
    // --open made a terminal in the repository, and it has the keyboard.
    const tab = (await t.import('panes.js')).focusedTab();
    tab.name = 'Starter';
    (await t.import('terminals.js')).typeAtPrompt(tab, 'codex');
  }, repo.path);
  await until(async () => (await app.agentCalls()).some(c => c.agent === 'codex' && c.args?.length > 1), 'Codex itself started');
  // The chat, where the cards are: the fake draws its own screen, so the starter opened in the Native view.
  await app.click('.view-btn:not([hidden])');
  await until(() => app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].some(r => r.textContent.trim().startsWith('Chat'))), 'the view menu');
  await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(r => r.textContent.trim().startsWith('Chat')).click());
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('a review needs a worktree, and a reviewer must be one that is installed', async () => {
  assert.match((await startWorker({ agent: 'claude', name: 'Look', prompt: 'x', review: 'codex' })).error, /where = worktree/);
  assert.match((await startWorker({ agent: 'claude', name: 'Look', prompt: 'x', where: 'worktree', review: 'gemini' })).error, /review is/);
  assert.match((await startWorker({ agent: 'claude', name: 'Look', prompt: 'x', where: 'worktree', branch_from: 'main' })).error, /branch_from is starter or workspace/);
});

step('a worker\'s branch comes back as the done card in its starter\'s chat; the starter hears what was picked', async () => {
  const started = await startWorker({ agent: 'claude', name: 'Plain branch', prompt: 'Commit a file.', where: 'worktree' });
  assert.equal(started.error, undefined);
  assert.equal(started.review, undefined, 'no reviewer named and none in the workspace');
  await until(async () => (await worker(started.id))?.state === 'done', 'the worker reported');
  await until(async () => (await doneCard(started.id))?.ways.length > 0, 'its card in the starter\'s chat');
  const card = await doneCard(started.id);
  assert.equal(card.from, 'Claude · Plain branch');
  assert.equal(card.ways[0], 'Merge into main', 'into the starter\'s branch');
  await app.screenshot('worker-done-card');
  await sendWay(started.id, 'Keep working on this branch');
  await until(async () => (await prompts()).some(p => /For your worker Claude \(Plain branch, terminal \w+\) the user picked: Keep working on this branch, for its branch worker\/plain-branch-/.test(p)), 'the starter was told');
});

step('workers fold under their starter, each with a line saying where it stands', async () => {
  const under = async () => { const rows = await list(); return rows.slice(rows.indexOf('Starter'), rows.indexOf('Starter') + 3); };
  assert.deepEqual(await under(), ['Starter', '[1 worker]', '> Claude · Plain branch']);
  assert.ok((await list()).includes('  Reported'), (await list()).join(' / '));
  await app.click('.worker-fold');
  await until(async () => !(await list()).includes('> Claude · Plain branch'), 'folded');
  assert.deepEqual((await under()).slice(0, 2), ['Starter', '[1 worker]']);
  await app.click('.worker-fold');
  await until(async () => (await list()).includes('> Claude · Plain branch'), 'shown again');
});

step('with the workspace\'s reviewer, the branch is reviewed, sent back once, and the report says so', async () => {
  // The workspace's menu offers it; the choice is set as that menu would.
  await app.eval(async t => {
    const { state, wsById, emit, EVENTS } = await t.import('store.js');
    Object.assign(/** @type {any} */ (wsById(state.activeId)), { reviewWorkers: 'codex' });
    emit(EVENTS.workspaces);
  });
  const started = await startWorker({ agent: 'claude', name: 'Reviewed branch', prompt: 'Commit a file.', where: 'worktree' });
  assert.equal(started.error, undefined);
  assert.equal(started.review, 'codex');
  assert.match(started.next, /once Codex has reviewed its branch/);
  // The first review finds a problem: the notes go back to the worker, which fixes them and reports again.
  await until(async () => (await worker(started.id))?.rounds === 1, 'the notes went back to the worker');
  await until(async () => (await worker(started.id))?.state === 'done', 'the fix was reviewed and passed');
  const done = await worker(started.id);
  assert.equal(done.reviewed, 'Codex found nothing to change');
  const heard = async () => (await prompts()).filter(p => p.includes('(Reviewed branch, terminal'));
  await until(async () => (await heard()).length > 0, 'the starter was woken');
  const woken = await heard();
  assert.equal(woken.length, 1, 'the starter heard only once, after the review');
  assert.match(woken[0], /reports \(Codex found nothing to change\): Fixed the review notes\./);
  await until(async () => (await doneCard(started.id))?.ways.length > 0, 'its card in the starter\'s chat');
  assert.equal((await doneCard(started.id)).from, 'Claude · Reviewed branch · Codex found nothing to change');
  assert.ok((await list()).includes('  Reviewed'), (await list()).join(' / '));
  await app.screenshot('worker-reviewed');
});

step('a worker started with review none is not reviewed, whatever the workspace says', async () => {
  const started = await startWorker({ agent: 'claude', name: 'Unreviewed', prompt: 'Commit a file.', where: 'worktree', review: 'none' });
  assert.equal(started.review, undefined);
  await until(async () => (await worker(started.id))?.state === 'done', 'the worker reported');
  assert.equal((await worker(started.id)).reviewed, null);
});

step('a worker can branch from where the workspace\'s worktrees start', async () => {
  await repo.git('branch', 'develop');
  await app.eval(async t => {
    const { state, wsById } = await t.import('store.js');
    Object.assign(/** @type {any} */ (wsById(state.activeId)), { worktreesFrom: 'develop', reviewWorkers: undefined });
  });
  const started = await startWorker({ agent: 'claude', name: 'From develop', prompt: 'Commit a file.', where: 'worktree', branch_from: 'workspace' });
  assert.equal(started.error, undefined);
  assert.equal((await worker(started.id)).base, 'develop', 'its card holds the work against develop');
});

step('a closed worker\'s card leaves its starter\'s chat', async () => {
  const id = await app.eval(async t => [...(await t.import('store.js')).state.tabs.values()].find(x => x.worker?.job === 'Plain branch')?.id);
  assert.ok(await doneCard(id), 'its card before');
  await app.eval(async (t, id) => (await t.import('panes.js')).closeTab((await t.import('store.js')).state.tabs.get(id)), id);
  await until(async () => (await doneCard(id)) === null, 'its card gone');
});

step('with its starter closed, a worker\'s card is in its own chat', async () => {
  const shows = () => app.eval(async t => {
    const { state } = await t.import('store.js');
    const reviewed = [...state.tabs.values()].find(x => x.worker?.job === 'Reviewed branch');
    return (await t.import('worktreedone.js')).doneHtml(reviewed).includes('cv-done');
  });
  assert.equal(await shows(), false, 'in the starter\'s chat while it is there');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    (await t.import('panes.js')).closeTab([...state.tabs.values()].find(x => x.name === 'Starter'));
  });
  await until(shows, 'its own chat draws it');
});
