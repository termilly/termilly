// Tests for the saved goals list in Settings › Teams (src/Termilly.Desktop/wwwroot/js/savedgoals.js,
// savedgoalslist.js): what it draws, and the messages rename and delete send to the host.
// Run with: node --test tests/js/savedgoalslist.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

/** @type {(text: string) => void} */
let deliver = () => {};
/** @type {any[]} */
const sent = [];
/** What the host answers a write with: null for written, or why not. */
let failure = null;
const fromPage = text => {
  const message = JSON.parse(text);
  sent.push(message);
  if (message.type.startsWith('savedGoals:') && message.requestId) {
    queueMicrotask(() => deliver(JSON.stringify({ type: 'team:done', requestId: message.requestId, error: failure })));
  }
};
const nothing = () => {};
globalThis.window = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, addEventListener: nothing, external: { receiveMessage: cb => { deliver = cb; }, sendMessage: fromPage }, matchMedia: () => ({ matches: false, addEventListener: nothing }) };
globalThis.document = { documentElement: { dataset: {}, classList: { add: nothing, toggle: nothing } }, body: { dataset: {}, classList: { add: nothing, toggle: nothing } }, addEventListener: nothing, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
globalThis.localStorage = { getItem: () => null, setItem: nothing };

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { savedGoals, loadSavedGoals, renameSavedGoal, deleteSavedGoal } = await import(`${js}savedgoals.js`);
const { savedGoalsHtml, savedGoalsClick, savedGoalsTyped, renaming } = await import(`${js}savedgoalslist.js`);

const GOALS = [
  { id: 'g1', name: 'Bump dependencies', goal: 'Update packages', files: [], tasks: [], issues: [], teamId: 'full' },
  { id: 'g2', name: 'Fix <e2e>', goal: 'Fix them', files: [], tasks: [], issues: [], teamId: 'gone' },
];
const TEAMS = [{ id: 'full', name: 'Full team', members: [] }];
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const stateFromHost = goals => deliver(JSON.stringify({ type: 'savedGoals:state', goals }));
const target = (matches = {}) => ({ closest: selector => matches[selector] ?? null, dataset: {}, value: '' });
const withId = (selector, id) => ({ [selector]: { dataset: { sgId: id } } });

test("loadSavedGoals asks the host, and once its state is in it does not ask again", () => {
  sent.length = 0;
  loadSavedGoals();
  stateFromHost(GOALS);
  loadSavedGoals();
  assert.deepEqual(sent.map(m => m.type), ["savedGoals:load"]);
  assert.equal(savedGoals.loaded, true);
  assert.deepEqual(savedGoals.list.map(g => g.id), ['g1', 'g2']);
});

test('the list draws each goal with its name and its team, escaped; a team that is gone shows none', () => {
  const html = savedGoalsHtml(savedGoals.list, TEAMS);
  assert.match(html, /Saved goals/);
  assert.match(html, /Bump dependencies/);
  assert.match(html, /Full team/);
  assert.match(html, /Fix &lt;e2e&gt;/);
  assert.doesNotMatch(html, /gone/);
  assert.equal((html.match(/data-sg-rename=/g) ?? []).length, 2);
  assert.equal((html.match(/data-sg-delete=/g) ?? []).length, 2);
});

test('with no saved goals nothing is drawn', () => {
  assert.equal(savedGoalsHtml([], TEAMS), '');
});

test('rename sends the new name and resolves once written', async () => {
  sent.length = 0;
  failure = null;
  await renameSavedGoal('g1', 'Bump all');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'savedGoals:rename');
  assert.equal(sent[0].id, 'g1');
  assert.equal(sent[0].name, 'Bump all');
  assert.ok(sent[0].requestId);
});

test('delete sends the id; a write the host fails rejects with why', async () => {
  sent.length = 0;
  await deleteSavedGoal('g2');
  assert.equal(sent[0].type, 'savedGoals:delete');
  assert.equal(sent[0].id, 'g2');
  failure = 'The disk is full.';
  await assert.rejects(deleteSavedGoal('g2'), /The disk is full/);
  failure = null;
});

test('Rename turns the goal\'s name into a field; Save sends it, Cancel drops it', async () => {
  sent.length = 0;
  assert.equal(savedGoalsClick(target(withId('[data-sg-rename]', 'g1'))), true);
  assert.equal(renaming(), 'g1');
  assert.match(savedGoalsHtml(savedGoals.list, TEAMS), /<input class="field"[^>]*data-sg-name/);
  savedGoalsTyped('New name');
  const saved = savedGoalsClick(target({ ...withId('[data-sg-save]', 'g1') }));
  await settle();
  assert.equal(saved, true);
  assert.deepEqual(sent.map(m => [m.type, m.id, m.name]), [['savedGoals:rename', 'g1', 'New name']]);
  assert.equal(renaming(), null);
  savedGoalsClick(target(withId('[data-sg-rename]', 'g2')));
  savedGoalsClick(target({ '[data-sg-cancel]': { dataset: {} } }));
  assert.equal(renaming(), null);
});

test('an empty name is not sent', async () => {
  sent.length = 0;
  savedGoalsClick(target(withId('[data-sg-rename]', 'g1')));
  savedGoalsTyped('   ');
  savedGoalsClick(target(withId('[data-sg-save]', 'g1')));
  await settle();
  assert.equal(sent.length, 0);
});

test('clicks outside the list are not taken', () => {
  assert.equal(savedGoalsClick(target()), false);
});

test('a name typed is kept when the list is drawn again, and Save sends it', async () => {
  sent.length = 0;
  savedGoalsClick(target(withId('[data-sg-rename]', 'g1')));
  savedGoalsTyped('Typed name');
  const redrawn = savedGoalsHtml(savedGoals.list, TEAMS); // a team was selected: the section is drawn again
  assert.match(redrawn, /data-sg-name value="Typed name"/);
  savedGoalsClick(target(withId('[data-sg-save]', 'g1')));
  await settle();
  assert.deepEqual(sent.map(m => [m.type, m.id, m.name]), [['savedGoals:rename', 'g1', 'Typed name']]);
});
