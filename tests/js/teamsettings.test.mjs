// Tests for Settings › Teams' Save and Cancel, shown only while the team differs from what's saved, for the question
// before another team takes unsaved changes away, and for the team's own menu (js/settings/teams.js, js/teamswitch.js,
// js/teamform.js). Run with: node --test tests/js/teamsettings.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost, menuLabels, clickMenuRow, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { default: TEAMS } = await import(`${js}settings/teams.js`);
const { layer, body, page, setRedraw, SECTION } = await import(`${js}settings/page.js`);
const form = await import(`${js}teamform.js`);
const { switchTeam } = await import(`${js}teamswitch.js`);
const { SAVE_ANSWER } = await import(`${js}dialogs.js`);
const { teams } = await import(`${js}teamstate.js`);
const { receiveFromHost } = await import(`${js}host.js`);

const team = (id, name, extra = {}) => ({ id, name, builtIn: false, houseRules: '', buildersAtOnce: 2, costLimit: 10, sleepAfterMinutes: 60,
  asks: { plan: true, land: true, goal: true }, members: [{ role: 'builder', agent: 'claude', model: '', starts: 'perTask', instructions: null }], ...extra });
const bar = body.querySelector('.tm-save-bar');
const place = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };

/** The page as Settings draws it: the bar as its markup says, then the form. */
function draw() {
  body.innerHTML = TEAMS.html();
  bar.hidden = body.innerHTML.includes('class="tm-save-bar" hidden');
  form.drawForm(/** @type {any} */ (place));
}
beforeEach(() => {
  Object.assign(teams, { list: [team('a', 'Night shift'), team('b', 'Day shift')], roles: [], runs: [], loaded: true });
  layer.hidden = false;
  page.current = SECTION.teams;
  setRedraw(draw);
  form.stopEditing();
  form.editTeam('a');
  sentToHost.length = 0;
  closeMenus();
  draw();
});

const target = (matches, extra = {}) => ({ closest: s => ({ '.set-teams': {}, ...matches })[s] ?? null, matches: () => false, dataset: {}, classList: { contains: () => false }, ...extra });
const click = async (selector, dataset = {}, extra = {}) => { TEAMS.click(/** @type {any} */ ({ target: target({ [selector]: { dataset, ...extra } }) })); await settle(); };
const pick = id => click('.tm-team-list [data-tm-edit]', { tmEdit: id });
const type = (cls, value) => TEAMS.input(/** @type {any} */ ({ target: target({}, { value, classList: { contains: c => c === cls } }) }));
const written = () => sentToHost.filter(m => m.type === 'teams:save');
const answer = async (error = null) => { receiveFromHost({ type: 'team:done', requestId: written().at(-1).requestId, error }); await settle(); };

test('Save and Cancel show while something differs, and go when it is changed back by hand', async () => {
  assert.equal(bar.hidden, true);
  type('tm-team-name', 'Late shift');
  assert.equal(bar.hidden, false);
  type('tm-team-name', 'Night shift');
  assert.equal(bar.hidden, true);
  await click('[data-tm-ask]', { tmAsk: 'goal' });
  assert.equal(bar.hidden, false);
  await click('[data-tm-ask]', { tmAsk: 'goal' });
  assert.equal(bar.hidden, true);
});

test('Cancel brings the saved team back and hides them', async () => {
  type('tm-team-name', 'Late shift');
  await click('[data-tm-cancel]');
  assert.equal(bar.hidden, true);
  assert.ok(place.innerHTML.includes('value="Night shift"'));
});

test('they stay till a save is written, and after one that fails', async () => {
  type('tm-team-name', 'Late shift');
  await click('[data-tm-save]');
  await answer('the disk is full');
  assert.equal(form.hasChanges(), true);
  assert.equal(bar.hidden, false);
  await click('[data-tm-save]');
  teams.list = [team('a', 'Late shift'), team('b', 'Day shift')];
  await answer();
  assert.equal(bar.hidden, true);
});

test('a new team always shows them', async () => {
  await pick('');
  assert.equal(bar.hidden, false);
});

test('a team with no changes gives way at once, and so does a new one left as it was', async () => {
  const never = () => assert.fail('asked');
  let shown = 0;
  await switchTeam('b', () => { shown++; }, never);
  await switchTeam('', () => { shown++; }, never);
  await switchTeam('a', () => { shown++; }, never);
  assert.deepEqual([shown, form.editedId()], [3, 'a']);
});

test('changes are asked about first: Cancel keeps the team and what was typed, Don\'t save drops it', async () => {
  type('tm-team-name', 'Late shift');
  const asked = [];
  const ask = reply => async question => { asked.push(question.title); return reply; };
  await switchTeam('b', () => assert.fail('left'), ask(null));
  assert.deepEqual([form.editedId(), form.editedName()], ['a', 'Late shift']);
  await switchTeam('b', () => {}, ask(SAVE_ANSWER.discard));
  assert.deepEqual([form.editedId(), written().length], ['b', 0]);
  assert.deepEqual(asked, Array(2).fill('Save your changes to Late shift?'));
});

test('Save goes on once the team is written; a save that fails stays on it', async () => {
  type('tm-team-name', 'Late shift');
  let shown = 0;
  const go = () => switchTeam('b', () => { shown++; }, async () => SAVE_ANSWER.save);
  let gone = go();
  await settle();
  assert.equal(form.editedId(), 'a');
  await answer('the disk is full');
  await gone;
  assert.deepEqual([shown, form.editedId(), form.editedName()], [0, 'a', 'Late shift']);
  gone = go();
  await settle();
  await answer();
  await gone;
  assert.deepEqual([shown, form.editedId(), written().at(-1).team.name], [1, 'b', 'Late shift']);
});

test('something typed while that save is written keeps you on the team', async () => {
  type('tm-team-name', 'Late shift');
  const gone = switchTeam('b', () => assert.fail('left'), async () => SAVE_ANSWER.save);
  await settle();
  type('tm-team-name', 'Later shift');
  teams.list = [team('a', 'Late shift'), team('b', 'Day shift')];
  await answer();
  await gone;
  assert.deepEqual([form.editedId(), form.editedName(), form.hasChanges()], ['a', 'Later shift', true]);
});

test('right after Save another team waits for the answer, with no question: a failed save stays', async () => {
  const never = () => assert.fail('asked');
  type('tm-team-name', 'Late shift');
  for (const [error, at] of [['the disk is full', 'a'], [null, 'b']]) {
    await click('[data-tm-save]');
    const gone = switchTeam('b', () => {}, never);
    await answer(error);
    await gone;
    assert.equal(form.editedId(), at);
  }
});

test('picking the team already shown keeps its changes, with no question', async () => {
  type('tm-team-name', 'Late shift');
  await pick('a');
  assert.deepEqual([form.editedName(), form.hasChanges()], ['Late shift', true]);
});

test('the team\'s menu has Duplicate and Delete; a copy is a new team with no menu', async () => {
  const anchor = { nodeType: 1, matches: () => false, dataset: {}, classList: { add() {}, remove() {} }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), contains: () => false, closest: () => null, ownerDocument: globalThis.document, setAttribute() {}, focus() {} };
  assert.ok(place.innerHTML.includes('data-tm-more'));
  await click('[data-tm-more]', {}, anchor);
  assert.deepEqual(menuLabels(), ['Duplicate', 'Delete']);
  clickMenuRow('Duplicate');
  assert.equal(form.editedName(), 'Night shift copy');
  assert.equal(bar.hidden, false);
  assert.equal(form.losesChanges(), true);
  assert.ok(!place.innerHTML.includes('data-tm-more'));
});

test('house rules are one line till there are some; opening them is not a change', async () => {
  assert.match(place.innerHTML, /class="tm-rules"/);
  await click('[data-tm-open-rules]', {}, { closest: () => null });
  draw();
  assert.match(place.innerHTML, /class="tm-rules rules-open"/);
  assert.equal(bar.hidden, true);
  teams.list = [team('c', 'Ruled', { houseRules: 'Tests first.' })];
  form.editTeam('c');
  draw();
  assert.match(place.innerHTML, /class="tm-rules rules-open"/);
});
