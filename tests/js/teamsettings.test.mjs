// Tests for Settings › Teams' Teams tab: Save and Cancel, shown only while the team differs from what's saved, the
// question before another team or tab takes unsaved changes away, the team's menus, and the tabs
// (js/settings/teams.js, js/teamswitch.js, js/teamform.js, js/teamstab.js). Run with: node --test tests/js/teamsettings.test.mjs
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
const { setTab, openTab, TEAMS_TAB } = await import(`${js}teamtabs.js`);
const memberForm = await import(`${js}memberform.js`);

const planner = { id: 'm1', name: 'Planner', role: 'orchestrator', agent: 'claude', model: '', effort: 'high', starts: 'run', instructions: null };
const coder = { id: 'm2', name: 'Core builder', role: 'builder', agent: 'codex', model: '', effort: '', starts: 'task', instructions: null };
const line = m => ({ role: m.role, agent: m.agent, model: m.model, effort: m.effort, starts: m.starts, instructions: null, member: m.id });
const team = (id, name, extra = {}) => ({ id, name, builtIn: false, houseRules: '', buildersAtOnce: 2, costLimit: 10, sleepAfterMinutes: 60,
  asks: { plan: true, land: true, goal: true }, members: [line(coder)], ...extra });
const bar = body.querySelector('.tm-save-bar');
const place = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const anchor = { nodeType: 1, matches: () => false, dataset: {}, classList: { add() {}, remove() {} }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), contains: () => false, closest: () => null, ownerDocument: globalThis.document, setAttribute() {}, focus() {} };

/** The page as Settings draws it: the bar as its markup says, then the form. */
function draw() {
  body.innerHTML = TEAMS.html();
  bar.hidden = body.innerHTML.includes('class="tm-save-bar" hidden');
  form.drawForm(/** @type {any} */ (place));
}
beforeEach(() => {
  Object.assign(teams, { list: [team('a', 'Night shift'), team('b', 'Day shift')], members: [planner, coder], roles: [], runs: [], loaded: true });
  layer.hidden = false;
  page.current = SECTION.teams;
  setRedraw(draw);
  setTab(TEAMS_TAB.teams);
  form.stopEditing();
  form.editTeam('a');
  sentToHost.length = 0;
  closeMenus();
  draw();
});

const target = (matches, extra = {}) => ({ closest: s => ({ '.set-teams': {}, ...matches })[s] ?? null, matches: () => false, dataset: {}, classList: { contains: () => false }, ...extra });
const click = async (selector, dataset = {}, extra = {}) => { TEAMS.click(/** @type {any} */ ({ target: target({ [selector]: { dataset, ...extra } }) })); await settle(); };
const type = (cls, value) => TEAMS.input(/** @type {any} */ ({ target: target({}, { value, classList: { contains: c => c === cls } }) }));
const written = () => sentToHost.filter(m => m.type === 'teams:save');
const answer = async (error = null) => { receiveFromHost({ type: 'team:done', requestId: written().at(-1).requestId, error }); await settle(); };

test('the tabs count the teams and members, and the open one has its New button', () => {
  assert.match(body.innerHTML, /class="set-tab tm-tab on"[^>]*data-tm-tab="teams">Teams<span class="tm-tab-count">2</);
  assert.match(body.innerHTML, /data-tm-tab="members">Team members<span class="tm-tab-count">2</);
  assert.match(body.innerHTML, /data-tm-make[^>]*>.*New team</);
});

test('a team\'s row shows its member\'s name, role, agent and effort, and only Starts to pick', () => {
  assert.match(place.innerHTML, /<b>Core builder<\/b><small>Builder<\/small>/);
  assert.match(place.innerHTML, /Codex/);
  assert.match(place.innerHTML, /class="field tm-starts" aria-label="Starts"/);
  assert.equal((place.innerHTML.match(/<select/g) ?? []).length, 1);
  assert.match(place.innerHTML, /1 member</);
});

test('Save and Cancel show while something differs, and go when it is changed back by hand', async () => {
  assert.equal(bar.hidden, true);
  type('tm-house', 'Tests first.');
  assert.equal(bar.hidden, false);
  type('tm-house', '');
  assert.equal(bar.hidden, true);
  await click('[data-tm-ask]', { tmAsk: 'goal' });
  assert.equal(bar.hidden, false);
  await click('[data-tm-ask]', { tmAsk: 'goal' });
  assert.equal(bar.hidden, true);
});

test('a limit\'s - and + step it, never under its least', async () => {
  await click('[data-tm-step]', { tmStep: 'sleepAfterMinutes', tmBy: '1' });
  assert.equal(form.shownTeam().sleepAfterMinutes, 65);
  for (let i = 0; i < 3; i++) await click('[data-tm-step]', { tmStep: 'buildersAtOnce', tmBy: '-1' });
  assert.equal(form.shownTeam().buildersAtOnce, 1);
});

test('Cancel brings the saved team back and hides them', async () => {
  form.renameShown('Late shift');
  draw();
  await click('[data-tm-cancel]');
  assert.equal(bar.hidden, true);
  assert.equal(form.editedName(), 'Night shift');
});

test('they stay till a save is written, and after one that fails', async () => {
  form.renameShown('Late shift');
  await click('[data-tm-save]');
  await answer('the disk is full');
  assert.equal(form.hasChanges(), true);
  assert.equal(bar.hidden, false);
  await click('[data-tm-save]');
  teams.list = [team('a', 'Late shift'), team('b', 'Day shift')];
  await answer();
  assert.equal(bar.hidden, true);
});

test('a team is saved with each line as its member is now, linked by id', async () => {
  teams.members = [planner, { ...coder, model: 'gpt-5.5' }];
  type('tm-house', 'Tests first.');
  await click('[data-tm-save]');
  assert.deepEqual(written().at(-1).team.members.map(m => [m.member, m.model, m.starts]), [['m2', 'gpt-5.5', 'task']]);
});

test('a new team always shows them, and one without a builder is not written', async () => {
  await form.startNewTeam('Late shift', ['m1']);
  draw();
  assert.equal(bar.hidden, false);
  assert.equal(written().length, 0);
  void form.startNewTeam('Late shift', ['m1', 'm2']);
  assert.deepEqual(written().at(-1).team.members.map(m => m.member), ['m1', 'm2']);
});

test('a team with no changes gives way at once', async () => {
  const never = () => assert.fail('asked');
  let shown = 0;
  await switchTeam('b', () => { shown++; }, never);
  await switchTeam('a', () => { shown++; }, never);
  assert.deepEqual([shown, form.editedId()], [2, 'a']);
});

test('changes are asked about first: Cancel keeps the team and what was typed, Don\'t save drops it', async () => {
  form.renameShown('Late shift');
  const asked = [];
  const ask = reply => async question => { asked.push(question.title); return reply; };
  await switchTeam('b', () => assert.fail('left'), ask(null));
  assert.deepEqual([form.editedId(), form.editedName()], ['a', 'Late shift']);
  await switchTeam('b', () => {}, ask(SAVE_ANSWER.discard));
  assert.deepEqual([form.editedId(), written().length], ['b', 0]);
  assert.deepEqual(asked, Array(2).fill('Save your changes to Late shift?'));
});

test('Save goes on once the team is written; a save that fails stays on it', async () => {
  form.renameShown('Late shift');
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
  form.renameShown('Late shift');
  const gone = switchTeam('b', () => assert.fail('left'), async () => SAVE_ANSWER.save);
  await settle();
  form.renameShown('Later shift');
  teams.list = [team('a', 'Late shift'), team('b', 'Day shift')];
  await answer();
  await gone;
  assert.deepEqual([form.editedId(), form.editedName(), form.hasChanges()], ['a', 'Later shift', true]);
});

test('right after Save another team waits for the answer, with no question: a failed save stays', async () => {
  const never = () => assert.fail('asked');
  form.renameShown('Late shift');
  for (const [error, at] of [['the disk is full', 'a'], [null, 'b']]) {
    await click('[data-tm-save]');
    const gone = switchTeam('b', () => {}, never);
    await answer(error);
    await gone;
    assert.equal(form.editedId(), at);
  }
});

test('the team\'s name lists the teams, the one shown picked; picking it again keeps its changes', async () => {
  form.renameShown('Late shift');
  await click('[data-tm-pick-team]', {}, anchor);
  assert.deepEqual(menuLabels(), ['Night shift', 'Day shift']);
  clickMenuRow('Night shift');
  await settle();
  assert.deepEqual([form.editedName(), form.hasChanges()], ['Late shift', true]);
});

test('the team\'s menu has Rename, Duplicate and Delete; a copy not saved yet only Rename', async () => {
  await click('[data-tm-more]', {}, anchor);
  assert.deepEqual(menuLabels(), ['Rename', 'Duplicate', 'Delete']);
  clickMenuRow('Duplicate');
  assert.equal(form.editedName(), 'Night shift copy');
  assert.equal(bar.hidden, false);
  assert.equal(form.losesChanges(), true);
  assert.match(place.innerHTML, /data-tm-more data-tm-unsaved/);
  closeMenus();
  await click('[data-tm-more]', {}, { ...anchor, dataset: { tmUnsaved: '' } });
  assert.deepEqual(menuLabels(), ['Rename']);
});

test('a row\'s menu removes the member from the team, or edits it on the Team members tab', async () => {
  teams.list = [team('a', 'Night shift', { members: [line(planner), line(coder)] })];
  form.editTeam('a');
  draw();
  await click('[data-tm-line-more]', {}, { ...anchor, dataset: { tmLineMore: '0' } });
  assert.deepEqual(menuLabels(), ['Edit member', 'Remove from team']);
  clickMenuRow('Remove from team');
  assert.deepEqual(form.shownTeam().members.map(m => m.member), ['m2']);
  closeMenus();
  await click('[data-tm-line-more]', {}, { ...anchor, dataset: { tmLineMore: '0' } });
  clickMenuRow('Edit member');
  await settle();
  assert.equal(openTab(), TEAMS_TAB.teams, 'the team has changes: asked first, and the stub cancels');
  form.stopEditing();
  form.editTeam('a');
  await click('[data-tm-line-more]', {}, { ...anchor, dataset: { tmLineMore: '0' } });
  clickMenuRow('Edit member');
  await settle();
  assert.deepEqual([openTab(), memberForm.shownMember()?.id], [TEAMS_TAB.members, 'm1']);
});

test('house rules are always shown under the members', () => {
  teams.list = [team('c', 'Ruled', { houseRules: 'Tests first.' })];
  form.editTeam('c');
  draw();
  assert.ok(place.innerHTML.includes('\nTests first.</textarea>'));
  assert.ok(place.innerHTML.indexOf('House rules') > place.innerHTML.indexOf('tm-mem-table'));
});
