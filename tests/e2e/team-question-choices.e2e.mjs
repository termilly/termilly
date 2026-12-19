// A builder's question in a team run, with the answers it offers (#115): the notification center's Needs you row and
// the run's page show the whole question and every choice in full, each a button that answers with it, and a box for an
// answer of your own. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teaminbox.js js/teamrun.js css/teams.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

let app;
let failed = false;
const RUN = 'rq1';
const QUESTION = 'Removing it is the right behaviour, and the code already does it: Approve closes the plan\'s ask on the host, '
  + 'and its Needs you row is drawn only while the ask is open. So I can\'t tell from the code which row stays after you approve. Which one is it? '
  + 'See https://example.com/termilly/teams/notification-center/needs-you/plan-approval-row-after-approve-with-a-long-path';
const CHOICES = [
  'The plan\'s own row ("The plan for X: N tasks"), with Approve, Open the plan and Abort, stays after you approve',
  'A row for the Orchestrator\'s terminal, like "Orchestrator: Finished" or "Waiting for you", stays after you approve',
];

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
 * What a question shows under a selector: its text, whether that text is cut, each choice's text and whether it's cut
 * or runs past its row, and which choice is marked recommended.
 * @param {string} where the question's box
 * @param {string} text the question's text in it
 */
const shown = (where, text) => app.eval((t, where, text) => {
  const box = t.$(where);
  if (!box) return null;
  const said = box.querySelector(text);
  const right = box.getBoundingClientRect().right;
  const cut = (/** @type {HTMLElement} */ el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  const choices = [...box.querySelectorAll('[data-choice]')];
  return {
    text: said?.textContent ?? null, textCut: said ? cut(said) : null, drawn: !!said && said.clientHeight > 0,
    choices: choices.map(c => c.textContent), choicesCut: choices.filter(c => cut(c) || c.getBoundingClientRect().right > right + 1).map(c => c.textContent),
    recommended: choices.filter(c => c.classList.contains('primary')).map(c => c.textContent),
    reply: !!box.querySelector('input'),
  };
}, where, text);

/** What's shown, once the question is drawn with every choice; null until then. @param {any} seen */
const withChoices = seen => (seen?.drawn && seen.choices.length === CHOICES.length ? seen : null);

before(async () => {
  app = await startApp({ name: 'team-question-choices' });
  await app.waitFor('.pane .xterm');
  await app.eval(async (t, { id, question, choices }) => {
    const { state, GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
    t.fromHost('team:run', { run: {
      id, teamId: 'quick-fix', name: 'Teams fix', goal: 'Teams fix', folder: '', baseBranch: 'main', teamBranch: 'team/fix', check: '',
      state: 'running', started: '2026-12-04T10:00:00Z', cost: 1, workspace: state.activeId, showTerminals: false,
      team: { id: 'quick-fix', name: 'Quick fix', costLimit: 10, members: [] }, todo: null, alsoTodo: [],
      tasks: [{ number: 1, title: 'Teams fix', state: 'blocked', commit: null, rounds: 0, member: 'b1', changes: null }],
      members: [{ id: 'b1', role: 'builder', name: 'Builder 1', agent: 'claude', cost: 1, state: 'waiting', pane: null }],
      inbox: [{ id: 'q1', kind: 'question', task: 1, from: 'b1', text: question, choices, recommended: choices[0], at: '2026-12-04T10:05:00Z', forYou: true, answer: null }],
      messages: [], pending: [], planNote: '', planLeftOut: [], planQuestions: [], summary: null, finish: null,
    } });
  }, { id: RUN, question: QUESTION, choices: CHOICES });
  await app.click('#inbox-button');
});

after(async () => { await app?.stop({ failed }); });

step('the Needs you row shows the whole question and each choice in full, the recommended one marked', async () => {
  const seen = await until(async () => withChoices(await shown('.inbox-feed .inbox-team-row', '.inbox-detail')), 'the question row shows its choices');
  assert.equal(seen.text, QUESTION);
  assert.ok(seen.drawn, 'the question is drawn');
  assert.equal(seen.textCut, false, 'the question is not cut');
  assert.deepEqual(seen.choices, CHOICES);
  assert.deepEqual(seen.choicesCut, [], 'no choice is cut or runs past the row');
  assert.deepEqual(seen.recommended, [CHOICES[0]]);
  assert.ok(seen.reply, 'a box for an answer of your own');
  await app.screenshot('question-row');
});

step('the run\'s page in its own window shows the same question and choices in full', async () => {
  // In the main window what waits on you is in the notification center; in its own window it's on the page.
  await app.eval(async (t, id) => (await t.import('teampage.js')).openRun(id), RUN);
  await app.waitFor('.team-page [data-tm="ownWindow"]');
  await app.click('.team-page [data-tm="ownWindow"]');
  // The window still takes its size as it opens: what counts is how the question is once it has.
  const seen = await until(async () => {
    const now = withChoices(await shown('.team-page .tm-ask', '.tm-ask-text'));
    return now && !now.textCut ? now : null;
  }, 'the run page shows the choices, the question not cut, a long link in it included');
  assert.equal(seen.text, QUESTION);
  assert.deepEqual(seen.choices, CHOICES);
  assert.deepEqual(seen.choicesCut, [], 'no choice is cut or runs past its card');
  await app.screenshot('question-run-page');
});
