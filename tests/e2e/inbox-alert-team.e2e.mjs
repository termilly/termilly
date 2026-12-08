// What a team run tells while the notification center is closed (the regular agents' part is inbox-alert.e2e.mjs). In
// Minimal each kind peeks out of the edge tab, with the run's page closed or open: a plan, a question, a task to accept,
// a failed task, a finished run, a task the team accepted on its own. A task you accepted only adds a dot. A question
// told again peeks again, a finished run doesn't replace a question's balloon, and no notice shows beside a balloon. In
// Normal a finished run doesn't flash the button, nor open the center with its Open switch on. The runs are made up and
// given to the page as the host would send them. Balloons are screenshotted light and dark, over a terminal and over a
// run's page. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/inboxalert.js js/inboxballoon.js js/teamalerts.js js/teamevents.js js/inbox.js css/inbox.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** Long enough for a notice or a flash that would come to have come. */
const SETTLE_MS = 500;
/** What a task is in each kind of ask, and the run's state then. */
const KINDS = Object.freeze({
  plan: { task: 'planned', run: 'plan-ready' },
  question: { task: 'blocked', run: 'running' },
  land: { task: 'approved', run: 'running' },
  failed: { task: 'failed', run: 'running' },
  goal: { task: 'landed', run: 'running' },
});

let app;
let failed = false;
let runs = 0;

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

const settle = () => new Promise(resolve => setTimeout(resolve, SETTLE_MS));

const setLayout = layout => app.eval(async (t, layout) => {
  const prefs = await t.import('preferences.js');
  prefs.updateSettings('interface', { layout, minimalButtons: 'dock' });
}, layout);

/** The edge tab's peek: its text, empty while it doesn't show. */
const peek = () => app.eval(t => (t.$('.inbox-edge').hidden || t.$('.inbox-peek').hidden ? '' : t.$('.inbox-peek').textContent));

/** Puts the balloon showing now away, as its 5 seconds would. */
async function dismiss() {
  await setLayout('normal');
  await until(() => app.eval(t => t.$('.inbox-edge').hidden), 'the tab goes in Normal');
  await setLayout('minimal');
}

const task = (number, title, state) => ({ number, title, details: '', role: 'builder', after: [], state, member: 'b1', folder: null,
  branch: null, commit: null, summary: null, findings: null, answers: [], rounds: 0, changes: null });

/** A made-up run with nothing to tell yet, with an id of its own so that everything it says is new. */
const newRun = (taskState = 'working', state = 'running') => {
  const id = `balloon${++runs}`;
  return { id, teamId: 'quick', name: `Run ${runs}`, goal: 'Try balloons', folder: '', baseBranch: 'main', teamBranch: `team/${id}`,
    landingFolder: '', check: '', state, started: new Date().toISOString(), cost: 0, showTerminals: false,
    team: { id: 'quick', name: 'Quick fix', costLimit: 15, buildersAtOnce: 1, sleepAfterMinutes: 30, members: [],
      asks: { plan: true, land: true, goal: true } },
    todo: null, alsoTodo: [], tasks: [task(1, `Work ${runs}`, taskState)],
    members: [{ id: 'b1', role: 'builder', agent: 'claude', model: '', name: 'Builder', pane: null, session: null, task: 1,
      state: 'working', doing: '', shown: false, cost: 0 }],
    inbox: [], messages: [], pending: [], planNote: '', planLeftOut: [], planQuestions: [], summary: null, finish: null };
};

const ask = (run, kind) => ({ id: `${kind}-${run.id}`, kind, task: kind === 'plan' || kind === 'goal' ? null : 1, from: 'b1',
  text: `The ${kind} of ${run.name}`, choices: [], recommended: null, at: new Date().toISOString(), forYou: true, answer: null });

/** A run asking something of one kind, and the ask. @param {keyof typeof KINDS} kind */
const asking = kind => {
  const run = newRun(KINDS[kind].task, KINDS[kind].run);
  const item = ask(run, kind);
  run.inbox = [item];
  // The host sets the summary before it asks about the goal, and the page and the center draw more with it.
  if (kind === 'goal') {
    run.summary = { met: true, text: item.text, tasks: [{ number: 1, says: 'Done' }], noticed: [],
      total: { files: 1, added: 2, removed: 0 }, merge: { ok: true, why: '' }, at: item.at };
  }
  return { run, item };
};

/** A run with one task accepted and another still going, so the accepted one has a row of its own. @param {boolean} byItself */
const accepted = byItself => {
  const run = newRun('landed');
  run.tasks[0].acceptedByItself = byItself;
  run.tasks.push(task(2, 'More work', 'working'));
  run.messages = [{ from: 'termilly', to: 'b1', kind: 'landed', task: 1, text: `#1 ${run.tasks[0].title}`, at: new Date().toISOString() }];
  return run;
};

/** A run before it had its news, for opening its page first: nothing asked, nothing accepted. */
const newQuiet = run => ({ ...run, state: 'running', summary: null, inbox: [], messages: [],tasks: run.tasks.map(t => ({ ...t, state: 'working' })) });

/** The host saying a run changed. */
const send = run => app.eval(async (t, run) => {
  const { state } = await t.import('store.js');
  t.fromHost('team:run', { run: { ...run, workspace: state.activeId } });
}, run);

/** The host telling of an ask, which it does before it sends the run. */
const tell = (run, item, again = false) => app.eval((t, m) => t.fromHost('team:needsYou', m), { run: run.id, runName: run.name, item, again });

const rowKey = (run, item) => `team:${run.id}:${item.id}`;
/** Waits until the center has a run's history row. */
const row = key => until(() => app.eval(async (t, key) => (await t.import('inbox.js')).allNotes().notes.some(n => n.key === key), key), `the row ${key}`);

/** Shows a run's page, or leaves it for the terminals. */
async function runPage(run) {
  await app.eval(async (t, id) => {
    const { emit, EVENTS } = await t.import('store.js');
    emit(EVENTS.openRun, id);
  }, run.id);
  await app.waitFor('.team-page:not([hidden])');
}
const leavePage = async () => {
  await app.key('.team-page', 'Escape');
  await app.waitFor('.team-page:not([hidden])', { gone: true });
};

/** Whether a notice with this text is up. */
const noticed = text => app.eval((t, text) => t.$$('.toast').some(el => el.textContent.includes(text)), text);

/** Whether the balloon is what's drawn where it is, not hidden under a page. */
const onTop = () => app.eval(t => {
  const el = t.$('.inbox-peek');
  const box = el.getBoundingClientRect();
  return el.contains(globalThis.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
});

/** The balloon as it is, in both themes. @param {string} name */
async function shots(name) {
  for (const theme of ['light', 'dark']) {
    await app.eval(async (t, theme) => {
      const { GROUPS } = await t.import('store.js');
      (await t.import('preferences.js')).updateSettings(GROUPS.interface, { theme });
      await new Promise(resolve => setTimeout(resolve, 500));
    }, theme);
    await app.screenshot(`${name}-${theme}`);
  }
}

/**
 * Each kind of news, as the run that has it and what its balloon says.
 * @type {[string, () => { run: ReturnType<typeof newRun>, says: string }][]}
 */
const NEWS = [
  ...Object.keys(KINDS).map(kind => /** @type {[string, () => any]} */ ([kind, () => {
    const { run, item } = asking(/** @type {keyof typeof KINDS} */ (kind));
    return { run, says: item.text };
  }])),
  ['task the team accepted', () => {
    const run = accepted(true);
    return { run, says: `Accepted: #1 ${run.tasks[0].title}` };
  }],
];

before(async () => {
  app = await startApp({ name: 'inbox-alert-team' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
    // The host's teams first: coming later, they would take the made-up runs away.
    (await t.import('teamstate.js')).loadTeams();
  });
  await until(() => app.eval(async t => (await t.import('teamstate.js')).teams.loaded), 'the teams are in');
  await app.eval(t => t.fromHost('windowState', { maximized: false, minimized: false, active: true }));
});

after(async () => { await app?.stop({ failed }); });

step('in Normal, a finished run doesn\'t flash the center\'s button', async () => {
  await setLayout('normal');
  await app.eval(t => {
    globalThis.inboxFlashed = false;
    new globalThis.MutationObserver(() => { if (t.$('#inbox-button > .pane-arrived')) globalThis.inboxFlashed = true; })
      .observe(t.$('#inbox-button'), { childList: true });
  });
  const { run, item } = asking('goal');
  await send(run);
  await row(rowKey(run, item));
  await settle();
  assert.equal(await app.eval(() => globalThis.inboxFlashed), false);
});

step('with the center\'s Open switch on, a finished run doesn\'t open the center', async () => {
  await app.click('#inbox-button');
  await app.click('[data-inbox="autoOpen"]');
  await app.waitFor('[data-inbox="autoOpen"][aria-pressed="true"]');
  await app.click('[data-inbox="close"]');
  const { run, item } = asking('goal');
  await send(run);
  await row(rowKey(run, item));
  await settle();
  assert.equal(await app.eval(async t => (await t.import('inboxpanel.js')).inboxShown()), false);
  await app.click('#inbox-button');
  await app.click('[data-inbox="autoOpen"]');
  await app.waitFor('[data-inbox="autoOpen"][aria-pressed="false"]');
  await app.click('[data-inbox="close"]');
});

for (const [kind, news] of NEWS) {
  step(`in Minimal, a ${kind} peeks out with the run's page closed`, async () => {
    await dismiss();
    const { run, says } = news();
    await send(run);
    await until(async () => (await peek()).includes(says), 'it peeks out');
  });

  step(`in Minimal, a ${kind} peeks out with the run's page open`, async () => {
    await dismiss();
    const { run, says } = news();
    await send(newQuiet(run));
    await runPage(run);
    await send(run);
    await until(async () => (await peek()).includes(says), 'it peeks out');
    assert.equal(await onTop(), true, 'over the page');
    await leavePage();
  });
}

step('a task you accepted only adds a dot', async () => {
  await dismiss();
  const count = () => app.eval(t => (t.$('.inbox-edge').hidden ? 0 : Number(t.$('.inbox-edge-count').textContent)));
  const before = await count();
  const run = accepted(false);
  await send(run);
  await row(`team:${run.id}:landed:1`);
  assert.equal(await count(), before + 1, 'one more dot');
  assert.equal(await peek(), '');
});

step('a question told again shows its balloon again', async () => {
  await dismiss();
  const { run, item } = asking('question');
  await send(run);
  await until(async () => (await peek()).includes(item.text), 'it peeks out');
  await dismiss();
  assert.equal(await peek(), '', 'put away');
  await tell(run, item, true);
  await until(async () => (await peek()).includes(item.text), 'it peeks out again');
});

step('a finished run doesn\'t replace a question\'s balloon', async () => {
  await dismiss();
  const question = asking('question');
  await send(question.run);
  await until(async () => (await peek()).includes(question.item.text), 'the question peeks out');
  const goal = asking('goal');
  await send(goal.run);
  await row(rowKey(goal.run, goal.item));
  assert.match(await peek(), new RegExp(question.item.text));
});

step('in front, no notice shows beside the balloon', async () => {
  // A finished run's notice follows the setting for finished agents: off, it would be missing for that reason alone.
  await app.eval(async t => {
    (await t.import('preferences.js')).updateSettings('notifications', { done: true });
    t.fromHost('windowState', { maximized: false, minimized: false, active: true });
  });
  // Without a balloon (Normal) the same news does give a notice, so its absence below means something.
  await setLayout('normal');
  for (const kind of /** @type {const} */ (['question', 'goal'])) {
    const { run, item } = asking(kind);
    await tell(run, item);
    await send(run);
    await until(() => noticed(item.text), `a notice for the ${kind}`);
  }
  for (const kind of /** @type {const} */ (['question', 'goal'])) {
    await dismiss();
    const { run, item } = asking(kind);
    await tell(run, item);
    await send(run);
    await until(async () => (await peek()).includes(item.text), 'it peeks out');
    await settle();
    assert.equal(await noticed(item.text), false, kind);
  }
  // A notice held back in Minimal is still given when the balloon is another's.
  await dismiss();
  const question = asking('question');
  await send(question.run);
  await until(async () => (await peek()).includes(question.item.text), 'the question peeks out');
  const goal = asking('goal');
  await tell(goal.run, goal.item);
  await send(goal.run);
  await until(() => noticed(goal.item.text), 'a notice for the finished run');
  assert.match(await peek(), new RegExp(question.item.text), 'the question keeps the balloon');
});

step('a click on a finished run\'s balloon opens the center at its row, left on Errors before', async () => {
  await app.click('#inbox-button');
  await app.click('[data-inbox-tab="errors"]');
  await app.click('[data-inbox="close"]');
  await dismiss();
  const { run, item } = asking('goal');
  await send(run);
  await until(async () => (await peek()).includes(item.text), 'it peeks out');
  await app.click('.inbox-peek');
  await app.waitFor('#inbox.inbox-panel:not([hidden])');
  await until(() => app.eval((t, key) => {
    const found = t.$$('#inbox [data-key]').find(el => el.dataset.key === key);
    if (!found) return false;
    const box = found.getBoundingClientRect();
    // What's drawn there, so a row scrolled out of the center's list doesn't count.
    return box.height > 0 && found.contains(globalThis.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }, rowKey(run, item)), 'its row is in view');
  await app.click('[data-inbox="close"]');
});

step('a balloon over a terminal and over a run\'s page, light and dark', async () => {
  await dismiss();
  await send(asking('question').run);
  await until(async () => (await peek()) !== '', 'it peeks out');
  await shots('balloon-terminal');
  await dismiss();
  const { run } = asking('question');
  await send(newQuiet(run));
  await runPage(run);
  await send(run);
  await until(async () => (await peek()) !== '', 'it peeks out');
  await shots('balloon-run-page');
  await leavePage();
});
