// Tests for a team's lines and the saved members they link (js/teamlines.js), a team's name (js/teampickmembers.js)
// and the effort meter (js/teameffort.js). Run with: node --test tests/js/teamlines.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { addable, lineOf, shownLine, lineName, teamsUsing } = await import(`${js}teamlines.js`);
const { nameProblem } = await import(`${js}teampickmembers.js`);
const { effortMeterHtml, effortChoices } = await import(`${js}teameffort.js`);
const { teams } = await import(`${js}teamstate.js`);

const saved = (id, role, extra = {}) => ({ id, name: id, role, agent: 'claude', model: '', effort: '', starts: 'task', instructions: null, ...extra });
const PLANNER = saved('planner', 'orchestrator');
const CODER = saved('coder', 'builder');
const FIXER = saved('fixer', 'builder');
const DOCS = saved('docs', 'builder', { specialist: { name: 'docs' } });
const REVIEWER = saved('reviewer', 'reviewer');
const ALL = [PLANNER, CODER, FIXER, DOCS, REVIEWER];
const taken = list => list.map(a => [a.member.id, a.takenBy]);

test('members in the team are not offered; one whose role the team holds is offered but held back', () => {
  assert.deepEqual(taken(addable([lineOf(CODER)], ALL)), [['planner', null], ['fixer', 'builder'], ['docs', null], ['reviewer', null]]);
});

test('a member picked holds its role for the others, not for itself; a specialist holds none', () => {
  assert.deepEqual(taken(addable([], ALL, ['coder', 'docs'])), [['planner', null], ['coder', null], ['fixer', 'builder'], ['docs', null], ['reviewer', null]]);
});

test('a line is its member as it is now, with the team\'s own start', () => {
  teams.members = [{ ...CODER, model: 'opus' }];
  const line = { ...lineOf(CODER), starts: 'run' };
  assert.deepEqual([shownLine(line).model, shownLine(line).starts, shownLine(line).member], ['opus', 'run', 'coder']);
  assert.equal(lineName(line), 'coder');
  assert.equal(lineName({ role: 'reviewer', agent: 'claude', model: '', starts: 'commit' }), 'Reviewer');
});

test('the teams a member is in', () => {
  const list = [{ id: 'a', members: [lineOf(CODER)] }, { id: 'b', members: [lineOf(PLANNER)] }, { id: 'c', members: [lineOf(CODER), lineOf(DOCS)] }];
  assert.deepEqual(teamsUsing('coder', /** @type {any} */ (list)).map(t => t.id), ['a', 'c']);
  assert.deepEqual(teamsUsing('reviewer', /** @type {any} */ (list)), []);
});

test('a team needs a name of its own, whatever its case and spaces', () => {
  assert.equal(nameProblem('  ', []), 'Give the team a name.');
  assert.equal(nameProblem(' night shift ', ['Night shift']), 'There’s a team with that name already.');
  assert.equal(nameProblem('Day shift', ['Night shift']), null);
});

test('the meter lights a bar for each step of effort, none for the agent\'s own', () => {
  const lit = effort => (effortMeterHtml({ agent: 'claude', model: '', effort }).match(/class="on"/g) ?? []).length;
  assert.deepEqual(['', 'low', 'medium', 'high', 'xhigh', 'max'].map(lit), [0, 1, 2, 3, 4, 4]);
});

test('the effort kept is offered even when the model doesn\'t list it', () => {
  assert.deepEqual(effortChoices({ agent: 'opencode', model: '', effort: 'high' }), { '': 'Default', high: 'High' });
});
