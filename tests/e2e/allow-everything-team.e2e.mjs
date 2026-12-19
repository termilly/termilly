// "Allow everything" in a team run. Started with the start page's switch: the members start with their agent's own
// "run everything" words, the builder's permission request is answered allow by Termilly's hook, the run's sidebar row
// shows the open lock, and the plan and a builder's question still wait for the user. Turned on mid-run from the run
// bar: it asks once, answers the prompt a builder waits on, writes the Activity line, and the Reviewer started after
// it stays read-only. The members are the fake agents of teams.e2e.mjs (fakes/teammember.mjs).
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamallow.js js/alloweverything.js js/teamagentwords.js js/teamstart.js js/teamrunbar.js js/teamrows.js js/inboxrows.js src/Termilly.App/Teams/TeamEngine.Accept.cs src/Termilly.App/Teams/TeamEngine.Briefs.cs src/Termilly.App/AgentHooks.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { noTour, clickText, until } from './gitsteps.mjs';

const PAGE = '.team-page';
const PLAN_WORDS = 'Approve the plan';
const TEAM = 'build-review';
const MARK = 'Allows everything';
const CONFIRM_TITLE = 'Allow everything for the rest of this run?';
const ACTIVITY = 'Allow everything is on: 1 waiting commands allowed. Members no longer ask.';
/** The words each agent starts with to run every command without asking (js/claudecli.js, js/codexcli.js). */
const EVERYTHING = ['bypassPermissions', '--dangerously-bypass-approvals-and-sandbox'];
/** Claude Code's read-only start, the Reviewer's. */
const PLAN_MODE = 'plan';
/** How long the plan may take to come, and how often it is looked for (ms): one driver call may last 35 s. */
const PLAN_WAIT_MS = 90000;
const POLL_MS = 500;
/** How long something that must keep waiting is watched (ms). */
const STILL_WAITS_MS = 2000;

let first;
let second;
let app;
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

/** The newest run, as the page has it. */
const lastRun = () => app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1) ?? null);

/** What the fake members logged (fakes/teammember.mjs), and each agent's start (fakes/agent.mjs). */
const calls = () => app.agentCalls();

/**
 * The words each member's agent started with, by role.
 * @returns {Promise<Record<string, string[]>>}
 */
async function wordsByRole() {
  const run = await lastRun();
  const started = await calls();
  /** @type {Record<string, string[]>} */
  const words = {};
  for (const member of run.members) {
    const call = member.pane ? started.find(c => c.args && c.pane === member.pane) : null;
    if (call) words[member.role] = call.args;
  }
  return words;
}

/** @param {string[]} args */
const runsEverything = args => args.some(arg => EVERYTHING.includes(arg));

/** Opens the start page from the + menu's Team run submenu. */
async function openStart() {
  await app.click('#new-button');
  await app.waitFor('#profile-menu .new-row');
  await app.click('#profile-menu [data-new="teamRun"]');
  await app.waitFor('.popover.context-menu .menu-row');
  await clickText(app, '.popover.context-menu .menu-row', 'Write a goal');
  await app.waitFor(`${PAGE} .tm-start`);
}

/**
 * Starts a run on a goal in a folder, with Allow everything on or off on the start page, and waits for its plan.
 * @param {string} goal @param {string} folder @param {boolean} allow
 */
async function startRun(goal, folder, allow) {
  await openStart();
  const sw = `${PAGE} [data-tm-field="allowEverything"]`;
  assert.equal(await app.eval((t, s) => t.$(s).getAttribute('aria-checked'), sw), 'false', 'off by default');
  if (allow) {
    await app.click(sw);
    await until(() => app.eval((t, s) => t.$(s)?.getAttribute('aria-checked') === 'true', sw), 'the switch on');
  }
  await app.type(`${PAGE} .tm-goal-box`, goal);
  await app.eval((t, team) => {
    const pick = t.$('.team-page select.tm-team-pick');
    pick.value = team;
    pick.dispatchEvent(new Event('change', { bubbles: true }));
  }, TEAM);
  await app.type(`${PAGE} [data-tm-field="folder"]`, folder);
  await app.click(`${PAGE} .tm-start-button`);
  await planShown();
}

/** Waits for the plan page to show, with its button to approve: the plan waits for the user whatever the run allows. */
async function planShown() {
  const end = Date.now() + PLAN_WAIT_MS;
  while (Date.now() < end) {
    if (await app.eval((t, sel, words) => t.$$(sel).some(e => e.textContent.includes(words)), `${PAGE} button`, PLAN_WORDS)) return;
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`No plan to approve after ${PLAN_WAIT_MS} ms`);
}

/** The pane of the newest run's member in a role. @param {string} role */
const paneOf = async role => (await lastRun()).members.find(m => m.role === role)?.pane ?? null;

before(async () => {
  [first, second] = await Promise.all([makeRepo(), makeRepo()]);
  app = await startApp({ name: 'allow-everything-team', folder: first.path });
  await app.waitFor('.pane .xterm');
  await noTour(app);
});

after(async () => {
  await app?.stop({ failed });
  await Promise.all([first?.dispose(), second?.dispose()]);
});

step('started with the switch on, the run allows everything, and its plan still waits for you', async () => {
  await startRun('Write two files. Ask permission for each task. Ask a question first.', first.path, true);
  const run = await lastRun();
  assert.equal(run.allowEverything, true);
  assert.equal(run.tasks.every(task => task.state === 'planned'), true, 'nothing starts before the plan is approved');
  const lock = await app.eval((t, id) => t.$(`.run-row[data-run="${id}"] .allow-lock`)?.getAttribute('title') ?? null, run.id);
  assert.equal(lock, MARK, 'the open lock beside the run\'s name');
  await app.screenshot('team-allow-plan');
  await clickText(app, `${PAGE} button`, PLAN_WORDS);
});

step('its members start with the words that run everything, and the builder\'s command is allowed with nobody asked', async () => {
  await until(async () => (await calls()).some(c => c.permission === 1), 'the builder asked to run a command');
  assert.equal((await calls()).find(c => c.permission === 1).allowed, true, 'Termilly\'s hook answered allow');
  const words = await wordsByRole();
  assert.ok(words.orchestrator && runsEverything(words.orchestrator), `the Orchestrator: ${words.orchestrator}`);
  assert.ok(words.builder && runsEverything(words.builder), `the builder: ${words.builder}`);
});

step('a builder\'s question still waits for you', async () => {
  const question = () => lastRun().then(run => run.inbox.find(item => item.kind === 'question') ?? null);
  await until(question, 'the builder asked');
  await new Promise(resolve => setTimeout(resolve, STILL_WAITS_MS));
  const asked = await question();
  assert.equal(asked.forYou, true);
  assert.equal(asked.answer, null, 'nobody answered it');
  // Done with: the next run starts with it off.
  await app.eval(async (t, id) => {
    const { TEAM_ACTION } = await t.import('constants.js');
    await (await t.import('teamstate.js')).teamAction(id, TEAM_ACTION.abort);
  }, (await lastRun()).id);
});

step('started with it off, a builder\'s prompt waits, its row offering "Allow all from now on"', async () => {
  await startRun('Write two files. Ask permission for each task.', second.path, false);
  const run = await lastRun();
  assert.notEqual(run.allowEverything, true);
  await clickText(app, `${PAGE} button`, PLAN_WORDS);
  await until(async () => (await calls()).some(c => c.permission === 1 && c.allowed === false), 'the builder waits on its prompt');
  const words = await wordsByRole();
  assert.ok(words.builder && !runsEverything(words.builder), `the builder asks: ${words.builder}`);
  const builder = await paneOf('builder');
  await until(() => app.eval(async (t, pane) => (await t.import('store.js')).state.tabs.get(pane)?.agent?.state === 'needs-input', builder), 'its terminal needs you');
  await app.click('#inbox-button');
  await until(() => app.eval((t, pane) => !!t.$(`.inbox-row[data-pane="${pane}"] .allow-all-btn`), builder), 'Allow all from now on on its row');
  await app.screenshot('team-member-prompt-row');
  await app.click('[data-inbox="close"]');
});

step('turned on from the run bar, it asks once, answers the waiting prompt and says so in Activity', async () => {
  const run = await lastRun();
  await app.eval(async (t, id) => (await t.import('teampage.js')).openRun(id), run.id);
  await app.waitFor(`${PAGE} .tm-bar-allow`);
  await app.click(`${PAGE} .tm-bar-allow`);
  await app.waitFor('[data-ok]');
  assert.ok(await app.eval((t, title) => globalThis.document.body.textContent.includes(title), CONFIRM_TITLE), 'it asks once');
  await app.screenshot('team-allow-confirm');
  await app.click('[data-ok]');
  await app.waitFor('[data-ok]', { gone: true });
  await until(async () => (await lastRun()).allowEverything === true, 'the run allows everything');
  await until(async () => (await lastRun()).messages.some(m => m.text === ACTIVITY), 'the Activity line');
  await until(async () => (await calls()).some(c => c.permissionAnswered === 1), 'the waiting prompt answered');
  assert.equal(await app.eval(t => t.$('.team-page .tm-bar-allow').getAttribute('aria-checked')), 'true');
});

step('the Reviewer started after it stays read-only', async () => {
  const reviewer = await until(async () => (await wordsByRole()).reviewer ?? null, 'the Reviewer started');
  assert.equal(runsEverything(reviewer), false, `the Reviewer: ${reviewer}`);
  assert.ok(reviewer.includes(PLAN_MODE) || reviewer.includes('read-only'), `read-only: ${reviewer}`);
});

step('turned off and on again in the same run, it doesn\'t ask a second time', async () => {
  await app.click(`${PAGE} .tm-bar-allow`);
  await until(async () => (await lastRun()).allowEverything !== true, 'off');
  await app.click(`${PAGE} .tm-bar-allow`);
  await until(async () => (await lastRun()).allowEverything === true, 'on again');
  assert.equal(await app.eval(t => !!t.$('[data-ok]')), false, 'no question this time');
});
