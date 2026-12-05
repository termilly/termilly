// A finished row in the notification center (js/inboxpanel.js): a terminal's goes to its terminal, no dialog; a team
// run's opens the run on its Summary, its own window redrawn too when the run has one (js/teamrunwindows.js).
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/inboxrows.js js/inboxpanel.js js/teaminbox.js js/teamrunwindows.js js/teamrun.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

let app;
let failed = false;
const RUN = 'r1';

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

/** The active terminal's name. */
const activeName = () => app.eval(async t => (await t.import('panes.js')).focusedTab()?.name ?? null);

/** Makes a terminal active, by name. @param {string} name */
const activate = name => app.eval(async (t, name) => {
  const { state } = await t.import('store.js');
  const { arriveAt } = await t.import('arrived.js');
  arriveAt([...state.tabs.values()].find(tab => tab.name === name));
}, name);

/** The finished terminal's row's main button, as a selector. */
const finishedRow = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  return `.inbox-feed .inbox-row[data-pane="${[...state.tabs.values()].find(x => x.name === 'ends').id}"] .inbox-item`;
});

/** Whether the run's own window shows its Summary now. */
const windowOnSummary = () => app.eval(t => {
  const page = t.$$('.team-page').find(p => p.ownerDocument.body.classList.contains('detached-window'));
  return page ? page.querySelector('.tm-main').classList.contains('tm-summary-mode') : null;
});

before(async () => {
  app = await startApp({ name: 'inbox-finished' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { state, GROUPS, emit, EVENTS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
    const { newTab } = await t.import('panes.js');
    [...state.tabs.values()][0].name = 'other';
    newTab({ name: 'ends' });
    const ends = [...state.tabs.values()].find(tab => tab.name === 'ends');
    ends.agent = { at: Date.now(), state: 'done', message: 'All **done** here' };
    emit(EVENTS.agent, ends);
    emit(EVENTS.tab, ends);
  });
  await app.click('#inbox-button');
});

after(async () => { await app?.stop({ failed }); });

step('a finished row goes to its terminal, no dialog', async () => {
  await activate('other');
  await app.click(await finishedRow());
  await until(async () => (await activeName()) === 'ends', 'the finished terminal is active');
  assert.equal(await app.eval(t => t.$$('.dialog').length), 0, 'no dialog opens');
});

step('a run\'s finished row redraws its own window on the Summary', async () => {
  await app.eval(async (t, id) => {
    const { state } = await t.import('store.js');
    t.fromHost('team:run', { run: {
      id, teamId: 'quick', name: 'Done run', goal: 'Get it done', folder: '', baseBranch: 'main', teamBranch: 'team/done', check: '',
      state: 'running', started: '2026-12-04T10:00:00Z', cost: 1, workspace: state.activeId, showTerminals: false,
      team: { id: 'quick', name: 'Quick fix', costLimit: 15, members: [] }, todo: null, alsoTodo: [],
      tasks: [{ number: 1, title: 'Work', state: 'landed', commit: 'c19a0021ff', rounds: 1, member: null, changes: { files: 1, added: 2, removed: 0 } }],
      members: [{ id: 'b1', role: 'builder', name: 'Builder', agent: 'claude', cost: 1, state: 'done', pane: null }],
      inbox: [], messages: [], pending: [], planNote: '', planLeftOut: [], planQuestions: [],
      summary: { met: true, text: 'All done', tasks: [{ number: 1, says: 'Done.' }], noticed: [], total: { files: 1, added: 2, removed: 0 },
        merge: { ok: true, why: '' }, at: '2026-12-04T10:30:00Z' },
      finish: null,
    } });
    (await t.import('teamrunwindows.js')).openRunWindow(id);
  }, RUN);
  await until(async () => (await windowOnSummary()) === true, 'the window opens on its Summary');
  // The user picks Map there.
  await app.eval(async (t, id) => {
    (await t.import('teamrunview.js')).viewOf(id).mode = 'map';
    const { emit, EVENTS } = await t.import('store.js');
    emit(EVENTS.teams);
  }, RUN);
  await until(async () => (await windowOnSummary()) === false, 'the window shows Map');
  await app.click(`.inbox-feed [data-team-act="summary"][data-team-run="${RUN}"]`);
  await until(async () => (await windowOnSummary()) === true, 'the window is on its Summary again');
});

step('on its Summary a run shows no Map, Line or Summary switch; on Map it does, and its Summary goes back', async () => {
  /** The run window's switch: each view's name, the one shown marked with *; or a click on the one named. */
  const views = (/** @type {string} */ click = '') => app.eval((t, name) => {
    const page = t.$$('.team-page').find(p => p.ownerDocument.body.classList.contains('detached-window'));
    const buttons = [...page.querySelectorAll('.tm-switch button')];
    buttons.find(b => b.textContent === name)?.click();
    return buttons.map(b => `${b.textContent}${b.classList.contains('on') ? '*' : ''}`);
  }, click);
  assert.deepEqual(await views(), []);
  await app.eval(async (t, id) => {
    (await t.import('teamrunview.js')).viewOf(id).mode = 'map';
    const { emit, EVENTS } = await t.import('store.js');
    emit(EVENTS.teams);
  }, RUN);
  await until(async () => (await windowOnSummary()) === false, 'the window shows Map');
  assert.deepEqual(await views(), ['Map*', 'Line', 'Summary']);
  await views('Summary');
  await until(async () => (await windowOnSummary()) === true, 'Summary picked, the window shows it');
  assert.deepEqual(await views(), [], 'and the switch is gone');
});
