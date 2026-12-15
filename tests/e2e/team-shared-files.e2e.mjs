// Two tasks of a team run's plan that change the same file: the box above the tasks, Ask to split it, and the line the
// host's answer puts in its place. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamshared.js js/teamplan.js js/teamplanact.js css/teamplan.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

let app;
let failed = false;
const RUN = 'rs1';
const PLAN = 'p1';
const FILE = 'js/menu.js';
const FIELD = `.team-page [data-tm-text="${PLAN}"]`;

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

/** The run as the host sends it, with what was chosen about its shared file. @param {string | null} choice @param {number[]} after what its second task waits for */
const sendRun = (choice, after) => app.eval(async (t, { id, plan, file, choice, after }) => {
  const { state } = await t.import('store.js');
  const task = (/** @type {number} */ number, /** @type {number[]} */ waits) => ({ number, title: `Task ${number}`, details: '', doneWhen: '', files: [file], role: 'builder', after: waits, state: 'planned', commit: null, rounds: 0, member: null, changes: null });
  t.fromHost('team:run', { run: {
    id, teamId: 'full', name: 'Menu export', goal: 'Menu export', folder: '', baseBranch: 'main', teamBranch: 'team/menu', check: '',
    state: 'plan-ready', started: '2026-12-15T10:00:00Z', cost: 0, workspace: state.activeId, showTerminals: false,
    team: { id: 'full', name: 'Full team', costLimit: 0, buildersAtOnce: 2, members: [] }, todo: null, alsoTodo: [],
    tasks: [task(1, []), task(2, after)],
    members: [{ id: 'orchestrator', role: 'orchestrator', name: 'Orchestrator', agent: 'claude', cost: 0, state: 'waiting', pane: null }],
    inbox: [{ id: plan, kind: 'plan', task: null, from: 'orchestrator', text: 'The plan', choices: [], recommended: null, at: '2026-12-15T10:05:00Z', forYou: true, answer: null }],
    messages: [], pending: [], planNote: '', planLeftOut: [], planQuestions: [], planShared: [{ tasks: [1, 2], files: [file], written: [file], choice, settled: choice === 'inOrder' }], summary: null, finish: null,
  } });
}, { id: RUN, plan: PLAN, file: FILE, choice, after });

before(async () => {
  app = await startApp({ name: 'team-shared-files' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
  await sendRun(null, []);
  await app.eval(async (t, id) => (await t.import('teampage.js')).openRun(id), RUN);
});

after(async () => { await app?.stop({ failed }); });

step('the box stands above the tasks, with the file marked in both', async () => {
  await app.waitFor('.team-page .tm-shared', { text: '#1 and #2 both change' });
  const seen = await app.eval(t => ({
    above: t.$('.team-page .tm-shared').getBoundingClientRect().bottom <= t.$('.team-page .tm-ptask').getBoundingClientRect().top,
    marks: t.$$('.team-page .tm-pfiles mark').length,
  }));
  assert.deepEqual(seen, { above: true, marks: 2 });
  await app.screenshot('shared-file');
});

step('Ask to split it writes in the plan\'s field, where it stays when the run changes', async () => {
  await app.click('.team-page [data-tm="splitShared"]');
  const typed = () => app.eval((t, field) => t.$(field).value, FIELD);
  assert.equal(await typed(), `Split the work so #1 and #2 don’t both change ${FILE}.`);
  await sendRun('asIs', []);
  await app.waitFor('.team-page .tm-shared-chosen', { text: 'run side by side' });
  assert.equal(await typed(), `Split the work so #1 and #2 don’t both change ${FILE}.`);
});

step('put in order, the box is a line with Undo and the second task waits', async () => {
  await sendRun('inOrder', [1]);
  await app.waitFor('.team-page .tm-shared-chosen', { text: '#2 waits for #1' });
  const seen = await app.eval(t => ({ after: t.$$('.team-page .tm-pafter').at(-1).textContent, boxes: t.$$('.team-page .tm-shared').length, marks: t.$$('.team-page .tm-pfiles mark').length }));
  assert.deepEqual(seen, { after: 'after #1', boxes: 0, marks: 0 });
});
