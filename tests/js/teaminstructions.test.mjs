// Tests for House rules and each member's instructions in Settings › Teams (js/teaminstructions.js, js/teamform.js):
// the chip's states, Reset only when edited, one editor at a time, Termilly's part folded, Default changed's choices.
// Run with: node --test tests/js/teaminstructions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const form = await import(`${js}teamform.js`);
const { teams } = await import(`${js}teamstate.js`);

const OURS = 'Change only what the task needs.';
const BEFORE = 'Change what the task needs.';
const MINE = 'Run the tests before you report.';
const TERMILLY = 'You are a builder.\nCall report_task.';

const builder = (extra = {}) => ({ role: 'builder', agent: 'claude', model: '', starts: 'perTask', ...extra });

/** The form as drawn, for a team of these members. */
function shown(members, { version = 1, houseRules = '' } = {}) {
  const role = name => ({ role: name, current: { version, release: '1.12.0', text: name === 'builder' ? OURS : 'Review it.' },
    earlier: version > 1 ? [{ version: 1, release: '1.11.0', text: BEFORE }] : [], termilly: TERMILLY });
  const asks = { plan: true, land: true, goal: true };
  const team = { id: `t${Math.random()}`, name: 'Mine', members, asks, buildersAtOnce: 1, costLimit: 1, sleepAfterMinutes: 1, houseRules };
  Object.assign(teams, { list: [team], roles: [role('builder'), role('reviewer')], loaded: true });
  form.stopEditing();
  form.editTeam(team.id);
  return draw();
}
function draw() {
  const main = { innerHTML: '', querySelectorAll: () => [] };
  form.drawForm(/** @type {any} */ (main));
  return main.innerHTML;
}
/** A target that answers closest() for one selector. */
const on = (selector, dataset = {}, extra = {}) => ({ closest: s => (s === selector ? { dataset, ...extra } : null), dataset: {} });
const click = async target => { const drawn = await form.clickForm(/** @type {any} */ (target)); return { drawn, html: draw() }; };
const openRow = row => click(on('[data-tm-instr]', { tmInstr: String(row) }));
/** Types into a field of a row (or of the team, with none). */
function type(cls, value, row) {
  const rowEl = row === undefined ? null : { dataset: { row: String(row) }, querySelector: () => null, closest: () => null };
  form.inputForm(/** @type {any} */ ({ value, dataset: {}, classList: { contains: c => c === cls },
    closest: s => (s === '[data-row]' ? rowEl : null) }));
}
const chips = html => [...html.matchAll(/class="tm-instr-chip[^"]*">([^<]+)</g)].map(m => m[1]);
const resetShown = html => /data-tm-reset-head>/.test(html);
async function saved() {
  sentToHost.length = 0;
  await form.clickForm(/** @type {any} */ (on('[data-tm-save]')));
  return sentToHost.find(m => m.type.startsWith('team') && m.team).team;
}

test('the chip says Default, Edited or Default changed', () => {
  const html = shown([builder(), builder({ instructions: MINE, defaultVersion: 2 }), builder({ instructions: MINE, defaultVersion: 1 })], { version: 2 });
  assert.deepEqual(chips(html), ['Default', 'Edited', 'Default changed']);
});

test('the field holds our default, and Reset to default shows only once it is edited', async () => {
  shown([builder()]);
  let { html } = await openRow(0);
  assert.ok(html.includes(`\n${OURS}</textarea>`));
  assert.equal(resetShown(html), false);

  type('tm-instructions', MINE, 0);
  html = draw();
  assert.deepEqual(chips(html), ['Edited', 'Edited']);
  assert.equal(resetShown(html), true);

  ({ html } = await click(on('[data-tm-reset]')));
  assert.deepEqual(chips(html), ['Default', 'Default']);
  assert.equal(resetShown(html), false);
});

test('our text typed back, or none, counts as ours', async () => {
  shown([builder({ instructions: MINE, defaultVersion: 1 })]);
  await openRow(0);
  for (const text of [`  ${OURS}\n`, '   ']) {
    type('tm-instructions', MINE, 0);
    type('tm-instructions', text, 0);
    assert.deepEqual(chips(draw()), ['Default', 'Default']);
  }
});

test('one editor is open at a time, and the pen closes its own', async () => {
  shown([builder(), builder()]);
  const editors = html => [...html.matchAll(/class="tm-editor" data-row="(\d+)"/g)].map(m => m[1]);
  assert.deepEqual(editors((await openRow(0)).html), ['0']);
  assert.deepEqual(editors((await openRow(1)).html), ['1']);
  assert.deepEqual(editors((await openRow(1)).html), []);
  assert.equal(form.hasChanges(), false);
});

test('the editor stays with its member when a row above is removed', async () => {
  shown([builder(), builder({ instructions: MINE })]);
  await openRow(1);
  const { html } = await click(on('[data-tm-remove]', { tmRemove: '0' }));
  assert.ok(html.includes('class="tm-editor" data-row="0"'));
});

test('Termilly\'s part is a closed button row that opens in place, as Enter and Space press it', async () => {
  shown([builder()]);
  const { html } = await openRow(0);
  assert.match(html, /<button type="button" class="tm-contract-head" data-tm-contract aria-expanded="false">/);
  assert.match(html, /class="tm-contract-body" hidden><p>You are a builder\.<\/p>/);

  const attrs = {};
  const body = { hidden: true };
  const head = { setAttribute: (k, v) => { attrs[k] = v; }, querySelector: () => null, nextElementSibling: body };
  const target = { closest: s => (s === '[data-tm-contract]' ? head : null), dataset: {} };
  assert.equal(await form.clickForm(/** @type {any} */ (target)), false); // not drawn again, so focus stays
  assert.deepEqual([attrs['aria-expanded'], body.hidden], ['true', false]);
  assert.match(draw(), /aria-expanded="true">/);
});

test('Default changed shows our old and new text; Keep mine stores the current version', async () => {
  shown([builder({ instructions: MINE, defaultVersion: 1 })], { version: 2 });
  let { html } = await openRow(0);
  assert.ok(html.includes(`- ${BEFORE}`) && html.includes(`+ ${OURS}`) && html.includes('in 1.12.0'));

  ({ html } = await click(on('[data-tm-keep]')));
  assert.deepEqual(chips(html), ['Edited', 'Edited']);
  assert.ok(!html.includes('tm-notice'));
  const [member] = (await saved()).members;
  assert.deepEqual([member.instructions, member.defaultVersion], [MINE, 2]);
});

test('Use the new default resets to ours', async () => {
  shown([builder({ instructions: MINE, defaultVersion: 1 })], { version: 2 });
  await openRow(0);
  const { html } = await click(on('[data-tm-reset]'));
  assert.deepEqual(chips(html), ['Default', 'Default']);
  assert.ok(form.hasChanges());
});

test('another role keeps the text, with that role\'s current version', async () => {
  shown([builder({ instructions: MINE, defaultVersion: 1 })], { version: 2 });
  type('tm-role', 'reviewer', 0);
  assert.deepEqual(chips(draw()), ['Edited']);
  const html = draw();
  assert.ok(html.indexOf('House rules') < html.indexOf('tm-mem-table'));
});

test('House rules are typed above the members, and Start from and Duplicate carry them and instructions', async () => {
  shown([builder({ instructions: MINE, defaultVersion: 1 })], { houseRules: 'Tests first.' });
  assert.ok(draw().includes('\nTests first.</textarea>'));
  type('tm-house', 'Small commits.');
  await click(on('[data-tm-duplicate]'));
  const copy = await saved();
  assert.deepEqual([copy.houseRules, copy.members[0].instructions], ['Small commits.', MINE]);

  form.stopEditing();
  form.editTeam('');
  const fresh = await saved();
  assert.deepEqual([fresh.houseRules, fresh.members[0].instructions], ['Tests first.', MINE]);
});
