// Team roles you can change, end to end: the Builder's instructions and the house rules edited in Settings › Teams
// reach the Builder's brief, before Termilly's part; a specialist's commit outside its files is sent back before any
// review, and goes through once fixed. The members are fake agents (fakes/teammember.mjs).
// Covers: js/teamform.js js/teaminstructions.js js/teamspecialist.js src/Termilly.App/Teams/TeamBriefs.cs src/Termilly.App/Teams/TeamEngine.FileLimit.cs tests/e2e/fakes/teammember.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { manageTeams } from './startmenus.mjs';

let app;
let repo;
let failed = false;
const WAIT_MS = 60000;
const PAGE = '.team-page';
const FORM = '.set-teams';
const HOUSE = 'Write every message in plain English.\nKeep sentences short.';
const BUILDER = 'Keep each file to one line.\nName files after the task.';
const WRITER = 'Docs writer';
const WRITER_TEXT = 'Write for a first-time user.\nOne idea per line.';
/** A line only Termilly's part of a builder's brief has. */
const TERMILLY = "don't merge or push";
const TEAM = 'Build and review (yours)';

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

/** @param {string} text @param {string} inside */
const press = (text, inside) => app.eval((t, text, inside) => {
  const button = [...t.$$(`${inside} button`)].find(b => b.getClientRects().length && b.textContent.trim() === text);
  if (!button) throw new Error(`No button "${text}" in ${inside}`);
  button.click();
}, text, inside);

/** @template T @param {() => Promise<T>} read @param {(seen: T) => boolean} ok @param {string} what */
async function until(read, ok, what) {
  const end = Date.now() + WAIT_MS;
  let seen;
  while (Date.now() < end) {
    seen = await read();
    if (seen !== null && seen !== undefined && ok(seen)) return seen;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`${what}: ${JSON.stringify(seen)}`);
}

const theRun = () => app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1) ?? null);
/** The brief of the member whose brief has `mark`, once it started. @param {string} mark */
const briefWith = mark => until(async () => (await app.agentCalls()).find(c => c.brief?.includes(mark))?.brief ?? null, Boolean, `no brief with "${mark}"`);

before(async () => {
  repo = await mkdtemp(path.join(tmpdir(), 'termilly-roles-repo-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  await writeFile(path.join(repo, 'readme.md'), 'hi\n');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  app = await startApp({ name: 'team-roles' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
});

after(async () => {
  await app?.stop({ failed });
  if (!repo) return;
  await rm(repo, { recursive: true, force: true }).catch(() => {});
  await rm(`${repo}.worktrees`, { recursive: true, force: true }).catch(() => {});
});

step('house rules, the Builder\'s instructions and a Docs writer are saved as a copy of the built-in team', async () => {
  await app.click('#new-button');
  await app.click('#profile-menu [data-new="teamRun"]');
  await app.waitFor('.popover.context-menu .menu-row', { text: 'Write a goal' });
  await app.eval(t => [...t.$$('.popover.context-menu .menu-row')].find(r => r.textContent.includes('Write a goal')).click());
  await manageTeams(app, PAGE);
  await app.click(`${FORM} .tm-team-list [data-tm-edit="build-review"]`);
  const named = (/** @type {string} */ name) => until(() => app.eval(t => t.$('.set-teams .tm-team-name').value), shown => shown === name, `${name} is not shown`);
  await named('Build and review');
  await app.click(`${FORM} [data-tm-open-rules]`);
  await app.type(`${FORM} .tm-house`, HOUSE);
  await app.eval(t => [...t.$$('.set-teams .tm-mem-row[data-row]')].find(r => r.querySelector('select.tm-role')?.value === 'builder').querySelector('[data-tm-instr]').click());
  const resetShows = () => app.eval(t => t.$('.set-teams [data-tm-reset-head]').getClientRects().length > 0);
  assert.equal(await resetShows(), false, 'Reset to default shows on an unedited member');
  await app.type(`${FORM} .tm-editor .tm-instructions`, BUILDER);
  assert.equal(await resetShows(), true, 'no Reset to default once edited');
  await app.click(`${FORM} [data-tm-add-specialist]`);
  await app.type(`${FORM} .tm-editor input.tm-spec-name`, WRITER);
  await app.type(`${FORM} .tm-editor .tm-spec-files`, 'docs/**');
  await app.type(`${FORM} .tm-editor .tm-instructions`, WRITER_TEXT);
  await press('Save team', FORM);
  await named(TEAM);
  await app.screenshot('team-saved');
  await app.eval(async t => (await t.import('settings.js')).toggleSettings());
});

step('the Builder\'s brief has the house rules, its instructions and Termilly\'s part, in that order', async () => {
  await until(() => app.eval((t, name) => [...t.$('.team-page select.tm-team-pick').options].some(o => o.textContent === name), TEAM), Boolean, 'the copied team is not in the run picker');
  await app.eval((t, name) => {
    const pick = t.$('.team-page select.tm-team-pick');
    pick.value = [...pick.options].find(o => o.textContent === name).value;
    pick.dispatchEvent(new Event('change', { bubbles: true }));
  }, TEAM);
  await app.type(`${PAGE} .tm-goal-box`, `Two short files. Give task two to the ${WRITER}.`);
  await app.type(`${PAGE} [data-tm-field="folder"]`, repo);
  await press('Start', PAGE);
  await until(() => app.eval(t => t.$$('.team-page button').some(b => b.textContent.includes('Approve the plan'))), Boolean, 'the plan page did not show');
  assert.ok((await app.text(PAGE)).includes(WRITER), 'the plan does not say who does task two');
  await app.eval(t => [...t.$$('.team-page button')].find(b => b.textContent.includes('Approve the plan')).click());
  const brief = await briefWith('You are a builder');
  const at = [HOUSE, BUILDER, 'You are a builder', TERMILLY].map(part => brief.indexOf(part));
  assert.ok(at.every((place, i) => place >= 0 && (i === 0 || place > at[i - 1])), `out of order ${at}: ${brief}`);
  assert.ok(!brief.includes('Change only what the task needs'), 'our default went along with the edited instructions');
});

step('the Docs writer\'s commit outside its files is sent back before review, and goes through once fixed', async () => {
  await until(theRun, run => run?.tasks[0].state === 'approved', 'task 1 was not approved');
  await app.waitFor(`${PAGE} .tm-accept`, { text: 'Accept #1' });
  await press('Accept #1', PAGE);
  const run = await until(theRun, r => r.tasks[1].state === 'approved', 'task 2 was not approved');
  const brief = await briefWith(`You are the ${WRITER}`);
  assert.ok(brief.indexOf(HOUSE) >= 0 && brief.indexOf(HOUSE) < brief.indexOf(WRITER_TEXT) && brief.indexOf(WRITER_TEXT) < brief.indexOf(`You are the ${WRITER}`), brief);
  const calls = await app.agentCalls();
  const reports = calls.filter(c => c.call === 'team_report' && c.pane === calls.find(b => b.brief?.includes(`You are the ${WRITER}`)).pane);
  assert.equal(reports.length, 2, JSON.stringify(reports));
  assert.match(reports[0].reply.result, /^Not sent to review: task-2\.txt is outside the files you may change \(docs\/\*\*\)/);
  const reviews = calls.filter(c => c.brief?.includes('Review task #2'));
  assert.equal(reviews.length, 1, 'the refused commit was reviewed');
  assert.ok(reviews[0].brief.includes(run.tasks[1].commit), reviews[0].brief);
  assert.equal(git('show', '--format=', '--name-only', '--no-renames', run.tasks[1].commit).split('\n').sort().join(), 'docs/task-2.md,task-2.txt');
});
