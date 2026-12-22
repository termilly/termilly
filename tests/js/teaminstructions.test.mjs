// Tests for a team member's instructions in Settings › Teams › Team members (js/teaminstructions.js, js/memberform.js):
// the chip's states, Reset only when edited, Default changed's choices, and another role keeping your text.
// Run with: node --test tests/js/teaminstructions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const form = await import(`${js}memberform.js`);
const { membersViewHtml } = await import(`${js}memberformview.js`);
const { teams } = await import(`${js}teamstate.js`);

const OURS = 'Change only what the task needs.';
const BEFORE = 'Change what the task needs.';
const MINE = 'Run the tests before you report.';
const TERMILLY = 'You are a builder.\nCall report_task.';

const builder = (extra = {}) => ({ id: 'm1', name: 'Coder', role: 'builder', agent: 'claude', model: '', effort: '', starts: 'task', instructions: null, ...extra });

/** The member's form as drawn. */
function shown(member, { version = 1 } = {}) {
  const role = name => ({ role: name, current: { version, release: '1.12.0', text: name === 'builder' ? OURS : 'Review it.' },
    earlier: version > 1 ? [{ version: 1, release: '1.11.0', text: BEFORE }] : [], termilly: TERMILLY });
  Object.assign(teams, { list: [], members: [member], roles: [role('builder'), role('reviewer')], loaded: true });
  form.editMember(member.id);
  return draw();
}
const draw = () => membersViewHtml(form.shownMember(), { isNew: form.isNewMember(), using: form.teamsOfShown() });
/** A target that answers closest() for one selector. */
const on = (selector, dataset = {}) => ({ closest: s => (s === selector ? { dataset } : null), dataset: {} });
const click = async target => { await form.clickMember(/** @type {any} */ (target)); return draw(); };
const typeInstructions = value => form.inputMember(/** @type {any} */ ({ value, dataset: { mfField: 'instructions' }, classList: { contains: () => false }, matches: () => true }), null);
const pick = (cls, value) => form.inputMember(/** @type {any} */ ({ value, dataset: {}, classList: { contains: c => c === cls }, matches: () => false }), null);
const chip = html => /class="tm-instr-chip[^"]*">([^<]+)</.exec(html)?.[1];
const resetShown = html => /data-tm-reset-head>/.test(html);
async function saved() {
  sentToHost.length = 0;
  await form.clickMember(/** @type {any} */ (on('[data-mf-save]')));
  return sentToHost.find(m => m.type === 'members:save').member;
}

test('the chip says Default, Edited or Default changed', () => {
  assert.equal(chip(shown(builder(), { version: 2 })), 'Default');
  assert.equal(chip(shown(builder({ instructions: MINE, defaultVersion: 2 }), { version: 2 })), 'Edited');
  assert.equal(chip(shown(builder({ instructions: MINE, defaultVersion: 1 }), { version: 2 })), 'Default changed');
});

test('the field holds our default, and Reset to default shows only once it is edited', async () => {
  let html = shown(builder());
  assert.ok(html.includes(`\n${OURS}</textarea>`));
  assert.equal(resetShown(html), false);

  typeInstructions(MINE);
  html = draw();
  assert.equal(chip(html), 'Edited');
  assert.equal(resetShown(html), true);

  html = await click(on('[data-tm-reset]'));
  assert.equal(chip(html), 'Default');
  assert.equal(resetShown(html), false);
});

test('our text typed back, or none, counts as ours', () => {
  shown(builder({ instructions: MINE, defaultVersion: 1 }));
  for (const text of [`  ${OURS}\n`, '   ']) {
    typeInstructions(MINE);
    typeInstructions(text);
    assert.equal(chip(draw()), 'Default');
  }
});

test('Default changed shows our old and new text; Keep mine stores the current version', async () => {
  let html = shown(builder({ instructions: MINE, defaultVersion: 1 }), { version: 2 });
  assert.ok(html.includes(`- ${BEFORE}`) && html.includes(`+ ${OURS}`) && html.includes('in 1.12.0'));

  html = await click(on('[data-tm-keep]'));
  assert.equal(chip(html), 'Edited');
  assert.ok(!html.includes('tm-notice'));
  const member = await saved();
  assert.deepEqual([member.instructions, member.defaultVersion], [MINE, 2]);
});

test('Use the new default resets to ours', async () => {
  shown(builder({ instructions: MINE, defaultVersion: 1 }), { version: 2 });
  const html = await click(on('[data-tm-reset]'));
  assert.equal(chip(html), 'Default');
  assert.ok(form.memberHasChanges());
});

test('another role keeps the text, with that role\'s current version, and its default start', async () => {
  shown(builder({ instructions: MINE, defaultVersion: 1 }), { version: 2 });
  pick('mf-role', 'reviewer');
  assert.equal(chip(draw()), 'Edited');
  const member = await saved();
  assert.deepEqual([member.role, member.defaultVersion, member.starts], ['reviewer', 2, 'commit']);
});
