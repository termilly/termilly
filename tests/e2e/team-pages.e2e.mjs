// A team run's pages, one after another (research/mockups/team-pages): Planning with the goal in one line, the whole goal
// and the Orchestrator's terminal opened there; the plan in short with the whole texts in boxes; a task accepted from its
// card, after its changes were looked at; then Auto accept on, the next task accepted by itself, and Undo. The members are
// fake agents (fakes/teammember.mjs). Each page is screenshotted light and dark. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamplanning.js js/teamshort.js js/teamaccept.js js/teamacceptact.js js/teamplan.js js/teamrun.js js/teamrunbar.js js/teaminbox.js js/gitdetails.js js/gitwindow.js css/teamplanning.css css/teamaccept.css css/teamplan.css src/Termilly.App/Teams/TeamEngine*.cs src/Termilly.App/Teams/TeamGit.cs tests/e2e/fakes/teammember.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const PAGE = '.team-page';
const WAIT = { timeoutMs: 60000 };
/** Enough lines that the whole goal is longer than its box. */
const LONG = 60;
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

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();

/** Clicks the button on the run's page with this text. @param {string} text @param {string} [inside] */
const press = (text, inside = PAGE) => app.eval((t, text, inside) => {
  const button = t.$$(`${inside} button`).find(b => b.getClientRects().length && b.textContent.trim().startsWith(text));
  if (!button) throw new Error(`No button "${text}" in ${inside}`);
  button.click();
}, text, inside);

/** The run as the page has it. */
const theRun = () => app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1) ?? null);
/** Whether parts of the page show. @param {string[]} selectors */
const showing = selectors => app.eval((t, all) => all.map(s => t.$$(`.team-page ${s}`).some(el => el.getClientRects().length > 0)), selectors);

/** The page as it is, in both themes. @param {string} name */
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

before(async () => {
  repo = await mkdtemp(path.join(tmpdir(), 'termilly-team-pages-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  await writeFile(path.join(repo, 'readme.md'), 'hi\n');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  app = await startApp({ name: 'team-pages' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
  const goal = `Two files\n\n## Why\nEach has **a line** of its own. Plan once ${repo}/.git/plan-now exists\n\n${'- one more line of the goal\n'.repeat(LONG)}`;
  await app.eval(async (t, start) => {
    const { state, emit, EVENTS } = await t.import('store.js');
    const run = await (await t.import('teamstate.js')).startRun({ ...start, workspace: state.activeId });
    emit(EVENTS.openRun, run);
  }, { teamId: 'build-review', goal, folder: repo });
});

after(async () => {
  await app?.stop({ failed });
  if (!repo) return;
  await rm(repo, { recursive: true, force: true }).catch(() => {});
  await rm(`${repo}.worktrees`, { recursive: true, force: true }).catch(() => {});
});

step('while it plans the page is only the spinner, what the Orchestrator does and two links', async () => {
  await app.waitFor(`${PAGE} .tm-wait-spin`, WAIT);
  await until(async () => (await theRun()).goalLine === 'Two files, each with a line of its own', 'the Orchestrator did not say the goal');
  assert.ok(!(await app.text(`${PAGE} .tm-wait`)).includes('Two files'), 'the goal shows while it plans');
  assert.deepEqual(await showing(['.tm-wait-spin', '.tm-terms', '.tm-activity', '.tm-line', '.tm-canvas', '.tm-now']), [true, false, false, false, false, false]);
  await shots('planning');
});

step('the whole goal opens as Markdown and scrolls in its card', async () => {
  await press('Show the whole goal');
  await app.waitFor(`${PAGE} .tm-wait-goal h2`, { text: 'Why' });
  const scrolls = await app.eval(t => {
    const card = t.$('.team-page .tm-wait-goal'), around = t.$('.team-page .tm-wait-page');
    return { card: card.scrollHeight > card.clientHeight, page: around.scrollHeight > around.clientHeight + 1 };
  });
  assert.deepEqual(scrolls, { card: true, page: false });
  await shots('planning-goal');
});

step('the Orchestrator\'s terminal fills the page under one line, and the goal closes', async () => {
  await press("Show the Orchestrator's terminal");
  await app.waitFor(`${PAGE} .tm-terms .pane .xterm`);
  assert.deepEqual(await showing(['.tm-wait-row', '.tm-terms', '.tm-wait-goal', '.tm-activity']), [true, true, false, false]);
  const share = await app.eval(t => t.$('.team-page .tm-terms').clientHeight / t.$('.team-page .tm-main').clientHeight);
  assert.ok(share > 0.8, `the terminal doesn't fill the page: ${share}`);
  await shots('planning-terminal');
});

step('in a window of its own the planning page is the same, the terminal with it, and it comes back', async () => {
  const away = () => app.eval(t => t.$('.team-page')?.ownerDocument.body.classList.contains('detached-window') ?? false);
  await app.click(`${PAGE} [data-tm="ownWindow"]`);
  await until(away, 'the page did not go out into its window');
  await app.waitFor(`${PAGE} .tm-terms .pane .xterm`);
  await press('Show the whole goal');
  await app.waitFor(`${PAGE} .tm-wait-goal h2`, { text: 'Why' });
  assert.deepEqual(await showing(['.tm-wait-spin', '.tm-terms']), [true, false]);
  await app.screenshot('planning-own-window');
  await press("Show the Orchestrator's terminal");
  await app.waitFor(`${PAGE} .tm-terms .pane .xterm`);
  await app.click(`${PAGE} .window-controls button[title="Back to the main window"]`);
  await until(async () => !(await away()), 'the page did not come back');
  await app.waitFor(`${PAGE} .tm-terms .pane .xterm`);
});

step('the plan comes in short, its whole texts in boxes that scroll, and the terminal is hidden again', async () => {
  await writeFile(path.join(repo, '.git', 'plan-now'), '');
  await app.waitFor(`${PAGE} .tm-plan .tm-fold`, WAIT);
  await until(async () => (await theRun()).members.every(m => !m.shown), 'the terminal was left shown');
  const said = await app.eval(t => t.$$('.team-page .tm-short').map(el => el.textContent));
  assert.deepEqual(said, ['Two files, each with a line of its own', 'One file, then the other. Nothing else changes.']);
  assert.deepEqual(await showing(['.tm-fold-body', '.tm-terms']), [false, false]);
  await shots('plan');
  await press('The whole goal');
  await press('The whole approach');
  await until(async () => await app.eval(t => t.$$('.team-page .tm-fold-body').length) === 2, 'both boxes open');
  const box = await app.eval(t => ({ high: t.$('.team-page .tm-fold-body').clientHeight, scrolls: t.$('.team-page .tm-fold-body').scrollHeight > t.$('.team-page .tm-fold-body').clientHeight }));
  assert.ok(box.high <= 240 && box.scrolls, JSON.stringify(box));
  await shots('plan-open');
  await press('Approve the plan');
});

step('a task that waits has its card over the Map, and View changes opens everything it changed', async () => {
  await app.waitFor(`${PAGE} .tm-accept`, { text: 'Accept #1', ...WAIT });
  const card = await app.text(`${PAGE} .tm-accept`);
  for (const words of ['Write task one', 'task 1 written', 'Built by Builder 1 in 1 commit', 'Reviewer approved', 'No check set', '1 file · +1 −0', 'task-1.txt', 'Nothing is pushed']) assert.ok(card.includes(words), `missing: ${words} in ${card}`);
  assert.equal(await app.text(`${PAGE} .tm-node.you .tm-card-doing`), 'Accept #1');
  assert.equal(await app.eval(t => t.$('.team-page .tm-bar-auto').getAttribute('aria-checked')), 'false');
  await app.eval(async t => { const { emit, EVENTS } = await t.import('store.js'); emit(EVENTS.openInbox, { teams: true }); });
  await app.waitFor('.inbox-panel .inbox-team-sub', { text: 'Reviewer approved · 1 file, +1 −0 · merges into the team branch' });
  // Beside the docked notifications the page is at its narrowest: every button of its bar still shows whole.
  const past = await app.eval(t => {
    const right = t.$('.team-page .tm-top').getBoundingClientRect().right;
    return t.$$('.team-page .tm-bar-row button').filter(b => b.getBoundingClientRect().right > right).map(b => b.textContent.trim() || b.title);
  });
  assert.deepEqual(past, [], 'buttons run past the bar');
  await shots('accept');
  await press('View changes');
  await app.waitFor('.gw-commit-subject', { text: '#1 Write task one' });
  await app.waitFor('.gw-commit-files .gw-file', { text: 'task-1.txt' });
  await app.waitFor('.git-win', { text: 'task 1, round 1' });
  await app.screenshot('changes');
  await app.eval(async t => (await t.import('gitwindow.js')).closeGitWindow());
});

step('Send back goes to the builder with what you wrote, and the task waits again', async () => {
  await press('Send back');
  await app.type(`${PAGE} .tm-acc-back input`, 'One more line');
  await press('Send', `${PAGE} .tm-acc-back`);
  await until(async () => (await theRun()).tasks[0].rounds === 1, 'the task was not sent back');
  await app.waitFor(`${PAGE} .tm-accept`, { text: 'Built by Builder 1 in 2 commits', ...WAIT });
});

step('accepted from its card; then Auto accept takes the next one in by itself', async () => {
  await press('Accept #1');
  await until(async () => (await theRun()).tasks[0].state === 'landed', 'task 1 was not accepted');
  assert.equal((await theRun()).tasks[0].acceptedByItself, false);
  await app.click(`${PAGE} .tm-bar-auto`);
  await until(async () => (await theRun()).tasks[1].state === 'landed', 'task 2 was not accepted by itself');
  assert.equal((await theRun()).tasks[1].acceptedByItself, true);
  assert.match(git('log', '--format=%s', (await theRun()).teamBranch), /#2 Write task two/);
});

step('its line has Undo, which takes the merge back out and asks you again with Auto accept off', async () => {
  // Every task is in, so the Summary comes in front: the line is over the Map.
  await until(async () => !!(await theRun()).summary, 'the summary did not come');
  await app.eval(async t => {
    const { teams } = await t.import('teamstate.js');
    const { viewOf } = await t.import('teamrunview.js');
    const { emit, EVENTS } = await t.import('store.js');
    viewOf(teams.runs.at(-1).id).mode = 'map';
    emit(EVENTS.teams);
  });
  await app.waitFor(`${PAGE} .tm-accepted`, { text: '#2 accepted by itself · approved by the Reviewer · 1 file, +1 −0' });
  await shots('accepted');
  await press('Undo', `${PAGE} .tm-accepted`);
  await app.waitFor(`${PAGE} .tm-accept`, { text: 'Accept #2', ...WAIT });
  const run = await theRun();
  assert.deepEqual([run.autoAccept, run.summary ?? null, run.tasks[1].state], [false, null, 'approved']);
  assert.doesNotMatch(git('log', '--format=%s', run.teamBranch), /#2 Write task two/);
});
