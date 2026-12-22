// Tests for what Implement's window starts (src/Termilly.Desktop/wwwroot/js/implementjobs.js): a worktree for each task, as
// many at once as asked for, one that can't start, one that waits for its time, and several as one team run.
// Run with: node --test tests/js/implementjobs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostAnswers, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { findTask, setStatus, updateTask } = await import(`${js}todo.js`);
const { teams } = await import(`${js}teamstate.js`);
const { startJob, startWaiting, dontStart, waitOf } = await import(`${js}implementjobs.js`);
const { implementing } = await import(`${js}todoactions.js`);
const { setupIn, fitSetup } = await import(`${js}implementsetup.js`);

const REF = { kind: 'workspace', id: 'A' };
const FOLDER = 'D:/a';
const HOUR_MS = 3_600_000;
let refuses = '';
/** What happens while git makes a worktree. */
let meanwhile = () => {};
hostAnswers({
  'worktree:create': m => (meanwhile(), refuses ? { type: 'worktree:created', ok: false, message: refuses } : { type: 'worktree:created', ok: true, path: `D:/a.worktrees/${m.branch}`, branch: m.branch }),
  'gitview:snapshot': () => ({ data: null }),
  'team:start': () => ({ type: 'team:started', run: 'run1', error: null }),
});
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };
const setup = (...ids) => {
  refuses = '';
  meanwhile = () => {};
  sentToHost.length = 0;
  const profiles = [{ id: 'cl', name: 'Claude Code', icon: 'claude', startCommand: 'claude' }];
  const tasks = ids.map(id => ({ id, text: `Task ${id}`, created: 1 }));
  Object.assign(state, { profiles, defaultProfile: 'cl', workspaces: [{ id: 'A', name: 'A', color: 0, cwd: FOLDER, tasks }], activeId: 'A', tabs: new Map([['x', { id: 'x' }]]) });
  state.todo = { list: REF, lists: {}, open: false };
  Object.assign(teams, { loaded: true, runs: [], list: [] });
};
/** Out of sight, so nothing opens a terminal. */
const jobOf = (ids, more = {}, job = {}) => ({
  ref: REF, items: ids.map(id => ({ task: id, branch: `feature/${id}`, state: 'waiting' })), together: false, parts: [], note: '', gets: null, folder: FOLDER, root: FOLDER, startAt: null,
  setup: { ...setupIn(fitSetup({}, { agents: ['claude'], reviewers: [], teams: [] })), run: 'silent', allow: 'all', ...more }, ...job,
});
const sent = type => sentToHost.filter(m => m.type === type);

test('a task gets a worktree from the branch picked, and its agent works there', async () => {
  setup('a');
  assert.equal(await startJob(jobOf(['a'], { base: 'develop', tree: true })), '');
  await settle();
  assert.deepEqual(sent('worktree:create').map(m => [m.folder, m.branch, m.base]), [[FOLDER, 'feature/a', 'develop']]);
  assert.deepEqual(sent('schedule:run').map(m => m.cwd), ['D:/a.worktrees/feature/a']);
  assert.equal(findTask('a').task.status, 'progress');
});

test('without a worktree the agent works in the list’s folder', async () => {
  setup('a');
  await startJob(jobOf(['a'], { tree: false }));
  await settle();
  assert.deepEqual([sent('worktree:create').length, sent('schedule:run')[0].cwd], [0, FOLDER]);
});

test('as many go at once as asked for; the next starts when one is through', async () => {
  setup('a', 'b', 'c');
  await startJob(jobOf(['a', 'b', 'c'], { tree: true, atOnce: 2 }));
  await settle();
  assert.deepEqual(sent('worktree:create').map(m => m.branch), ['feature/a', 'feature/b']);
  assert.deepEqual([waitOf('a'), waitOf('c').held], [null, false]);
  setStatus(REF, 'a', 'review');
  await settle();
  assert.deepEqual(sent('worktree:create').map(m => m.branch), ['feature/a', 'feature/b', 'feature/c']);
  assert.equal(waitOf('c'), null);
});

test('when git makes no worktree, nothing starts, the reason comes back and nothing is left waiting', async () => {
  setup('a');
  refuses = 'A branch named feature/a already exists';
  assert.equal(await startJob(jobOf(['a'], { tree: true })), refuses);
  assert.deepEqual([sent('schedule:run').length, state.todo.jobs, waitOf('a')], [0, [], null]);
});

test('one for later waits, says when, and starts when told to', async () => {
  setup('a', 'b');
  assert.equal(await startJob(jobOf(['a', 'b'], { tree: false }, { startAt: Date.now() + HOUR_MS })), '');
  await settle();
  assert.equal(sent('schedule:run').length, 0);
  assert.match(waitOf('a').text, /^Starts at \d\d:\d\d$/);
  assert.deepEqual([waitOf('a').held, waitOf('a').others], [true, 1]);
  dontStart('b');
  assert.equal(waitOf('b'), null);
  startWaiting('a');
  await settle();
  assert.equal(sent('schedule:run').length, 1);
});

test('several as one job are one team run, with every task in it', async () => {
  setup('a', 'b');
  assert.equal(await startJob(jobOf(['a', 'b'], { tree: true, as: 'one' }, { together: true })), '');
  await settle();
  const [run] = sent('team:start');
  assert.equal(sent('team:start').length, 1);
  assert.deepEqual([run.todoTask, run.alsoTasks], ['a', ['b']]);
  assert.match(run.goal, /Task a[\s\S]*Task b/);
  assert.equal(run.branch, 'feature/a');
});

test('a task being started counts as taken, so it cannot start twice', async () => {
  setup('a');
  const first = startJob(jobOf(['a'], { tree: true }));
  assert.equal(implementing(findTask('a').task), true, 'while git makes the worktree');
  assert.notEqual(await startJob(jobOf(['a'], { tree: true })), '');
  await first;
  await settle();
  assert.equal(sent('schedule:run').length, 1);
});

test('a limit that runs out while others start lets no more start', async () => {
  setup('a', 'b', 'c');
  meanwhile = () => { if (sent('worktree:create').length === 2) state.todo.jobs[0].paused = 'its 5 turns are used up'; };
  await startJob(jobOf(['a', 'b', 'c'], { tree: true, atOnce: 3 }));
  await settle();
  assert.deepEqual(state.todo.jobs[0].items.map(item => item.state), ['going', 'waiting', 'waiting']);
  assert.equal(sent('schedule:run').length, 1);
  startWaiting('b');
  await settle();
  assert.deepEqual(sent('worktree:create').map(m => m.branch), ['feature/a', 'feature/b', 'feature/c'], 'b goes on in the worktree it has');
  assert.equal(sent('schedule:run').length, 3);
});

test('a limit already used up starts nothing and says so', async () => {
  setup('a');
  const spent = jobOf(['a'], { tree: true, limits: { minutes: 5 } }, { startAt: null });
  meanwhile = () => { state.todo.jobs[0].startedAt = Date.now() - HOUR_MS; };
  assert.equal(await startJob(spent), 'its 5 minutes are up');
  await settle();
  assert.equal(sent('schedule:run').length, 0);
});

test('a step that moved is still the one started; one that is gone starts nothing', async () => {
  setup('a');
  updateTask(REF, 'a', { details: '[ ] New first\n[ ] The step' });
  const step = { items: [{ task: 'a', line: 0, step: 'The step', branch: 'feature/s', state: 'waiting' }] };
  assert.equal(await startJob(jobOf([], { tree: false }, step)), '');
  await settle();
  assert.match(sent('schedule:run')[0].input + sent('schedule:run')[0].command, /The step/);
  setup('a');
  updateTask(REF, 'a', { details: '[ ] Another' });
  assert.equal(await startJob(jobOf([], { tree: true }, { items: [{ ...step.items[0], state: 'waiting' }] })), 'That step isn’t there any more');
  assert.equal(sent('worktree:create').length, 0);
});

test('a team on a step holds its task', async () => {
  setup('a');
  updateTask(REF, 'a', { details: '[ ] The step' });
  await startJob(jobOf([], { tree: true, split: 'auto' }, { items: [{ task: 'a', line: 0, step: 'The step', branch: 'feature/s', state: 'waiting' }] }));
  assert.equal(sent('team:start')[0].todoTask, undefined);
  assert.equal(implementing(findTask('a').task), true);
});

test('what was picked for a silent run goes before the setting for all of them', async () => {
  setup('a');
  state.todo.allowAll = true;
  await startJob(jobOf(['a'], { tree: false, allow: 'edits', by: { agent: 'codex', model: '', effort: '' } }));
  await settle();
  assert.doesNotMatch(sent('schedule:run')[0].command, /dangerously/);
});
