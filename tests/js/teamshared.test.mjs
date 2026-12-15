// Tests for tasks of a plan that change the same files, as the page shows them (src/Termilly.Desktop/wwwroot/js/teamshared.js,
// research/mockups/team-shared-files A): the box above the tasks, the line once you chose, and the notification center's card.
// Run with: node --test tests/js/teamshared.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';
import { run, item } from './fixtures/teamplan-run.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { planViewHtml, planReadHtml, planCardHtml } = await import(`${js}teamplan.js`);
const { splitText } = await import(`${js}teamshared.js`);
const { clickPlan } = await import(`${js}teamplanact.js`);

const tasks = [2, 4].map(number => ({ number, title: `Task ${number}`, details: '', doneWhen: '', files: [number === 2 ? 'js/<menu>.js' : './js/<menu>.js', `js/${number}.js`], role: 'builder', after: [], state: 'planned' }));
const shared = (/** @type {any} */ over = {}) => ({ tasks: [2, 4], files: ['js/<menu>.js'], written: ['js/<menu>.js', './js/<menu>.js'], choice: null, settled: false, ...over });
const planned = (/** @type {any[]} */ ...planShared) => /** @type {any} */ (run({ tasks, planShared, planQuestions: [] }));
const plan = (/** @type {any[]} */ ...planShared) => planViewHtml(planned(...planShared), item, () => '');

test('the box stands above the tasks, with its three buttons, and the file is marked in both tasks', () => {
  const html = plan(shared());
  assert.match(html, /tm-shared">[^]*#2 and #4 both change <code[^>]*>js\/&lt;menu&gt;\.js<\/code>[^]*may conflict when the second is accepted\.[^]*Make #4 wait for #2<[^]*Leave as is<[^]*Ask to split it<[^]*class="tm-ptask"/);
  assert.equal(html.match(/<mark>(?:\.\/)?js\/&lt;menu&gt;\.js<\/mark>, js\//g)?.length, 2);
  assert.ok(!html.includes('<menu>'));
});

test('a plan without any, also one from before, shows no box and no mark', () => {
  for (const html of [plan(), planViewHtml(/** @type {any} */ (run()), item, () => '')]) assert.doesNotMatch(html, /tm-shared|<mark>/);
});

test('three tasks run in order; more files are counted', () => {
  assert.match(plan(shared({ tasks: [2, 4, 5], files: ['a.js', 'b.js', 'c.js'] })), /#2, #4 and #5 all change <code[^>]*>a\.js<\/code> and 2 more files<[^]*Run them in order</);
  assert.match(plan(shared({ files: ['a.js', 'b.js'] })), /and 1 more file</);
});

test('once chosen it is a line with the way back; in order nothing is marked any more', () => {
  const ordered = plan(shared({ choice: 'inOrder', settled: true }));
  assert.match(ordered, /#4 waits for #2, so it starts with #2’s [^]*data-choice="">Undo</);
  assert.doesNotMatch(ordered, /class="tm-shared"|<mark>/);
  const left = plan(shared({ choice: 'asIs' }));
  assert.match(left, /run side by side[^]*data-choice="">Change</);
  assert.match(left, /<mark>/);
});

test('one that another choice settled says nothing', () => {
  for (const choice of [null, 'asIs']) assert.doesNotMatch(plan(shared({ choice, settled: true })), /tm-shared|<mark>/);
});

test('the plan to read once the run is on has no box', () => {
  assert.doesNotMatch(planReadHtml(planned(shared()), { view: 'map', label: 'Map' }), /tm-shared/);
});

test('the notification center\'s card says Approve leaves it as is, while nothing is chosen', () => {
  const card = (/** @type {any[]} */ ...s) => planCardHtml(planned(...s), item, false);
  assert.match(card(shared()), /2 tasks change the same file\. Approve leaves it as is\./);
  assert.match(card(shared({ files: ['a', 'b'] })), /2 tasks change the same files\. Approve leaves it as is\./);
  assert.match(card(shared(), shared({ tasks: [3, 5] })), /Some tasks change the same files\. Approve leaves them as they are\./);
  assert.doesNotMatch(card(shared({ choice: 'asIs' }), shared({ settled: true })), /change the same file/);
});

test('Ask to split it writes after what is typed, once, and sends nothing', () => {
  const ask = "Split the work so #2 and #4 don’t both change js/<menu>.js.";
  assert.equal(splitText(shared(), ''), ask);
  assert.equal(splitText(shared(), ' Keep it small. '), `Keep it small. ${ask}`);
  assert.equal(splitText(shared(), ask), ask);

  const field = { value: '', focused: false, focus() { this.focused = true; } };
  const button = /** @type {any} */ ({ dataset: { shared: '0' }, closest: () => ({ querySelector: () => field }) });
  const kept = /** @type {any[]} */ ([]);
  assert.equal(clickPlan(planned(shared()), button, 'splitShared', { draftOf: () => '', keepDraft: f => kept.push(f), redraw() {} }), true);
  assert.equal(field.value, ask);
  assert.ok(field.focused);
  assert.deepEqual(kept, [field]);
});
