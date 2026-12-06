// The new ways into a team run, each reaching the plan to approve: a Markdown file (its text read when the run starts and
// added to the goal under its path), a saved goal (saved from the start page, found again in the + menu's submenu, listed
// in Settings > Teams). The Add menu, the start page, the Save goal popover, the submenu and Settings are shot in both themes.
// The members are the fake agents of teams.e2e.mjs. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamstart*.js js/teamrunmenu.js js/savedgoals*.js js/settings/teams.js src/Termilly.App/Teams/*.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { noTour, clickText, until } from './gitsteps.mjs';
import { menuSteps, START_FILE, MENU_ROW } from './startmenus.mjs';

const PAGE = '.team-page';
const PLAN = `${PAGE} button`;
const PLAN_WORDS = 'Approve the plan';
/** How long the plan may take to come, and how often it is looked for (ms): one driver call may last 35 s, so it is polled. */
const PLAN_WAIT_MS = 90000;
const POLL_MS = 500;
const TEAM = 'build-review';
const GOAL_NAME = 'Short goal';
const GOAL_WORDS = 'Keep the changes short';
/** How long a popover's fade takes to finish before it is shot (ms). */
const FADE_MS = 500;

let repo;
let app;
let failed = false;
const { rightClickText, startPage } = menuSteps(() => app);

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

/** Shoots whatever is open in each theme (the app is left dark). @param {string} name */
async function shootBoth(name) {
  for (const theme of ['dark', 'light']) {
    await app.eval((t, value) => { t.$('html').dataset.theme = value; }, theme);
    await new Promise(resolve => setTimeout(resolve, FADE_MS));
    await app.screenshot(`${name}-${theme}`);
  }
  await app.eval(t => { t.$('html').dataset.theme = 'dark'; });
}

/** Picks the team and the folder on the start page, and presses Start. */
async function startRun() {
  await app.eval((t, team) => {
    const pick = t.$('.team-page select.tm-team-pick');
    pick.value = team;
    pick.dispatchEvent(new Event('change', { bubbles: true }));
  }, TEAM);
  await app.type(`${PAGE} [data-tm-field="folder"]`, repo.path);
  await app.click(`${PAGE} .tm-start-button`);
}

/** The newest run's goal, as the page has it. */
const lastGoal = () => app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1)?.goal ?? '');

/** Waits for the plan page to show, with its button to approve. */
async function planShown() {
  const end = Date.now() + PLAN_WAIT_MS;
  while (Date.now() < end) {
    if (await app.eval((t, sel, words) => t.$$(sel).some(e => e.textContent.includes(words)), PLAN, PLAN_WORDS)) return;
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
  }
  const seen = await app.eval(t => ({ toasts: t.$$('.toast').map(e => e.textContent), note: t.$('.tm-note')?.textContent ?? null, page: !!t.$('.tm-start') }));
  throw new Error(`No plan to approve after ${PLAN_WAIT_MS} ms: ${JSON.stringify(seen)}`);
}

/** The states of the newest run's tasks, as the page has them. */
const lastTasks = () => app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1)?.tasks.map(x => x.state) ?? []);

/** Approves the plan and waits for the run to go on: a task leaves 'planned'. */
async function approveAndAdvance() {
  await clickText(app, PLAN, PLAN_WORDS);
  await until(async () => (await lastTasks()).some(state => state !== 'planned'), 'the run advancing after the approval');
}

/** Opens the + menu's Start a team run submenu. */
async function openSubmenu() {
  await app.click('#new-button');
  await app.waitFor('#profile-menu .new-kind');
  await app.click('#profile-menu [data-new-kind="agents"]');
  await app.click('#profile-menu [data-new="teamRun"]');
  await app.waitFor('.popover.context-menu .menu-row');
}

before(async () => {
  repo = await makeRepo({ files: { 'docs/plan.md': '# Plan\n\nDo it.\n' } });
  app = await startApp({ name: 'team-start-ways', folder: repo.path });
  await app.waitFor('.pane .xterm');
  await noTour(app);
  await app.eval(async (t, path) => { (await t.import('notepad.js')).openInNotepad(path, () => {}); }, `${repo.path}/docs/plan.md`);
  await app.waitFor('.np-tabs [data-page]', { text: 'plan.md' });
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('a Markdown file started from the Notepad menu reaches the plan and, approved, goes on, its text in the goal under its path', async () => {
  await rightClickText('.np-tabs [data-page]', 'plan.md');
  await app.waitFor(MENU_ROW);
  await clickText(app, MENU_ROW, START_FILE);
  await app.waitFor(`${PAGE} .tm-start`);
  assert.equal((await startPage()).draft.files.length, 1);
  await app.waitFor(`${PAGE} .tm-goal-chip`);
  await shootBoth('start-file');
  await app.click(`${PAGE} [data-tm-start="add"]`);
  await app.waitFor('.popover.menu .menu-item, .popover .menu-row');
  await shootBoth('add-menu');
  await app.eval(async t => { (await t.import('popups.js')).closeAll(); });
  await startRun();
  await planShown();
  const goal = await lastGoal();
  assert.ok(goal.includes('plan.md'), `the path is not in the goal: ${goal}`);
  assert.ok(goal.includes('Do it.'), `the file's text is not in the goal: ${goal}`);
  assert.equal(await app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1).name), 'Plan', 'a run with nothing written is named by its file');
  await app.screenshot('plan-from-file');
  await approveAndAdvance();
});

step('a goal saved from the start page is in Settings, in the submenu, and started from there it reaches the plan and goes on when approved', async () => {
  await openSubmenu();
  await clickText(app, '.popover.context-menu .menu-row', 'Write a goal');
  await app.waitFor(`${PAGE} .tm-start`);
  await app.type(`${PAGE} .tm-goal-box`, GOAL_WORDS);
  await app.click(`${PAGE} [data-tm-start="save"]`);
  await app.waitFor('.tm-save-pop [data-save-name]');
  await shootBoth('save-goal');
  await app.type('.tm-save-pop [data-save-name]', GOAL_NAME);
  await app.click('.tm-save-pop [data-save="save"]');
  await app.waitFor('.toast', { text: `Saved “${GOAL_NAME}”` });
  await app.click(`${PAGE} [data-tm-start="editTeams"]`);
  await app.waitFor('.set-teams');
  await app.waitFor('.set-teams .tm-saved', { text: GOAL_NAME });
  await shootBoth('settings-saved-goals');
  await app.eval(async t => (await t.import('settings.js')).toggleSettings());
  await openSubmenu();
  await app.waitFor('.popover.context-menu .menu-row', { text: GOAL_NAME });
  await shootBoth('plus-submenu');
  await clickText(app, '.popover.context-menu .menu-row', GOAL_NAME);
  await app.waitFor(`${PAGE} .tm-start`);
  await until(() => app.eval((t, words) => t.$('.team-page .tm-goal-box')?.value.includes(words), GOAL_WORDS), 'the saved words on the page');
  await startRun();
  await planShown();
  assert.ok((await lastGoal()).includes(GOAL_WORDS));
  await app.screenshot('plan-from-saved');
  await approveAndAdvance();
});
