// Agent teams end to end (#teams): a goal started in the Teams window plans first with only the Orchestrator, its
// terminal hidden until shown; the plan approved, a builder starts in a worktree of its own, a Reviewer checks its
// commit read-only, and it lands on the team branch when you press Land; the last landing asks you to close the goal,
// and the run's To do task gets its steps ticked. The members are fake agents that play their roles through the real
// pipe (fakes/teammember.mjs). Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/team*.js js/teamspanel.js js/inboxpanel.js src/Termilly.App/Teams/*.cs src/Termilly.App/Features/Teams.cs src/Termilly.App/Messaging/Teams.cs src/Termilly.App/TodoLists.cs src/Termilly.Agent/Mcp.Teams.cs tests/e2e/fakes/teammember.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';

let app;
let repo;
let failed = false;
const GOAL = 'Write two small files';
const WAIT = { timeoutMs: 60000 };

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

/** @param {string} folder @param {string[]} args */
const git = (folder, ...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' }).trim();

/** Clicks the button in the Teams window (or the notification center) whose text has `text`. @param {string} text */
const press = text => app.eval((t, text) => {
  const button = [...t.$$('.teams-panel button, .inbox-panel button')].find(b => b.textContent.trim().includes(text) && b.getClientRects().length);
  if (!button) throw new Error(`No button "${text}"`);
  button.click();
}, text);

/** The run as the page has it: its state, tasks, members and landing folder. */
const theRun = () => app.eval(async t => {
  const { teams } = await t.import('teamstate.js');
  const run = teams.runs.at(-1);
  return run && { state: run.state, tasks: run.tasks.map(x => x.state), members: run.members.map(m => ({ id: m.id, pane: m.pane, shown: m.shown })), todo: run.todo, teamBranch: run.teamBranch, folder: run.folder };
});

/** Where each team member's terminal is: its workspace is the run's shown one, its hidden one, or none of the sidebar's. */
const memberTerminals = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].filter(tab => tab.team).map(tab => ({
    member: tab.team.member, shown: !!state.teamSpaces.find(w => w.id === tab.wsId)?.team?.shown, inSidebar: state.workspaces.some(w => w.id === tab.wsId),
  }));
});

/** Waits until a check on the run holds. @param {(run: any) => boolean} ok @param {string} what */
async function until(ok, what) {
  const end = Date.now() + WAIT.timeoutMs;
  let seen;
  while (Date.now() < end) {
    seen = await theRun();
    if (seen && ok(seen)) return seen;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`${what}: ${JSON.stringify(seen)}`);
}

before(async () => {
  repo = await mkdtemp(path.join(tmpdir(), 'termilly-team-repo-'));
  git(repo, 'init', '-q', '-b', 'main');
  // Who the landings' merge commits are by: the test's own git has no one (GIT_CONFIG_GLOBAL is empty).
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 'T');
  await writeFile(path.join(repo, 'readme.md'), 'hi\n');
  git(repo, 'add', '.');
  git(repo, '-c', 'user.email=t@example.com', '-c', 'user.name=T', 'commit', '-q', '-m', 'first');
  app = await startApp({ name: 'teams' });
  await app.waitFor('.pane .xterm');
  // Docked in the main window for the test: the driver finds it there.
  await app.eval(async t => { (await t.import('store.js')).state.teamsWindow.detached = false; });
});

after(async () => {
  await app?.stop({ failed });
  if (!repo) return;
  await rm(repo, { recursive: true, force: true }).catch(() => {});
  await rm(`${repo}.worktrees`, { recursive: true, force: true }).catch(() => {});
});

step('the Teams button opens the Teams window with the built-in teams', async () => {
  await app.click('#teams-button');
  await app.waitFor('.teams-panel .tm-team', { text: 'Build and review' });
  await app.waitFor('.teams-panel .tm-team', { text: 'Full team' });
});

/** How the team form is drawn: its member rows, its switches, and any field not in the app's own look. */
const formLook = () => app.eval(t => ({
  rows: t.$$('.teams-panel .tm-mem-row:not(.head)').length,
  switches: t.$$('.teams-panel .tm-check-line .switch').length,
  dropdowns: t.$$('.teams-panel .tm-mem-row .field.dropdown').length,
  plain: t.$$('.teams-panel input:not(.field), .teams-panel select:not([hidden])').length,
}));

/** Waits until a check on the page holds. @param {() => Promise<boolean>} ok @param {string} what */
async function untilPage(ok, what) {
  const end = Date.now() + WAIT.timeoutMs;
  while (!(await ok())) {
    if (Date.now() > end) throw new Error(what);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

/** Waits until the team form shows `count` member rows. @param {number} count */
async function untilRows(count) {
  const end = Date.now() + WAIT.timeoutMs;
  while ((await formLook()).rows !== count) {
    if (Date.now() > end) throw new Error(`The form never showed ${count} members`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

step('a team opens in a form of the app\'s own fields, dropdowns and switches; Start from fills a new one', async () => {
  await app.click('.teams-panel .tm-rail [data-tm-edit="full"]');
  await app.waitFor('.teams-panel .tm-form .tm-mem-row .field.dropdown');
  assert.deepEqual(await formLook(), { rows: 4, switches: 3, dropdowns: 16, plain: 0 });
  // The model is picked from the agent's own models, and a new agent starts on its default.
  const models = (/** @type {string} */ row) => app.eval((t, r) => [...t.$(`.teams-panel .tm-mem-row[data-row="${r}"] select.tm-model`).options].map(o => o.textContent), row);
  assert.ok((await models('0')).includes('Opus'), 'Claude Code offers its models');
  await app.eval(t => {
    const agent = t.$('.teams-panel .tm-mem-row[data-row="0"] select.tm-agent');
    agent.value = 'codex';
    agent.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await untilPage(async () => !(await models('0')).includes('Opus'), 'the model list did not follow the agent');
  assert.equal(await app.eval(t => t.$('.teams-panel .tm-mem-row[data-row="0"] .tm-model.dropdown').textContent.trim()), 'Default');
  // A new role brings its own start, and the form shows the one that will be saved.
  const starts = await app.eval(t => {
    const role = t.$('.teams-panel .tm-mem-row[data-row="1"] select.tm-role');
    role.value = 'reviewer';
    role.dispatchEvent(new Event('change', { bubbles: true }));
    return t.$('.teams-panel .tm-mem-row[data-row="1"] .tm-starts.dropdown').textContent.trim();
  });
  assert.equal(starts, 'Each commit, read-only');
  // A copy is a new team of its own: no "Start from" pick carried over to overwrite what it copied.
  await press('Duplicate');
  await app.waitFor('.teams-panel .tm-templates');
  assert.equal(await app.eval(t => t.$$('.teams-panel .tm-templates button.on').length), 0);
  assert.equal(await app.eval(t => t.$('.teams-panel .tm-team-name').value), 'Full team copy');
  await press('Cancel');
  await app.click('.teams-panel .tm-rail [data-tm-edit=""]');
  await app.waitFor('.teams-panel .tm-templates');
  await press('Empty');
  await untilRows(0);
  await press('Quick fix');
  await untilRows(2);
  await press('Cancel');
  await app.waitFor('.teams-panel .tm-team', { text: 'Quick fix' });
});

step('a goal plans first, with only the Orchestrator, whose terminal stays hidden and out of the sidebar', async () => {
  await app.click('.teams-panel .tm-team[data-team="build-review"]');
  await app.type('.teams-panel .tm-goal-box', GOAL);
  await app.type('.teams-panel [data-tm-field="folder"]', repo);
  await press('Start');
  await app.waitFor('.teams-panel .tm-ask', { text: 'The plan for', ...WAIT });
  const run = await theRun();
  assert.deepEqual(run.tasks, ['planned', 'planned']);
  assert.deepEqual(await memberTerminals(), [{ member: 'orchestrator', shown: false, inSidebar: false }]);
  await app.screenshot('plan');
});

step('a member\'s terminal shows in the Teams window when you show it, and goes when you hide it', async () => {
  await press('Show');
  await app.waitFor('.teams-panel .tm-terms .pane');
  assert.deepEqual(await memberTerminals(), [{ member: 'orchestrator', shown: true, inSidebar: false }]);
  await press('Hide');
  await app.waitFor('.teams-panel .tm-terms.none-shown');
});

step('approved, each task is built in its own worktree, reviewed, and lands on your word', async () => {
  await press('Approve the plan');
  await app.waitFor('.teams-panel .tm-ask', { text: '#1 Write task one is approved', ...WAIT });
  await press('Land');
  await until(r => r.tasks[0] === 'landed', 'task 1 did not land');
  await app.waitFor('.teams-panel .tm-ask', { text: '#2 Write task two is approved', ...WAIT });
  await press('Land');
  await until(r => r.tasks[1] === 'landed', 'task 2 did not land');
});

step('the last landing asks you to close the goal; the team branch has both and the To do task is done', async () => {
  await app.waitFor('.teams-panel .tm-ask', { text: 'Both tasks landed', ...WAIT });
  await press('Close the goal');
  const run = await until(r => r.state === 'done', 'the goal did not close');
  const log = git(repo, 'log', '--format=%s', run.teamBranch);
  assert.match(log, /Task 1 round 1/);
  assert.match(log, /Task 2 round 1/);
  assert.equal(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main', 'the repository stays on its branch');
  const todo = await app.eval(async (t, id) => (await t.import('todo.js')).findTask(id)?.task, run.todo.task);
  assert.equal(todo.done, true);
  assert.match(todo.details, /\[x\] #1 Write task one\n\[x\] #2 Write task two/);
  assert.deepEqual(await memberTerminals(), []);
});
