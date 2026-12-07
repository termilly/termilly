// Tests for specialists in Settings › Teams (js/teamspecialist.js, js/teamform.js): added with empty instructions and a
// Yours chip, no Reset or Default changed, Termilly's part following Works as, a refused save opening on its field, and
// the line a team without a plan shows. Run with: node --test tests/js/teamspecialist.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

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

test('a refused save opens the specialist on the field the host names', async () => {
  for (const [field, cls] of [['name', 'tm-spec-name'], ['instructions', 'tm-instructions']]) {
    shown([...US, docs()]);
    type('tm-spec-when', 'x', 2);
    await click(on('[data-tm-save]'));
    receiveFromHost({ type: 'team:done', requestId: sent().requestId, error: 'Refused.', refused: { row: 2, field } });
    await new Promise(setImmediate);
    focused.length = 0;
    assert.ok(draw().includes('class="tm-editor" data-row="2"'));
    assert.deepEqual(focused, [`.tm-editor[data-row="2"] .${cls}`]);
  }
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
