// A team run's changes come often (each member's cost and state from its hooks). They must not take the keys from what
// the user is doing elsewhere, nor redraw what the mouse is on: a To do task being edited keeps its caret and text, and
// the workspace rows keep their elements. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/todopanel.js js/teamstate.js js/sidebar.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

let app;
let failed = false;
/** How many changes of the run come in. */
const CHANGES = 10;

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

/**
 * The host saying a run in the active workspace changed, its cost now this.
 * @param {number} cost
 * @param {object[]} [inbox] what the run asks
 */
const runChanged = (cost, inbox = []) => app.eval(async (t, cost, inbox) => {
  const { state } = await t.import('store.js');
  t.fromHost('team:run', { run: {
    id: 'r1', teamId: 'quick', name: 'Busy run', goal: 'Keep busy', folder: '', baseBranch: 'main', teamBranch: 'team/busy', check: '',
    state: 'running', started: '2026-12-04T10:00:00Z', cost, workspace: state.activeId, showTerminals: false,
    team: { id: 'quick', name: 'Quick fix', costLimit: 15, members: [] }, todo: null, alsoTodo: [],
    tasks: [{ number: 1, title: 'Work', state: 'working', commit: null, rounds: 0, member: 'b1', changes: null }],
    members: [{ id: 'b1', role: 'builder', name: 'Builder', agent: 'claude', cost, state: 'working', pane: null }],
    inbox, messages: [], pending: [], planNote: '', planLeftOut: [], planQuestions: [], summary: null, finish: null,
  } });
}, cost, inbox);

before(async () => {
  app = await startApp({ name: 'team-churn' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
  await runChanged(0.1);
});

after(async () => { await app?.stop({ failed }); });

step('a To do task being edited keeps its caret and what was typed while a run changes', async () => {
  await app.eval(async t => {
    const todo = await t.import('todo.js');
    todo.addTasks(todo.listInFront(), [{ text: 'Edit me' }]);
    (await t.import('todopanel.js')).toggleTodo();
  });
  await app.waitFor('.todo-panel [data-task]');
  await app.eval(t => t.$('.todo-panel [data-task]').dispatchEvent(new globalThis.MouseEvent('dblclick', { bubbles: true })));
  await app.waitFor('.td-title');
  await app.eval(t => {
    const field = t.$('.td-title');
    field.focus();
    field.value = 'Edit me more';
    field.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
  });
  for (let i = 1; i <= CHANGES; i++) await runChanged(0.1 + i);
  await until(() => app.eval(async (t, n) => (await t.import('teamstate.js')).teams.runs[0]?.cost > n, CHANGES), 'the changes came in');
  const now = await app.eval(t => ({ focused: globalThis.document.activeElement?.className ?? '', value: t.$('.td-title')?.value ?? null }));
  assert.equal(now.value, 'Edit me more', 'what was typed stays');
  assert.match(now.focused, /td-title/, 'the caret stays in it');
});

step('the workspace rows keep their elements while a run changes', async () => {
  await app.eval(t => {
    globalThis.churn = [];
    new globalThis.MutationObserver(records => {
      for (const r of records) {
        for (const n of r.removedNodes) if (n.nodeType === 1) globalThis.churn.push(`${r.target.className} -${n.className || n.nodeName}`);
      }
    }).observe(t.$('#ws-list'), { childList: true, subtree: true });
  });
  for (let i = 1; i <= CHANGES; i++) await runChanged(20 + i);
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.deepEqual(await app.eval(() => globalThis.churn), []);
});

step('a member\'s finished turn sends no notification or phone alert; what it asks does', async () => {
  const sent = () => app.eval(() => globalThis.alertsSent);
  await app.eval(async t => {
    const { state, emit, EVENTS } = await t.import('store.js');
    const { newTab } = await t.import('panes.js');
    newTab({ name: 'member' });
    const tab = [...state.tabs.values()].find(x => x.name === 'member');
    tab.team = { run: 'r1', member: 'b1' };
    globalThis.alertsSent = [];
    const real = globalThis.external.sendMessage.bind(globalThis.external);
    globalThis.external.sendMessage = text => {
      const { type } = JSON.parse(text);
      if (type === 'notify' || type === 'phone:alert') globalThis.alertsSent.push(type);
      real(text);
    };
    globalThis.memberSays = agent => {
      tab.agent = { at: Date.now(), ...agent };
      emit(EVENTS.agent, tab);
      emit(EVENTS.tab, tab);
    };
  });
  await app.eval(() => globalThis.memberSays({ state: 'done', message: 'Turn over', unread: true }));
  assert.deepEqual(await sent(), []);
  await app.eval(() => globalThis.memberSays({ state: 'needs-input', tool: 'Bash', target: 'rm -rf build' }));
  await until(async () => (await sent()).includes('phone:alert'), 'what it asks goes to the phone');
});

step('a run whose goal looks done is done, not needing you: alerted as finished, its row unread until the run is finished', async () => {
  const goal = { id: 'g1', kind: 'goal', forYou: true, answer: null, text: 'The goal looks met', from: 'orchestrator', task: null,
    at: new Date().toISOString(), choices: [], recommended: null };
  await app.eval(() => {
    globalThis.phoneAlerts = [];
    const real = globalThis.external.sendMessage.bind(globalThis.external);
    globalThis.external.sendMessage = text => {
      const m = JSON.parse(text);
      if (m.type === 'phone:alert') globalThis.phoneAlerts.push({ title: m.title, state: m.state });
      real(text);
    };
  });
  await runChanged(60, [goal]);
  await app.eval((t, item) => t.fromHost('team:needsYou', { run: 'r1', runName: 'Busy run', item }), goal);
  await until(() => app.eval(() => globalThis.phoneAlerts.length > 0), 'the phone is told');
  assert.deepEqual(await app.eval(() => globalThis.phoneAlerts), [{ title: 'Busy run: finished', state: 'done' }]);
  const row = () => app.eval(async t => (await t.import('inbox.js')).allNotes().notes.find(n => n.key === 'team:r1:g1') ?? null);
  const counts = () => app.eval(async t => {
    const { teams, asksOf } = await t.import('teamstate.js');
    const run = teams.runs.find(r => r.id === 'r1');
    return { asks: asksOf(run).length, sidebarAsks: t.$$('.run-row.asks').length, chip: t.$$('.tm-chip-needs').length };
  });
  await until(row, 'the Done row');
  assert.equal((await row()).status, 'done');
  assert.deepEqual(await counts(), { asks: 0, sidebarAsks: 0, chip: 0 });
  await app.eval(async t => (await t.import('inbox.js')).markOpened('team:r1:g1'));
  assert.equal((await row()).seen, false, 'opened, it stays unread while the run waits to be finished');
  await app.eval(async t => (await t.import('inbox.js')).clear(null));
  assert.ok(await row(), 'Clear all leaves it while the run waits to be finished');
  await runChanged(61, [{ ...goal, answer: 'Finished' }]);
  await until(async () => (await row())?.seen, 'finished, it is read');
});
