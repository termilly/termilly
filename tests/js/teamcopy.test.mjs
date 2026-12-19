// Tests for saving a built-in team in Settings › Teams (js/teamform.js, js/teamcopy.js): it becomes your copy, shown in
// its place, and the built-in one is never written. Run with: node --test tests/js/teamcopy.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const form = await import(`${js}teamform.js`);
const { teams } = await import(`${js}teamstate.js`);
const { receiveFromHost } = await import(`${js}host.js`);

const team = (id, name, builtIn) => ({ id, name, builtIn, houseRules: '', buildersAtOnce: 1, costLimit: 10, sleepAfterMinutes: 60,
  asks: { plan: true, land: true, goal: true }, members: [{ role: 'builder', agent: 'claude', model: '', starts: 'perTask', instructions: null }] });
const FULL = team('full', 'Full team', true);

/** Shows a team of these. */
function show(list, id = list[0].id) {
  Object.assign(teams, { list: structuredClone(list), roles: [], loaded: true });
  form.stopEditing();
  form.editTeam(id);
  sentToHost.length = 0;
}
const on = (selector, dataset = {}) => ({ closest: s => (s === selector ? { dataset } : null), dataset: {} });
const click = selector => form.clickForm(/** @type {any} */ (on(selector, { tmAsk: 'goal' })));
const change = () => click('[data-tm-ask]');
const rename = value => form.inputForm(/** @type {any} */ ({ value, dataset: {}, classList: { contains: c => c === 'tm-team-name' }, closest: () => null }));
const written = () => sentToHost.filter(m => m.team).map(m => m.team);
// A write left unanswered would hold its copy's name in the next test.
afterEach(async () => {
  for (const { requestId } of sentToHost.filter(m => m.team)) receiveFromHost({ type: 'team:done', requestId, error: null });
  await new Promise(r => setImmediate(r));
  // The page stub's remove() leaves a note in its list, so trimming the notes would never end.
  for (const area of globalThis.document.body.children) area.children.length = 0;
});
async function save() {
  await click('[data-tm-save]');
  return written().at(-1);
}

test('a changed built-in team is saved as your copy, which is then the one shown', async () => {
  show([FULL]);
  await change();
  const copy = await save();
  assert.equal(copy.name, 'Full team (yours)');
  assert.notEqual(copy.id, 'full');
  assert.equal(copy.builtIn, false);
  assert.equal(copy.asks.goal, false);
  assert.equal(form.editedId(), copy.id);
  assert.equal(written().length, 1);
  assert.deepEqual(teams.list, [FULL]);
});

test('a name already taken gets a number', async () => {
  show([FULL, team('a', 'Full team (yours)', false), team('b', 'Full team (yours) 2', false)]);
  await change();
  assert.equal((await save()).name, 'Full team (yours) 3');
});

test('a name you typed is the copy\'s, with a number when taken', async () => {
  show([FULL]);
  rename('Night shift');
  assert.equal((await save()).name, 'Night shift');
  show([FULL, team('a', 'Night shift', false)]);
  rename('Night shift');
  assert.equal((await save()).name, 'Night shift 2');
});

test('an unchanged built-in team writes nothing', async () => {
  show([FULL]);
  await change();
  await change();
  await save();
  assert.deepEqual(written(), []);
  assert.equal(form.editedId(), 'full');
  assert.equal(form.hasChanges(), false);
});

test('a built-in team an older version changed is saved in place', async () => {
  show([team('full', 'Full team', false)]);
  await change();
  const kept = await save();
  assert.deepEqual([kept.id, kept.name], ['full', 'Full team']);
});

test('a copy that could not be written leaves your changes on the built-in team', async () => {
  show([FULL]);
  await change();
  const { id } = await save();
  const { requestId } = sentToHost.find(m => m.team);
  receiveFromHost({ type: 'team:done', requestId, error: 'the disk is full' });
  await new Promise(r => setImmediate(r));
  assert.equal(form.editedId(), 'full');
  assert.equal(form.hasChanges(), true);
  const again = await save();
  assert.deepEqual([again.name, again.asks.goal], ['Full team (yours)', false]);
  assert.notEqual(again.id, id);
});

test('Save clicked again before the copy is written sends nothing more', async () => {
  for (const error of ['the disk is full', null]) {
    show([FULL]);
    await change();
    const { id } = await save();
    await save();
    assert.equal(written().length, 1);
    receiveFromHost({ type: 'team:done', requestId: sentToHost.find(m => m.team).requestId, error });
    await new Promise(r => setImmediate(r));
    assert.deepEqual([form.editedId(), form.hasChanges()], error ? ['full', true] : [id, false]);
  }
});

test('a copy still being written holds its name, also after the built-in team is picked again', async () => {
  show([FULL]);
  rename('Day shift');
  await save();
  form.editTeam('full');
  rename('Day shift');
  await save();
  assert.deepEqual(written().map(t => t.name), ['Day shift', 'Day shift 2']);
});
