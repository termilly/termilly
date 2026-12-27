// Tests for the task rows of a run's page (src/Termilly.Desktop/wwwroot/js/teamtasks.js): every state's mark and
// words, what a waiting task says, and the heading.
// Run with: node --test tests/js/teamtasks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { tasksHtml, waitText } = await import(`${js}/teamtasks.js`);
const { TEAM_TASK_STATE: S, RUN_STATE } = await import(`${js}/constants.js`);

const member = (id, role, name, over = {}) => ({ id, role, name, state: 'working', task: null, ...over });
const task = (number, over = {}) => ({ number, title: `Task ${number}`, role: 'builder', after: [], state: S.planned, member: null, ...over });
const run = (tasks, over = {}) => ({ id: 'r1', state: RUN_STATE.running, team: { buildersAtOnce: 1 }, members: [member('b1', 'builder', 'Builder 1'), member('r', 'reviewer', 'Reviewer')], tasks, inbox: [], ...over });

/** Each row's classes and the words on its right. */
const rows = r => tasksHtml(r, { folded: false }).split('<div class="tm-trow').slice(1)
  .map(row => ({ look: (/^([^"]*)"/.exec(row)?.[1] ?? '').trim(), words: (row.split('<span class="tm-twords">')[1] ?? '').replace(/<svg.*?<\/svg>|<[^>]*>/gs, '') }));

const STATES = [
  [S.planned, '', 'Next'],
  [S.ready, '', 'Next'],
  [S.working, 'now', 'Builder 1 · building'],
  [S.blocked, 'now', 'Asked a question'],
  [S.inReview, 'now', 'In review'],
  [S.sentBack, 'now', 'Sent back'],
  [S.approved, '', 'Ready to accept'],
  [S.landing, 'now', 'Accepting'],
  [S.landed, 'done', 'Accepted'],
  [S.failed, '', 'Failed'],
];

test('every task state has its mark and words', () => {
  assert.deepEqual(STATES.map(s => s[0]).sort(), Object.values(S).sort());
  for (const [state, look, words] of STATES) {
    // A task not started says "Next" only while the builder is on another one.
    const other = words === 'Next' ? [task(2, { state: S.working })] : [];
    assert.deepEqual(rows(run([task(1, { state, member: 'b1' }), ...other]))[0], { look, words }, state);
  }
  assert.match(tasksHtml(run([task(1, { state: S.landed })]), { folded: false }), /class="tm-tmark"><svg/);
});

test('who works on a task has its agent\'s badge, and an accepted task its lines', () => {
  const html = tasksHtml(run([task(1, { state: S.working, member: 'b1' }), task(2, { state: S.landed, member: 'b1', changes: { files: 2, added: 12, removed: 3 } }), task(3)]), { folded: false });
  const [, working, accepted, waiting] = html.split('<div class="tm-trow');
  assert.ok(working.includes('tm-agent') && !working.includes('tm-tlines'));
  assert.match(accepted, /tm-tlines">[^]*\+12[^]*3</);
  assert.ok(!accepted.includes('tm-agent') && !waiting.includes('tm-agent') && !waiting.includes('tm-tlines'));
});

test('in review names who reviews now, not who holds the task', () => {
  const held = task(1, { state: S.inReview, member: 'b1' });
  const on = (...members) => rows(run([held], { members: [member('b1', 'builder', 'Builder 1', { task: 1 }), ...members] }))[0].words;
  assert.equal(on(member('r', 'reviewer', 'Reviewer', { task: 1 })), 'Reviewer · in review');
  assert.equal(on(member('r', 'reviewer', 'Reviewer'), member('s', 'reviewer', 'Security', { task: 1 })), 'Security · in review');
});

test("a specialist's review row says what it reviews until its specialist is on it", () => {
  const review = state => task(2, { role: 'reviewer', who: 'Security', after: [1], state });
  const of = (state, onIt) => rows(run([task(1, { state: S.inReview }), review(state)], { members: [member('s', 'reviewer', 'Security', { task: onIt ? 1 : null })] }))[1];
  assert.deepEqual(of(S.planned, false), { look: '', words: 'reviews #1' });
  assert.deepEqual(of(S.inReview, true), { look: 'now', words: 'Security · in review' });
  assert.deepEqual(of(S.inReview, false), { look: '', words: 'reviews #1' });
});

test('only what waits on you is marked for attention', () => {
  const ask = (number, forYou) => ({ id: `i${number}`, kind: 'question', task: number, forYou, answer: null });
  const r = run([task(1, { state: S.blocked }), task(2, { state: S.blocked })], { inbox: [ask(1, true), ask(2, false)] });
  assert.deepEqual(rows(r).map(x => x.look), ['now asks', 'now']);
});

test('what a waiting task says', () => {
  const tasks = [task(1, { state: S.landed }), task(2), task(3), task(4), task(5, { state: S.working })];
  const says = (number, after, over) => waitText(run(tasks), task(number, { after, ...over }));
  assert.equal(says(1, []), 'Next', 'the first task');
  assert.equal(says(3, [2]), '', 'only the one above');
  assert.equal(says(4, [2]), 'after #2', 'one further up');
  assert.equal(says(4, [2, 3]), 'after #2, #3', 'several');
  assert.equal(says(4, [1, 2]), 'after #2', 'accepted ones left out');
  assert.equal(says(3, [1, 2]), '', 'only the one above is left');
  assert.equal(says(2, [1]), 'Next', 'none left');
  assert.equal(says(4, [3], { role: 'reviewer' }), 'reviews #3', 'a review row');
});

test('"Next" is said only when a task could start and every builder is busy', () => {
  const says = (others, over = {}, more = {}) => waitText(run([task(1, { state: S.ready, ...over }), ...others], { team: { buildersAtOnce: 2 }, ...more }), task(1, { state: S.ready, ...over }));
  const held = (number, state, over = {}) => task(number, { state, ...over });
  assert.equal(says([]), '', 'both builders idle');
  assert.equal(says([held(2, S.working)]), '', 'one builder idle');
  assert.equal(says([held(2, S.working), held(3, S.inReview)]), 'Next', 'both busy');
  assert.equal(says([held(2, S.approved), held(3, S.landing)]), 'Next', 'a task holds its builder until it is accepted');
  assert.equal(says([held(2, S.landed), held(3, S.failed)]), '', 'accepted and failed tasks hold nobody');
  assert.equal(says([held(2, S.working, { role: 'designer' }), held(3, S.working)]), '', "the Designer is no builder");
  assert.equal(says([held(2, S.working, { role: 'designer' })], { role: 'designer' }), 'Next', 'one Designer, busy');
  assert.equal(says([held(2, S.working), held(3, S.working)], { role: 'designer' }), '', 'the Designer is idle');
  const security = task => ({ members: [member('s1', 'builder', 'Docs', { specialist: true, task })] });
  assert.equal(says([], { who: 'Docs' }, security(2)), 'Next', 'its specialist is busy');
  assert.equal(says([], { who: 'Docs' }, security(null)), '', 'its specialist is idle');
});

test('a run that is not running starts nothing, so no task says "Next"', () => {
  const ready = task(1, { state: S.ready });
  const says = state => waitText(run([ready, task(2, { state: S.working })], { state }), ready);
  assert.equal(says(RUN_STATE.running), 'Next');
  assert.equal(says(RUN_STATE.paused), '');
});

test('the heading counts the accepted tasks and, folded, names those worked on', () => {
  const r = run([task(1, { state: S.landed }), task(2, { state: S.working }), task(3, { state: S.inReview }), task(4)]);
  const folded = tasksHtml(r, { folded: true });
  assert.match(folded, /aria-expanded="false".*1 of 4 accepted/);
  assert.match(folded, /title="#2 Task 2, #3 Task 3"/);
  assert.doesNotMatch(folded, /tm-trow/);
  const open = tasksHtml(r, { folded: false });
  assert.match(open, /aria-expanded="true".*1 of 4 accepted/);
  assert.doesNotMatch(open, /tm-tasks-now/);
});

test('titles are escaped, in the row, its tooltip and the folded line', () => {
  const r = run([task(1, { title: '<img src=x "y">', state: S.working })]);
  for (const folded of [true, false]) {
    const html = tasksHtml(r, { folded });
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /title="[^"]*&lt;img src=x &quot;y&quot;&gt;"/);
  }
});
