// Tests for specialists in Settings › Teams (js/teamspecialist.js, js/teamform.js): added with empty instructions and a
// Yours chip, no Reset or Default changed, Termilly's part following Works as, a refused save opening on its field, and
// the line a team without a plan shows. Run with: node --test tests/js/teamspecialist.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost, made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const form = await import(`${js}teamform.js`);
const { teams } = await import(`${js}teamstate.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { membersInWords } = await import(`${js}teammembers.js`);
const { teamLineHtml } = await import(`${js}teamstartadd.js`);

const member = (role, extra = {}) => ({ role, agent: 'claude', model: '', starts: 'task', ...extra });
const docs = (extra = {}) => member('builder', { instructions: 'Write docs.', specialist: { name: 'Docs writer', files: ['docs/**'] }, ...extra });
const US = [member('orchestrator'), member('builder')];

function shown(members) {
  const role = name => ({ role: name, current: { version: 1, release: '1.12.0', text: 'Ours.' }, earlier: [], termilly: `You are a ${name}.` });
  const team = { id: `t${Math.random()}`, name: 'Mine', members, asks: { plan: true, land: true, goal: true }, buildersAtOnce: 1, costLimit: 1, sleepAfterMinutes: 1 };
  Object.assign(teams, { list: [team], roles: [role('orchestrator'), role('builder'), role('reviewer')], loaded: true });
  form.stopEditing();
  form.editTeam(team.id);
  return draw();
}
const focused = [];
function draw() {
  const main = { innerHTML: '', querySelectorAll: () => [], querySelector: sel => ({ focus: () => focused.push(sel) }) };
  form.drawForm(/** @type {any} */ (main));
  return main.innerHTML;
}
const on = (selector, dataset = {}) => ({ closest: s => (s === selector ? { dataset, closest: () => ({ dataset: { row: '2' } }) } : null), dataset: {} });
const click = async target => { await form.clickForm(/** @type {any} */ (target)); return draw(); };
function type(cls, value, row) {
  const rowEl = { dataset: { row: String(row) }, querySelector: () => null, closest: () => null };
  form.inputForm(/** @type {any} */ ({ value, dataset: {}, classList: { contains: c => c === cls }, closest: s => (s === '[data-row]' ? rowEl : null) }));
}
const sent = () => sentToHost.findLast(m => m.type === 'teams:save');

test('Add specialist opens an empty one with a Yours chip, no Reset and no Default changed', async () => {
  shown([...US]);
  const html = await click(on('[data-tm-add-specialist]'));
  assert.ok(html.includes('class="tm-editor" data-row="2"'));
  assert.match(html, /tm-instr-chip edited">Yours</);
  assert.match(html, /tm-instructions" rows="5" spellcheck="false">\n<\/textarea>/);
  assert.ok(!html.includes('data-tm-reset') && !html.includes('tm-notice'));
  assert.ok(html.includes('<small>a Builder</small>') && html.includes('Tasks given to it'));
});

test('an imported one is called by its file', () => {
  assert.match(shown([...US, docs({ specialist: { name: 'Docs writer', importedFrom: 'docs-writer.md' } })]), />docs-writer\.md</);
});

test('its fields are saved with it', async () => {
  shown([...US]);
  await click(on('[data-tm-add-specialist]'));
  type('tm-spec-name', 'Docs writer', 2);
  type('tm-spec-when', 'Docs pages', 2);
  type('tm-spec-files', 'docs/**, README.md,', 2);
  type('tm-instructions', 'Ours.', 2);
  sentToHost.length = 0;
  await click(on('[data-tm-save]'));
  const saved = sent().team.members[2];
  assert.equal(saved.instructions, 'Ours.');
  assert.deepEqual(saved.specialist, { name: 'Docs writer', when: 'Docs pages', files: ['docs/**', 'README.md'] });
});

test('Termilly\'s part, the files field and what starts it follow Works as', async () => {
  shown([...US, docs()]);
  let html = await click(on('[data-tm-instr]', { tmInstr: '2' }));
  assert.ok(html.includes('You are a builder.') && html.includes('Files it may change'));
  assert.match(html, /data-tm-contract aria-expanded="false"/);
  html = await click(on('[data-tm-works]', { tmWorks: 'reviewer' }));
  assert.ok(html.includes('You are a reviewer.') && !html.includes('Files it may change'));
  assert.ok(html.includes('<small>a Reviewer</small>') && html.includes('Commits it\'s given'));
});

/** Saves, and returns the host's refusal of that save, to be delivered when the test likes. */
async function refusedSave(row, field, error) {
  // The stub's remove() leaves a note where it is, and the cap on notes would wait for it to go for ever.
  for (const el of made) el.children.length = 0;
  await click(on('[data-tm-save]'));
  const { requestId } = sent();
  return async () => {
    receiveFromHost({ type: 'team:done', requestId, error, refused: { row, field } });
    await new Promise(setImmediate);
    focused.length = 0;
  };
}
const named = (name, instructions = 'Write docs.') => docs({ instructions, specialist: { name } });
const REFUSALS = [
  { what: 'a blank name', members: [named('')], row: 2, field: 'name', cls: 'tm-spec-name' },
  { what: 'blank instructions', members: [named('Docs writer', ' ')], row: 2, field: 'instructions', cls: 'tm-instructions' },
  { what: 'a name used twice', members: [named('Docs writer'), named('docs writer')], row: 3, field: 'name', cls: 'tm-spec-name' },
];

for (const { what, members, row, field, cls } of REFUSALS) {
  test(`a save refused for ${what} opens that specialist on its field`, async () => {
    shown([...US, ...members]);
    type('tm-spec-when', 'x', 2);
    await (await refusedSave(row, field, 'Refused.'))();
    assert.equal(/class="tm-editor" data-row="(\d+)"/.exec(draw())?.[1], String(row));
    assert.deepEqual(focused, [`.tm-editor[data-row="${row}"] .${cls}`]);
  });
}

test('a late refusal follows its specialist when a row above is removed', async () => {
  shown([...US, named('A'), named(''), named('C')]);
  type('tm-spec-when', 'x', 2);
  const answer = await refusedSave(3, 'name', 'Refused.');
  await click(on('[data-tm-remove]', { tmRemove: '2' }));
  await answer();
  assert.equal(/class="tm-editor" data-row="(\d+)"/.exec(draw())?.[1], '2');
  assert.deepEqual(focused, ['.tm-editor[data-row="2"] .tm-spec-name']);
});

test('a late refusal of a specialist that was removed opens nothing', async () => {
  shown([...US, named('A'), named(''), named('C')]);
  type('tm-spec-when', 'x', 2);
  const answer = await refusedSave(3, 'name', 'Refused.');
  await click(on('[data-tm-remove]', { tmRemove: '3' }));
  await answer();
  assert.equal(/class="tm-editor"/.test(draw()), false);
  assert.deepEqual(focused, []);
});

test('a refusal is drawn even with the keyboard in the form, once', async () => {
  shown([...US, named('')]);
  type('tm-spec-when', 'x', 2);
  const answer = await refusedSave(2, 'name', 'Refused.');
  assert.equal(form.mayRedraw(true), false);
  await answer();
  assert.equal(form.mayRedraw(true), true);
  draw();
  assert.equal(form.mayRedraw(true), false);
});

test('a specialist is not the Builder a team needs', async () => {
  shown([member('orchestrator'), docs()]);
  sentToHost.length = 0;
  await click(on('[data-tm-save]'));
  assert.equal(sent(), undefined);
});

test('without an Orchestrator the form says specialists get no tasks, and keeps them', () => {
  const line = html => /data-tm-nospec( hidden)?>/.exec(html)?.[1] ?? '';
  const html = shown([member('builder'), docs()]);
  assert.equal(line(html), '');
  assert.ok(html.includes('Docs writer'));
  assert.equal(line(shown([...US, docs()])), ' hidden');
  assert.equal(line(shown([member('builder')])), ' hidden');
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
