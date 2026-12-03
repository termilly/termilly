// Tests for the plan before a run starts (src/Termilly.Desktop/wwwroot/js/teamplan.js, research/mockups/team-plan 2A):
// the plan written out in place of the Map, the notification center's short card, and your answers to its questions.
// Run with: node --test tests/js/teamplan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { planViewHtml, planCardHtml, answersOf, pickAnswer } = await import('../../src/Termilly.Desktop/wwwroot/js/teamplan.js');

/** A run whose plan waits for you. */
function run(over = {}) {
  return {
    id: 'r1', name: 'Notepad export', goal: 'Pages export as <Markdown>', baseBranch: 'main', teamBranch: 'team/notepad-export', check: 'npm test',
    state: 'plan-ready', started: '2026-12-03T14:02:00Z', cost: 0.4, team: { name: 'Full team', costLimit: 15, buildersAtOnce: 2 }, todo: null, alsoTodo: [],
    tasks: [
      { number: 1, title: 'Export a page', details: 'A writer', doneWhen: 'A test passes', files: ['js/notepadexport.js'], role: 'builder', after: [], state: 'planned' },
      { number: 2, title: 'Menu item', details: '', doneWhen: '', files: [], role: 'designer', after: [1], state: 'planned' },
    ],
    members: [{ id: 'orchestrator', role: 'orchestrator', name: 'Orchestrator' }, { id: 'b1', role: 'builder', name: 'Builder 1' }],
    inbox: [{ id: 'i1', kind: 'plan', forYou: true, answer: null }], messages: [],
    planNote: 'One function both menu items use. Nothing else changes.', planLeftOut: ['Copying pictures'],
    planQuestions: [{ question: 'Remember the last folder?', choices: ['Ask every time', 'Last folder'], recommended: 'Last folder', answer: null }],
    ...over,
  };
}
const item = { id: 'i1', kind: 'plan' };

test('the plan written out: goal, approach, facts, each task with Done when and files, left out, questions, and the three buttons', () => {
  const html = planViewHtml(run(), item, () => '');
  for (const words of ['Pages export as &lt;Markdown&gt;', 'One function both menu items use.', 'Full team', 'team/notepad-export', 'from main', 'npm test', '$15 limit',
    'Export a page', 'starts first', 'after #1', 'Done when', 'A test passes', 'js/notepadexport.js', 'Designer', 'Not in this plan', 'Copying pictures',
    'Asks you first', 'Remember the last folder?', 'Ask every time', 'Abort', 'Approve the plan', '2 tasks, 2 at a time']) {
    assert.ok(html.includes(words), `missing: ${words}`);
  }
});

test('a plan with nothing left out and no questions leaves those parts out', () => {
  const html = planViewHtml(run({ planLeftOut: [], planQuestions: [], planNote: '' }), item, () => '');
  assert.ok(!html.includes('Not in this plan'));
  assert.ok(!html.includes('Asks you first'));
  assert.ok(!html.includes('How the Orchestrator would do it'));
});

test('your answers: a picked choice, else what you typed, else empty for the Orchestrator\'s suggestion', () => {
  const r = run({ id: 'r2', planQuestions: [...run().planQuestions, { question: 'Dark mode too?', choices: [], recommended: '', answer: null }] });
  assert.deepEqual(answersOf(r, item, () => ''), ['', '']);
  pickAnswer(item, 0, 'Ask every time');
  assert.deepEqual(answersOf(r, item, key => (key.endsWith(':1') ? 'Yes' : '')), ['Ask every time', 'Yes']);
  // A plan proposed again is a new item: nothing picked for the old one carries over.
  assert.deepEqual(answersOf(r, { id: 'i2', kind: 'plan' }, () => ''), ['', '']);
  assert.match(planViewHtml(r, item, () => ''), /class="btn on"[^>]*>Ask every time/);
});

test('the notification center\'s card: how many tasks, the team and limit, the approach\'s first sentence, the titles, what it asks', () => {
  const html = planCardHtml(run());
  assert.match(html, /2 tasks, 2 at a time · Full team · up to \$15/);
  assert.match(html, /One function both menu items use\./);
  assert.doesNotMatch(html, /Nothing else changes/);
  assert.match(html, /#2<\/span><span>Menu item <i>after #1<\/i>/);
  assert.match(html, /It asks you 1 thing first · 1 thing left out/);
});
