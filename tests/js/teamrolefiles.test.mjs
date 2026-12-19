// Tests for Import .md and Export .md in a member's editor (js/teamrolefiles.js): what a file fills, the model offered
// and not set, and what Export sends. Run with: node --test tests/js/teamrolefiles.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { applyRole, modelOfferHtml, clickRoleFiles } = await import(`${js}teamrolefiles.js`);
const { typeInstructions } = await import(`${js}teaminstructions.js`);
const { specialistEditorHtml, typeSpecialist } = await import(`${js}teamspecialist.js`);
const { teams } = await import(`${js}teamstate.js`);

teams.roles = [{ role: 'builder', current: { version: 2, release: '1.12.0', text: 'Ours.' }, earlier: [], termilly: 'You are a builder.' }];
const member = (extra = {}) => ({ role: 'builder', agent: 'claude', model: '', starts: 'task', ...extra });
const file = { file: 'docs.md', name: 'docs', description: 'Docs pages', model: 'sonnet', instructions: 'Write.' };

test('a specialist takes the name, when and instructions, and is called by the file', () => {
  const m = member({ instructions: '', specialist: { name: '', when: '' } });
  applyRole(m, file, typeInstructions);
  assert.equal(m.instructions, 'Write.');
  assert.deepEqual(m.specialist, { name: 'docs', when: 'Docs pages', importedFrom: 'docs.md' });
});

test('a file without frontmatter leaves a specialist its name and when', () => {
  const m = member({ instructions: '', specialist: { name: 'Mine', when: 'Always' } });
  applyRole(m, { file: 'a.md', instructions: 'Do.' }, typeInstructions);
  assert.deepEqual(m.specialist, { name: 'Mine', when: 'Always', importedFrom: 'a.md' });
});

test('our role takes only the instructions, as a copy of today\'s default', () => {
  const m = member({ instructions: 'Old.', defaultVersion: 1 });
  applyRole(m, file, typeInstructions);
  assert.deepEqual(m, member({ instructions: 'Write.', defaultVersion: 2 }));
});

test('the model is offered, not set, and only for an agent that lists it', () => {
  const m = member();
  applyRole(m, file, typeInstructions);
  assert.equal(m.model, '');
  assert.match(modelOfferHtml(m), /data-tm-use-model/);
  m.agent = 'codex';
  assert.equal(modelOfferHtml(m), '');
});

test('Export sends the form\'s instructions, never Termilly\'s part or house rules', () => {
  const team = { id: 't', houseRules: 'Rules.', members: [member()] };
  const button = { matches: s => s === '[data-tm-export]', closest: () => ({ dataset: { row: '0' } }) };
  sentToHost.length = 0;
  void clickRoleFiles(/** @type {any} */ ({ closest: () => button }), team, typeInstructions);
  const sent = { ...sentToHost[0] };
  delete sent.requestId;
  assert.deepEqual(sent, { type: 'roleFiles:export', teamId: 't', name: 'builder', description: 'builder', model: '', instructions: 'Ours.' });
});

test('a description of several lines is shown whole in the editor and exported as typed', async () => {
  const m = member({ instructions: '', specialist: { name: '', when: '' } });
  applyRole(m, { ...file, description: 'One\nTwo' }, typeInstructions);
  assert.match(specialistEditorHtml(m, 0, ''), /<textarea class="field tm-spec-when" rows="2">\nOne\nTwo<\/textarea>/);
  typeSpecialist(m, /** @type {any} */ ({ value: 'One\nTwo\nThree', classList: { contains: c => c === 'tm-spec-when' } }), null);
  const button = { matches: s => s === '[data-tm-export]', closest: () => ({ dataset: { row: '0' } }) };
  sentToHost.length = 0;
  void clickRoleFiles(/** @type {any} */ ({ closest: () => button }), { id: 't', members: [m] }, typeInstructions);
  assert.equal(sentToHost[0].description, 'One\nTwo\nThree');
});
