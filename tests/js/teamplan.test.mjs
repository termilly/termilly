// Tests for the plan before a run starts (src/Termilly.Desktop/wwwroot/js/teamplan.js, research/mockups/team-plan 2A):
// the plan written out in place of the Map, the notification center's short card, and your answers to its questions.
// Run with: node --test tests/js/teamplan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { planViewHtml, planCardHtml, answersOf, pickAnswer } = await import('../../src/Termilly.Desktop/wwwroot/js/teamplan.js');
const { toggleFold, FOLD } = await import('../../src/Termilly.Desktop/wwwroot/js/teamshort.js');

/** A run whose plan waits for you. */
function run(over = {}) {
  return {
    id: 'r1', name: 'Notepad export', goal: 'Pages export as <Markdown>', baseBranch: 'main', teamBranch: 'team/notepad-export', check: 'npm test',
    state: 'plan-ready', started: '2026-12-03T14:02:00Z', cost: 0.4, team: { name: 'Full team', costLimit: 15, buildersAtOnce: 2 }, todo: null, alsoTodo: [],
    tasks: [
      { number: 1, title: 'Export a page', details: 'A writer', doneWhen: 'A test passes', files: ['js/notepadexport.js'], role: 'builder', after: [], state: 'planned' },
      { number: 2, title: 'Menu item', details: '', doneWhen: '', files: [], role: 'designer', after: [1], state: 'planned' },
    ],
    members: [{ id: 'orchestrator', role: 'orchestrator', name: 'Orchestrator' }, { id: 'b1', role: 'builder', name: 'Builder 1' }, { id: 'designer', role: 'designer', name: 'Designer' }],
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

test('the goal and the approach show in short, each with its whole text in a closed box', () => {
  const r = run({ id: 'f1', goal: 'Export\n\n## Why\nAll **pages**', goalLine: 'Pages export', planShort: 'One writer. Then a menu.', planNote: 'First.\n\nSecond.\n\nThird.', todo: { task: 't1' }, files: ['D:\\docs\\notepad-export.md'] });
  const closed = planViewHtml(r, item, () => '');
  assert.match(closed, /tm-short">Pages export<[^]*aria-expanded="false"[^]*The whole goal<span class="tm-fold-n">5 words · from To do and notepad-export\.md</);
  assert.match(closed, /tm-short">One writer\. Then a menu\.<[^]*The whole approach<span class="tm-fold-n">3 paragraphs</);
  assert.doesNotMatch(closed, /tm-fold-body|Second\./);
  toggleFold('f1', FOLD.goal);
  const open = planViewHtml(r, item, () => '');
  assert.match(open, /aria-expanded="true"[^]*tm-fold-body gh-md[^]*<h2>Why<\/h2>[^]*<strong>pages<\/strong>/);
  assert.doesNotMatch(open, /Second\.|5 words/);
  assert.doesNotMatch(planViewHtml({ ...r, id: 'f2' }, item, () => ''), /tm-fold-body/, 'kept per run');
});

test('an older plan shows the goal\'s first line and the approach\'s first two sentences', () => {
  const html = planViewHtml(run({ goal: 'Notepad export:\nPages save as files\nMore', planNote: '1. Write it. Test it! Then more. And more.' }), item, () => '');
  assert.match(html, /tm-short">Pages save as files</);
  assert.match(html, /tm-short">1\. Write it\. Test it!</);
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

test('the notification center\'s card: how many tasks, the team and limit, the approach\'s first sentence, what it asks; the tasks stay folded', () => {
  const html = planCardHtml(run(), item, false);
  assert.match(html, /Plan ready: 2 tasks, 2 at a time <span[^>]*>· Full team · up to \$15</);
  assert.match(html, /One function both menu items use\./);
  assert.doesNotMatch(html, /Nothing else changes/);
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /Menu item/);
  assert.match(html, /1 question\. Approve takes the suggested answer\./);
  const [question] = run().planQuestions;
  assert.match(planCardHtml(run({ planQuestions: [question, question] }), item, false), /2 questions\. Approve takes the suggested answers\./);
  assert.doesNotMatch(planCardHtml(run({ planQuestions: [] }), item, false), /question/);
});

test('the card\'s tasks, unfolded: one line each, the whole title on hover', () => {
  const html = planCardHtml(run(), item, true);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /title="Menu item"><span class="tm-tnum">#2<\/span><span[^>]*>Menu item</);
});

// research/mockups/team-plan-tidy A: each thing said once.
const iconsRun = (over = {}) => run({
  name: 'three icons relocation', goal: 'three icons relocation:\n+, split horizontally and split vertically icons are grouped',
  team: { name: 'Simple team', costLimit: 0, buildersAtOnce: 1 }, planNote: '', planLeftOut: [], planQuestions: [],
  members: [{ id: 'orchestrator', role: 'orchestrator', name: 'Orchestrator' }, { id: 'b1', role: 'builder', name: 'Builder 1' }, { id: 'rv', role: 'reviewer', name: 'Reviewer' }],
  tasks: [{ number: 1, title: 'three icons relocation', details: 'three icons relocation: +, split horizontally and split vertically icons are grouped', doneWhen: '', files: [], role: 'builder', after: [], state: 'planned' }],
  ...over,
});

test('the run\'s title, which its bar shows, isn\'t said again: not in the goal, not in From To do, not as the one task', () => {
  const html = planViewHtml(iconsRun(), item, () => '', { link: true });
  assert.ok(!html.includes('three icons relocation'), html);
  assert.ok(html.includes('+, split horizontally and split vertically icons are grouped'));
});

test('a plan whose one task is the goal says so in a line, who builds it and who checks it', () => {
  const html = planViewHtml(iconsRun(), item, () => '');
  assert.match(html, /One task: the goal as written/);
  assert.match(html, /Builder 1 builds it in one go, then the Reviewer checks it\./);
  assert.ok(!html.includes('tm-ptask-head'));
});

test('the one task keeps its Done when and files', () => {
  const t = { ...iconsRun().tasks[0], doneWhen: 'They move together', files: ['js/toolbar.js'] };
  const html = planViewHtml(iconsRun({ tasks: [t], members: [{ id: 'b1', role: 'builder', name: 'Builder 1' }] }), item, () => '');
  assert.match(html, /Builder 1 builds it in one go\./);
  assert.ok(html.includes('They move together') && html.includes('js/toolbar.js'));
});

test('a title longer than the bar\'s name stays in the goal, so none of it is lost', () => {
  toggleFold('r1', FOLD.goal);
  const long = 'Group the plus and both split icons on the main toolbar when moved';
  const html = planViewHtml(iconsRun({ name: long.slice(0, 48).trimEnd(), goal: `${long}:\nThey move as one`, tasks: [] }), item, () => '');
  toggleFold('r1', FOLD.goal);
  assert.ok(html.includes(`tm-short">${long}<`));
  assert.match(html, /tm-fold-body gh-md[^]*They move as one/);
});

test('a single task named for the goal but without its text is a task, not the goal as written', () => {
  const t = { ...iconsRun().tasks[0], details: '', doneWhen: 'Only the plus moves' };
  const html = planViewHtml(iconsRun({ tasks: [t] }), item, () => '');
  assert.doesNotMatch(html, /One task: the goal as written/);
  assert.match(html, /Only the plus moves/);
});

test('the one task names who its role gives it to, and a design isn\'t sent to the Reviewer', () => {
  const members = [{ id: 'b1', role: 'builder', name: 'Builder 1' }, { id: 'd1', role: 'designer', name: 'Designer' }, { id: 'rv', role: 'reviewer', name: 'Reviewer' }];
  const design = { ...iconsRun().tasks[0], role: 'designer' };
  assert.match(planViewHtml(iconsRun({ members, tasks: [design] }), item, () => ''), /Designer builds it in one go\.</);
  assert.match(planViewHtml(iconsRun({ members }), item, () => ''), /Builder 1 builds it in one go, then the Reviewer checks it\./);
  const noDesigner = members.filter(m => m.role !== 'designer');
  assert.match(planViewHtml(iconsRun({ members: noDesigner, tasks: [design] }), item, () => ''), /Builder 1 builds it in one go\.</);
});

test('From To do opens the list where it can, and is only words in a window of its own', () => {
  assert.match(planViewHtml(iconsRun(), item, () => '', { link: true }), /<button[^>]*data-tm="fromTodo"[^>]*>.*From To do<\/button>/);
  const away = planViewHtml(iconsRun(), item, () => '', { link: false });
  assert.match(away, /From To do/);
  assert.doesNotMatch(away, /data-tm="fromTodo"/);
  assert.doesNotMatch(planViewHtml(iconsRun(), item, () => ''), /From To do/);
});

test('the change field, Send, Abort and Approve the plan come right below the last part the plan shows, not docked', () => {
  const full = planViewHtml(run(), item, () => '');
  assert.ok(full.indexOf('tm-plan-foot') > full.indexOf('Remember the last folder?'), 'after the questions');
  assert.match(full, /tm-plan-foot[\s\S]*<\/div><\/div><\/div>$/, 'inside the plan, which scrolls');
  const bare = planViewHtml(run({ planLeftOut: [], planQuestions: [] }), item, () => '');
  assert.ok(bare.indexOf('tm-plan-foot') > bare.indexOf('js/notepadexport.js'), 'after the tasks when nothing follows them');
});

test('a team without an Orchestrator has no one to send a change to: no change field or Send, Abort and Approve stay', () => {
  const html = planViewHtml(run({ members: [{ id: 'b1', role: 'builder', name: 'Builder 1' }] }), item, () => '');
  assert.doesNotMatch(html, /data-tm="aboutPlan"/);
  assert.doesNotMatch(html, /A change, or a question/);
  for (const words of ['Abort', 'Approve the plan']) assert.ok(html.includes(words), `missing: ${words}`);
  assert.match(planViewHtml(run(), item, () => ''), /data-tm="aboutPlan"/, 'with an Orchestrator the field stays');
});

test('a task given to a specialist is labelled with its name', () => {
  const tasks = [
    { number: 1, title: 'Export a page', details: '', doneWhen: '', files: [], role: 'builder', after: [], state: 'planned' },
    { number: 2, title: 'Look it over', details: '', doneWhen: '', files: [], role: 'reviewer', who: 'Safety <check>', after: [1], state: 'planned' },
  ];
  assert.ok(planViewHtml(run({ tasks }), item, () => '').includes('<span class="tm-prole">Safety &lt;check&gt;</span>'));
});
