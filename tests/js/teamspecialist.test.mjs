// Tests for specialists in Settings › Teams (js/teamspecialist.js, js/memberform.js, js/teamform.js): made from New
// member with empty instructions and a Yours chip, no Reset or Default changed, Termilly's part following Works as, a
// refused save focusing its field, and what a team without a plan says. Run with: node --test tests/js/teamspecialist.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost, made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const form = await import(`${js}memberform.js`);
const teamForm = await import(`${js}teamform.js`);
const { membersViewHtml } = await import(`${js}memberformview.js`);
const { teams } = await import(`${js}teamstate.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { membersInWords } = await import(`${js}teammembers.js`);
const { teamLineHtml } = await import(`${js}teamstartadd.js`);

const member = (role, extra = {}) => ({ role, agent: 'claude', model: '', starts: 'task', ...extra });
const docs = (extra = {}) => member('builder', { instructions: 'Write docs.', specialist: { name: 'Docs writer', files: ['docs/**'] }, ...extra });
const saved = (id, name, extra) => ({ id, name, effort: '', ...extra });
const role = name => ({ role: name, current: { version: 1, release: '1.12.0', text: 'Ours.' }, earlier: [], termilly: `You are a ${name}.` });
Object.assign(teams, { list: [], members: [], roles: [role('orchestrator'), role('builder'), role('reviewer')], loaded: true });

const draw = () => membersViewHtml(form.shownMember(), { isNew: form.isNewMember(), using: form.teamsOfShown() });
function newOne() {
  form.newMember(form.MEMBER_KIND.specialist);
  return draw();
}
function showSaved(m) {
  teams.members = [m];
  form.editMember(m.id);
  return draw();
}
const on = (selector, dataset = {}) => ({ closest: s => (s === selector ? { dataset } : null), dataset: {} });
const click = async target => { await form.clickMember(/** @type {any} */ (target)); return draw(); };
const field = (value, extra) => ({ value, dataset: {}, classList: { contains: () => false }, matches: () => false, ...extra });
const typeField = (name, value) => form.inputMember(/** @type {any} */ (field(value, { dataset: { mfField: name } })), null);
const typeClass = (cls, value) => form.inputMember(/** @type {any} */ (field(value, { classList: { contains: c => c === cls }, matches: () => true })), null);
const sent = () => sentToHost.findLast(m => m.type === 'members:save');

test('New member › Specialist is empty, with a Yours chip, no Reset and no Default changed', () => {
  const html = newOne();
  assert.match(html, /tm-instr-chip edited">Yours</);
  assert.match(html, /data-mf-field="instructions" aria-label="Instructions" rows="3" spellcheck="false">\n<\/textarea>/);
  assert.ok(!html.includes('data-tm-reset') && !html.includes('tm-notice'));
  assert.ok(html.includes('data-tm-works="builder" class="on"') && html.includes('Tasks given to it'));
  assert.ok(html.includes('<h3>New member</h3>') && html.includes('Save member'));
});

test('an imported one is called by its file', () => {
  assert.match(showSaved(saved('s1', 'Docs writer', docs({ specialist: { name: 'Docs writer', importedFrom: 'docs-writer.md' } }))), />docs-writer\.md</);
});

test('its fields are saved with it, the name as the member\'s', async () => {
  newOne();
  typeField('name', 'Docs writer');
  typeClass('tm-spec-when', 'Docs pages');
  typeClass('tm-spec-files', 'docs/**, README.md,');
  typeField('instructions', 'Ours.');
  sentToHost.length = 0;
  await click(on('[data-mf-save]'));
  const { member: m } = sent();
  assert.deepEqual([m.id, m.name, m.instructions], ['', 'Docs writer', 'Ours.']);
  assert.deepEqual(m.specialist, { name: 'Docs writer', when: 'Docs pages', files: ['docs/**', 'README.md'] });
});

test('Termilly\'s part, the files field, what starts it and Reviews every task follow Works as', async () => {
  let html = showSaved(saved('s1', 'Docs writer', docs()));
  assert.ok(html.includes('You are a builder.') && html.includes('Files it may change') && !html.includes('data-tm-every'));
  html = await click(on('[data-tm-works]', { tmWorks: 'reviewer' }));
  assert.ok(html.includes('You are a reviewer.') && !html.includes('Files it may change'));
  assert.ok(html.includes('Commits it\'s given'));
  assert.match(html, /role="switch" aria-checked="false" data-tm-every/);
  html = await click(on('[data-tm-every]'));
  assert.match(html, /aria-checked="true" data-tm-every/);
  sentToHost.length = 0;
  await click(on('[data-mf-save]'));
  assert.deepEqual([sent().member.role, sent().member.starts, sent().member.specialist.everyTask], ['reviewer', 'commit', true]);
});

/** Saves, and returns the host's refusal of that save, to be delivered when the test likes. */
async function refusedSave(fieldName) {
  // The stub's remove() leaves a note where it is, and the cap on notes would wait for it to go for ever.
  for (const el of made) el.children.length = 0;
  await click(on('[data-mf-save]'));
  const { requestId } = sent();
  return async () => {
    receiveFromHost({ type: 'team:done', requestId, error: 'Refused.', refused: { row: 0, field: fieldName } });
    await new Promise(setImmediate);
  };
}

for (const fieldName of ['name', 'instructions']) {
  test(`a save refused for its ${fieldName} focuses that field, once`, async () => {
    newOne();
    typeClass('tm-spec-when', 'x');
    const answer = await refusedSave(fieldName);
    assert.equal(form.mayRedrawMember(true), false);
    await answer();
    assert.equal(form.mayRedrawMember(true), true);
    const focused = [];
    form.focusRefused(/** @type {any} */ ({ querySelector: s => ({ focus: () => focused.push(s) }) }));
    assert.deepEqual(focused, [`[data-mf-field="${fieldName}"]`]);
    assert.equal(form.mayRedrawMember(true), false);
  });
}

test('a specialist is not the Builder a team needs, and without an Orchestrator the team says it gets no tasks', () => {
  teams.members = [saved('o', 'Planner', member('orchestrator')), saved('s', 'Docs writer', docs()), saved('b', 'Coder', member('builder'))];
  const team = { id: 't', name: 'Mine', asks: { plan: true, land: true, goal: true }, buildersAtOnce: 1, costLimit: 1, sleepAfterMinutes: 1,
    members: [{ ...member('orchestrator'), member: 'o' }, { ...docs(), member: 's' }] };
  teams.list = [team];
  teamForm.editTeam('t');
  sentToHost.length = 0;
  void teamForm.saveShown();
  assert.equal(sentToHost.find(m => m.type === 'teams:save'), undefined);
  const main = { innerHTML: '', querySelectorAll: () => [] };
  teamForm.drawForm(/** @type {any} */ (main));
  assert.ok(!main.innerHTML.includes('tm-no-plan'));
  teamForm.removeLine(0);
  teamForm.addMembers(['b']);
  teamForm.drawForm(/** @type {any} */ (main));
  assert.ok(main.innerHTML.includes('tm-no-plan') && main.innerHTML.includes('Docs writer'));
});

test('the members in words use a specialist\'s name', () => {
  const team = /** @type {any} */ ({ name: 'Mine', buildersAtOnce: 2, members: [member('builder'), docs()] });
  assert.equal(membersInWords(team).all, '3 members: 2 build, 1 Docs writer');
  assert.match(teamLineHtml(team), /Mine: Builder, Docs writer</);
});

test('a specialist named like what a role does stays its own entry, spelled as saved', () => {
  const lower = name => docs({ specialist: { name } });
  const team = /** @type {any} */ ({ name: 'Mine', buildersAtOnce: 1, members: [member('builder'), lower('build'), lower('docs writer')] });
  assert.equal(membersInWords(team).all, '3 members: 1 build, 1 build, 1 docs writer');
  assert.match(teamLineHtml(team), /Mine: Builder, build, docs writer</);
});
