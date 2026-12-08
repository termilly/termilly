// A team run's page while it builds (research/mockups/team-building): two tasks side by side, the review of a neighbour's
// task as a bracket, Tasks folded and dragged, a terminal shown and hidden with Tasks folding and opening by itself,
// Activity opened with a Show, and Show the plan and back. The members are fake agents (fakes/teammember.mjs) held at
// their builds and reviews until a step lets them go on. Screenshotted light and dark, Normal and Minimal.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamrun.js js/teamrunparts.js js/teamtasks.js js/teamfolds.js js/teamresize.js js/teamsizes.js js/teamactivitylines.js js/teamgoalrow.js js/teamplan.js js/teamviews.js js/teammap.js css/teams.css css/teammap.css css/teamtasks.css tests/e2e/fakes/teammember.mjs tests/e2e/xkeys.py
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const PAGE = '.team-page';
const WAIT = { timeoutMs: 60000 };
/** The goal's second part: more than one line, so Activity has a Show for it. */
const MORE = 'Each file has a line of its own, written by its own builder.';
/** How far Tasks' edge is dragged up, in px. */
const DRAG_PX = 60;
/** The mouse and keys pressed for real (harness press) are there only on Linux. */
const REAL_INPUT = process.platform === 'linux';
let app;
let repo;
let held;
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

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
/** Lets a held member go on. @param {string} name */
const release = name => writeFile(path.join(held, name), '');
/** The run as the page has it. */
const theRun = () => app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1) ?? null);
/** The texts of the page's elements. @param {string} selector */
const texts = selector => app.eval((t, s) => t.$$(`.team-page ${s}`).map(el => el.textContent.replace(/\s+/g, ' ').trim()), selector);
/** Whether a heading's part is open. @param {string} head */
const isOpen = head => app.eval((t, s) => t.$(`.team-page ${s}`).getAttribute('aria-expanded') === 'true', head);
const tasksHeight = () => app.eval(t => t.$('.team-page .tm-tasks').offsetHeight);
/** @param {'Normal' | 'Minimal'} layout @param {'light' | 'dark'} theme */
const look = (layout, theme) => app.eval(async (t, layout, theme) => {
  const { GROUPS } = await t.import('store.js');
  (await t.import('preferences.js')).updateSettings(GROUPS.interface, { layout: layout.toLowerCase(), theme });
  await new Promise(resolve => setTimeout(resolve, 700));
}, layout, theme);

/** The page as it is, in both layouts and themes; left in Normal and dark. @param {string} name */
async function shots(name) {
  for (const layout of ['Minimal', 'Normal']) {
    for (const theme of ['light', 'dark']) {
      await look(layout, theme);
      await app.screenshot(`${name}-${layout.toLowerCase()}-${theme}`);
    }
  }
}

/** Drags the pointer from an element's middle by `dy` pixels, as a mouse would. @param {string} selector @param {number} dy */
async function drag(selector, dy) {
  // Where the page is on the screen: a pointer put somewhere says where that is in the page.
  const probe = { x: 400, y: 400 };
  await app.eval(t => {
    const doc = t.$('.team-page').ownerDocument;
    doc.addEventListener('pointermove', e => { doc.pointerAt = { x: e.clientX, y: e.clientY }; });
  });
  await app.press(`move:${probe.x - 5},${probe.y}`, `move:${probe.x},${probe.y}`);
  const from = await app.eval((t, s) => {
    const box = t.$(s).getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, at: t.$('.team-page').ownerDocument.pointerAt };
  }, selector);
  assert.ok(from.at, 'the page did not see the pointer');
  const x = Math.round(probe.x + from.x - from.at.x), y = Math.round(probe.y + from.y - from.at.y);
  await app.press(`move:${x},${y}`, 'down:mouse', `move:${x},${y + Math.round(dy / 2)}`, `move:${x},${y + dy}`, 'up:mouse');
}

before(async () => {
  repo = await mkdtemp(path.join(tmpdir(), 'termilly-team-building-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  await writeFile(path.join(repo, 'readme.md'), 'hi\n');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  held = path.join(repo, '.git', 'held');
  await mkdir(held);
  app = await startApp({ name: 'team-building' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
  await app.eval(async (t, start) => {
    const { state, emit, EVENTS } = await t.import('store.js');
    const run = await (await t.import('teamstate.js')).startRun({ ...start, workspace: state.activeId });
    emit(EVENTS.openRun, run);
  }, { teamId: 'build-review', goal: `Two files\n\n${MORE}\nHold in ${held}.`, folder: repo });
  await app.waitFor(`${PAGE} .tm-plan`, WAIT);
  await app.eval(t => t.$$('.team-page button').find(b => b.textContent.trim() === 'Approve the plan').click());
});

after(async () => {
  await app?.stop({ failed });
  if (!repo) return;
  await rm(repo, { recursive: true, force: true }).catch(() => {});
  await rm(`${repo}.worktrees`, { recursive: true, force: true }).catch(() => {});
});

step('two tasks are built side by side: a row each, with who has it, and no terminal area', async () => {
  await until(async () => (await theRun()).tasks.filter(t => t.state === 'working').length === 2, 'both tasks are not being built');
  await until(async () => (await texts('.tm-trow.now .tm-twords')).length === 2, 'both rows do not stand out');
  assert.deepEqual((await texts('.tm-twords')).sort(), ['Builder 1 · building', 'Builder 2 · building']);
  assert.deepEqual(await texts('.tm-tasks-count'), ['0 of 2 accepted']);
  assert.equal(await app.eval(t => t.$('.team-page .tm-terms').hidden), true);
  assert.equal(await isOpen('.tm-act-head'), false);
  assert.equal((await texts('.tm-goal-text')).length, 1);
  await shots('building');
});

step('Tasks folds to one line with what is worked on, and opens again', async () => {
  await app.click(`${PAGE} .tm-tasks-head`);
  await until(async () => (await texts('.tm-trow')).length === 0, 'Tasks did not fold');
  const [line] = await texts('.tm-tasks-now');
  assert.ok(line.includes('#1 Write task one') && line.includes('#2 Write task two'), line);
  await app.screenshot('tasks-folded');
  await app.click(`${PAGE} .tm-tasks-head`);
  await until(async () => (await texts('.tm-trow')).length === 2, 'Tasks did not open');
});

step('the ring of a focused heading is drawn inside it, where nothing clips it', async () => {
  if (!REAL_INPUT) return;
  for (const head of ['.tm-tasks-head', '.tm-act-head']) {
    await app.eval((t, s) => t.$(s).focus(), `${PAGE} .tm-edge-tasks-top`);
    await app.press('Tab');
    const ring = await app.eval((t, s) => {
      const el = t.$(s);
      el.focus();
      return el.ownerDocument.defaultView.getComputedStyle(el).outlineOffset;
    }, `${PAGE} ${head}`);
    assert.equal(ring, '-2px', head);
  }
});

step('Tasks is dragged taller by its top edge, keeps that height, and a double-click gives it the usual one back', async () => {
  if (!REAL_INPUT) return;
  const usual = await tasksHeight();
  await drag(`${PAGE} .tm-edge-tasks-top`, -DRAG_PX);
  await until(async () => Math.abs((await tasksHeight()) - usual - DRAG_PX) <= 4, `Tasks was not dragged from ${usual}`);
  const dragged = await tasksHeight();
  await app.click(`${PAGE} .tm-tasks-head`);
  await app.click(`${PAGE} .tm-tasks-head`);
  assert.equal(await tasksHeight(), dragged);
  await app.screenshot('tasks-resized');
  await app.eval(t => t.$('.team-page .tm-edge-tasks-top').dispatchEvent(new globalThis.MouseEvent('dblclick', { bubbles: true })));
  assert.equal(await tasksHeight(), usual);
});

step('showing a terminal folds Tasks by itself, hiding it opens them again', async () => {
  await app.click(`${PAGE} .tm-canvas button.tm-node`);
  await app.waitFor(`${PAGE} .tm-terms .pane .xterm`);
  await until(async () => !(await isOpen('.tm-tasks-head')), 'Tasks did not fold');
  await shots('terminal');
  await app.click(`${PAGE} .tm-canvas button.tm-node`);
  await app.waitFor(`${PAGE} .tm-terms .pane`, { gone: true });
  await until(() => isOpen('.tm-tasks-head'), 'Tasks did not open again');
});

step('Tasks opened while a terminal shows stays your choice, and its edge is next to the terminal', async () => {
  await app.click(`${PAGE} .tm-canvas button.tm-node`);
  await app.waitFor(`${PAGE} .tm-terms .pane .xterm`);
  await app.click(`${PAGE} .tm-tasks-head`);
  await until(() => isOpen('.tm-tasks-head'), 'Tasks did not open');
  assert.deepEqual(await app.eval(t => ['.tm-edge-tasks-top', '.tm-edge-tasks-low'].map(s => t.$(`.team-page ${s}`).hidden)), [true, false]);
  const before = await tasksHeight();
  if (REAL_INPUT) {
    await drag(`${PAGE} .tm-edge-tasks-low`, DRAG_PX);
    await until(async () => (await tasksHeight()) > before, `Tasks was not dragged from ${before}`);
  }
  await app.screenshot('tasks-and-terminal');
  await app.eval(t => t.$('.team-page .tm-edge-tasks-low').dispatchEvent(new globalThis.MouseEvent('dblclick', { bubbles: true })));
  await app.click(`${PAGE} .tm-tasks-head`);
  await app.click(`${PAGE} .tm-canvas button.tm-node`);
  await app.waitFor(`${PAGE} .tm-terms .pane`, { gone: true });
  assert.equal(await isOpen('.tm-tasks-head'), false, 'hiding the terminal took your choice back');
  await app.click(`${PAGE} .tm-tasks-head`);
});

step('Activity opens, a long message shows whole in place, and hides again', async () => {
  assert.equal((await texts('.tm-act-newest time')).length, 1, 'folded, Activity has its newest event');
  await app.click(`${PAGE} .tm-act-head`);
  await app.waitFor(`${PAGE} .tm-acts .tm-act button.link-btn`, { text: 'Show' });
  assert.ok(!(await texts('.tm-acts'))[0].includes(MORE), 'a long message is printed whole');
  await app.eval(t => t.$$('.team-page .tm-acts .tm-act button.link-btn').find(b => b.textContent === 'Show').click());
  await app.waitFor(`${PAGE} .tm-act-full`);
  assert.ok((await texts('.tm-act-full'))[0].length > 0);
  await shots('activity');
  await app.eval(t => t.$$('.team-page .tm-acts .tm-act button.link-btn').find(b => b.textContent === 'Hide').click());
  await app.waitFor(`${PAGE} .tm-act-full`, { gone: true });
  await app.click(`${PAGE} .tm-act-head`);
});

step('Show the plan reads the plan with nothing to approve, and goes back to the Map', async () => {
  await app.click(`${PAGE} .tm-goal button`);
  await app.waitFor(`${PAGE} .tm-plan-back`, { text: 'Back to the Map' });
  const buttons = await texts('.tm-plan button');
  assert.ok(!buttons.some(b => /Approve|Abort|Send/.test(b)), `${buttons}`);
  assert.equal(await app.eval(t => t.$$('.team-page .tm-plan input').length), 0);
  await shots('read-plan');
  await app.click(`${PAGE} .tm-plan-back`);
  await app.waitFor(`${PAGE} .tm-canvas .tm-node`);
});

step('the review of the neighbour\'s task is a bracket under the two cards, with no words', async () => {
  await release('build-2');
  await until(async () => (await theRun()).members.some(m => m.role === 'reviewer' && m.task === 2 && m.state === 'working'), 'the Reviewer did not start on #2');
  await app.waitFor(`${PAGE} .tm-bracket`);
  const map = await app.eval(async t => {
    const run = (await t.import('teamstate.js')).teams.runs.at(-1);
    const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
    const card = (/** @type {{ id: string }} */ m) => box(t.$(`.team-page .tm-node[data-member="${m.id}"]`));
    const builder = card(run.members.find(m => m.id === run.tasks[1].member));
    const reviewer = card(run.members.find(m => m.role === 'reviewer'));
    const row = run.members.filter(m => m.role !== 'orchestrator').map(card).sort((a, b) => a.left - b.left);
    const bracket = t.$('.team-page .tm-bracket');
    return {
      apart: Math.abs(row.findIndex(c => c.left === builder.left) - row.findIndex(c => c.left === reviewer.left)),
      count: t.$$('.team-page .tm-bracket').length, words: bracket.textContent,
      under: box(bracket).top >= Math.max(builder.bottom, reviewer.bottom) - 1,
      above: box(bracket).bottom <= box(t.$('.team-page .tm-tasks-head')).top,
    };
  });
  assert.deepEqual(map, { apart: 1, count: 1, words: '', under: true, above: true });
  await until(async () => (await texts('.tm-twords')).includes('Reviewer · in review'), 'the row does not say who reviews');
  await shots('review');
});

step('reviewed and accepted, a task is quiet with its tick', async () => {
  await release('review-2');
  await app.waitFor(`${PAGE} .tm-accept`, { text: 'Accept #2', ...WAIT });
  await shots('ready');
  await app.eval(t => t.$$('.team-page .tm-accept button').find(b => b.textContent.trim().startsWith('Accept #2')).click());
  await app.waitFor(`${PAGE} .tm-trow.done .tm-twords`, { text: 'Accepted', ...WAIT });
  assert.deepEqual(await texts('.tm-tasks-count'), ['1 of 2 accepted']);
  await app.screenshot('accepted');
});

step('in a window of its own the page has the Map, the tasks and Activity, and Tasks resizes with the arrows', async () => {
  const away = () => app.eval(t => t.$('.team-page')?.ownerDocument.body.classList.contains('detached-window') ?? false);
  await app.click(`${PAGE} [data-tm="ownWindow"]`);
  await until(away, 'the page did not go out into its window');
  await app.waitFor(`${PAGE} .tm-trow`);
  const usual = await tasksHeight();
  await app.key(`${PAGE} .tm-edge-tasks-top`, 'ArrowUp');
  await until(async () => (await tasksHeight()) > usual, 'the arrow did not move the edge');
  await app.screenshot('own-window');
  await app.click(`${PAGE} .window-controls button[title="Back to the main window"]`);
  await until(async () => !(await away()), 'the page did not come back');
});
