// Tests for the task rows of a run's page (src/Termilly.Desktop/wwwroot/js/teamtasks.js): every state's mark and
// words, what a waiting task says, and the heading.
// Run with: node --test tests/js/teamtasks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { tasksHtml, waitText } = await import(`${js}/teamtasks.js`);
const { TEAM_TASK_STATE: S } = await import(`${js}/constants.js`);

const member = (id, role, name, over = {}) => ({ id, role, name, state: 'working', task: null, ...over });
const task = (number, over = {}) => ({ number, title: `Task ${number}`, role: 'builder', after: [], state: S.planned, member: null, ...over });
const run = (tasks, over = {}) => ({ id: 'r1', members: [member('b1', 'builder', 'Builder 1'), member('r', 'reviewer', 'Reviewer')], tasks, inbox: [], ...over });

/** Each row's classes and the words on its right. */
const rows = r => [...tasksHtml(r, { folded: false }).matchAll(/<div class="tm-trow([^"]*)">.*?<span class="tm-twords">([^<]*)<\/span>/g)]
  .map(m => ({ look: m[1].trim(), words: m[2] }));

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
    assert.deepEqual(rows(run([task(1, { state, member: 'b1' })])), [{ look, words }], state);
  }
  assert.match(tasksHtml(run([task(1, { state: S.landed })]), { folded: false }), /class="tm-tmark"><svg/);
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
  const tasks = [task(1, { state: S.landed }), task(2), task(3), task(4)];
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
