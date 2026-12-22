// Tests for Settings › Teams › Team members (js/memberform.js, js/memberformview.js, js/memberstab.js,
// js/teammembersopen.js): the teams a change reaches, saving a new member and taking the id the host gave it, Reset,
// Delete naming the teams that lose it, the question before another member takes unsaved changes away, and opening the
// tab from another window. Run with: node --test tests/js/memberform.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost, menuLabels, clickMenuRow, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { default: TEAMS } = await import(`${js}settings/teams.js`);
const { layer, body, page, setRedraw, SECTION } = await import(`${js}settings/page.js`);
const form = await import(`${js}memberform.js`);
const teamForm = await import(`${js}teamform.js`);
const { mayLeave, MEMBER_DRAFT } = await import(`${js}teamswitch.js`);
const { openMember } = await import(`${js}teammembersopen.js`);
const { setTab, openTab, TEAMS_TAB } = await import(`${js}teamtabs.js`);
const { SAVE_ANSWER } = await import(`${js}dialogs.js`);
const { teams } = await import(`${js}teamstate.js`);
const { receiveFromHost } = await import(`${js}host.js`);

const planner = { id: 'm1', name: 'Planner', role: 'orchestrator', agent: 'claude', model: '', effort: 'high', starts: 'run', instructions: null };
const coder = { id: 'm2', name: 'Core builder', role: 'builder', agent: 'claude', model: 'opus', effort: 'low', starts: 'task', instructions: null };
const line = m => ({ role: m.role, agent: m.agent, model: m.model, starts: m.starts, member: m.id });
const team = (id, name, members) => ({ id, name, members: members.map(line), asks: { plan: true, land: true, goal: true }, buildersAtOnce: 1, costLimit: 0, sleepAfterMinutes: 0 });
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const anchor = { nodeType: 1, matches: () => false, dataset: {}, classList: { add() {}, remove() {} }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), contains: () => false, closest: () => null, ownerDocument: globalThis.document, setAttribute() {}, focus() {} };
const target = (matches, extra = {}) => ({ closest: s => ({ '.set-teams': {}, ...matches })[s] ?? null, matches: () => false, dataset: {}, classList: { contains: () => false }, ...extra });
const click = async (selector, dataset = {}, extra = {}) => { TEAMS.click(/** @type {any} */ ({ target: target({ [selector]: { dataset, ...extra } }) })); await settle(); };
const typeName = value => form.inputMember(/** @type {any} */ ({ value, dataset: { mfField: 'name' }, classList: { contains: () => false }, matches: () => false }), null);
const pick = (cls, value) => form.inputMember(/** @type {any} */ ({ value, dataset: {}, classList: { contains: c => c === cls }, matches: () => false }), null);
const saves = () => sentToHost.filter(m => m.type === 'members:save');
const done = async (requestId, error = null) => { receiveFromHost({ type: 'team:done', requestId, error }); await settle(); };

beforeEach(() => {
  Object.assign(teams, { list: [team('a', 'Full team', [planner, coder]), team('b', 'Build only', [coder])], members: [planner, coder], roles: [], runs: [], loaded: true });
  layer.hidden = false;
  page.current = SECTION.teams;
  setRedraw(() => { body.innerHTML = TEAMS.html(); });
  setTab(TEAMS_TAB.members);
  teamForm.stopEditing();
  form.editMember('m2');
  sentToHost.length = 0;
  closeMenus();
  body.innerHTML = TEAMS.html();
});

test('the list has every member, the one shown marked, and its form says which teams a change reaches', () => {
  assert.match(body.innerHTML, /class="mf-pick" data-mf-pick="m1"/);
  assert.match(body.innerHTML, /class="mf-pick on" data-mf-pick="m2"/);
  assert.match(body.innerHTML, /Changes apply to 2 teams/);
  assert.match(body.innerHTML, /data-mf-team="a">.*Full team<\/button><button class="mf-chip" data-mf-team="b">/);
  assert.match(body.innerHTML, /Save changes/);
});

test('another agent drops the model and effort; another model drops an effort it doesn\'t take', () => {
  pick('mf-agent', 'codex');
  assert.deepEqual([form.shownMember().model, form.shownMember().effort], ['', '']);
  form.editMember('m2');
  pick('mf-model', 'haiku');
  assert.equal(form.shownMember().effort, '', 'no efforts known for it yet');
});

test('Reset brings the saved member back', async () => {
  typeName('Builder two');
  assert.equal(form.memberHasChanges(), true);
  await click('[data-mf-reset]');
  assert.deepEqual([form.shownMember().name, form.memberHasChanges()], ['Core builder', false]);
});

test('a new member is sent with no id and takes the one the host gave it, found by its name', async () => {
  await click('[data-tm-make]', {}, anchor);
  assert.deepEqual(menuLabels(), ['Member', 'Specialist']);
  clickMenuRow('Member');
  await settle();
  assert.equal(form.isNewMember(), true);
  assert.match(TEAMS.html(), /Can be added to teams once it’s saved/);
  typeName('Tester');
  await click('[data-mf-save]');
  const [{ requestId, member }] = saves();
  assert.deepEqual([member.id, member.name], ['', 'Tester']);
  teams.members = [planner, coder, { ...member, id: 'm9' }];
  await done(requestId);
  assert.deepEqual([form.shownMember().id, form.isNewMember(), form.memberHasChanges()], ['m9', false, false]);
});

test('a save that fails keeps the changes', async () => {
  typeName('Builder two');
  await click('[data-mf-save]');
  await done(saves()[0].requestId, 'the disk is full');
  assert.deepEqual([form.shownMember().name, form.memberHasChanges()], ['Builder two', true]);
});

test('Delete asks first, naming the teams that lose the member', async () => {
  await click('[data-mf-more]', {}, anchor);
  assert.deepEqual(menuLabels(), ['Delete']);
  clickMenuRow('Delete');
  await settle();
  const asked = globalThis.document.body.children.findLast(c => c.className === 'modal-layer')?.innerHTML ?? '';
  assert.match(asked, /Delete Core builder\?/);
  assert.match(asked, /taken out of these teams/);
  assert.match(asked, /<li>Full team<\/li><li>Build only<\/li>/);
});

test('another member with changes is asked about first; Don\'t save drops them', async () => {
  typeName('Builder two');
  assert.equal(await mayLeave(MEMBER_DRAFT, async () => null), false);
  assert.equal(form.shownMember().name, 'Builder two');
  assert.equal(await mayLeave(MEMBER_DRAFT, async () => SAVE_ANSWER.discard), true);
});

test('a team\'s chip opens it on the Teams tab', async () => {
  await click('[data-mf-team]', { mfTeam: 'b' });
  assert.deepEqual([openTab(), teamForm.editedId()], [TEAMS_TAB.teams, 'b']);
});

test('another window opens the tab on a member, the first for an unknown one, or on a new member', async () => {
  setTab(TEAMS_TAB.teams);
  assert.equal(await openMember('m1'), true);
  assert.deepEqual([openTab(), form.shownMember().id], [TEAMS_TAB.members, 'm1']);
  await openMember('nobody');
  assert.equal(form.shownMember().id, 'm1');
  form.editMember('m2');
  await openMember();
  assert.equal(form.shownMember().id, 'm1');
  await openMember(null, { new: true });
  assert.deepEqual([form.isNewMember(), form.shownMember().name], [true, '']);
});
