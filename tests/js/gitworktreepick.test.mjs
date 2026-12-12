// Tests for the Git window's worktree picker (src/Termilly.Desktop/wwwroot/js/gitworktreepick.js): when the title
// offers it, which group a worktree is in, what its row is called and what it says at its end.
// Run with: node --test tests/js/gitworktreepick.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { GROUP, runHeading, offersPicker, pickGroups, rowHint, stateWord } = await import('../../src/Termilly.Desktop/wwwroot/js/gitworktreepick.js');

/** @param {string} path @param {string | null} branch @param {object} [more] */
const worktree = (path, branch, more = {}) => ({ path, branch, head: 'abc1234', main: false, current: false, changes: 0, locked: false, prunable: false, ...more });
const OWN = worktree('/code/app', 'main', { main: true, changes: 1 });
const DRAG = worktree('/code/app.worktrees/agent-drag', 'agent/drag', { current: true });
const FONTS = worktree('/code/app.worktrees/agent-fonts', 'agent/fonts', { changes: 4 });
const LANDING = worktree('/code/app.worktrees/team-quiet', 'team/quiet');
const TASK = worktree('/code/app.worktrees/team-quiet-keys', 'team/quiet-keys');
const LEFT = worktree('/code/app.worktrees/fix-paste', 'bugfix/paste');
const GONE = worktree('/code/app.worktrees/old', 'old', { prunable: true });

/** What the window knows beside git: a terminal in two of them, a team run holding two others. */
const look = {
  remote: false,
  terminalIn: w => (w === DRAG ? { name: 'Move terminal to window', state: 'Done', key: 't1' } : w === FONTS ? { name: 'Font defaults', state: 'Needs you', key: 't2' } : null),
  runOf: w => (w === LANDING ? { id: 'r1', run: 'Quieter settings', task: null } : w === TASK ? { id: 'r1', run: 'Quieter settings', task: 'Keyboard page' } : null),
};

test('the title offers the picker only when there is another worktree to go to', () => {
  assert.equal(offersPicker([OWN]), false);
  assert.equal(offersPicker([OWN, GONE]), false, 'a worktree whose folder is gone is not one to show');
  assert.equal(offersPicker([OWN, DRAG]), true);
  assert.equal(offersPicker([]), false);
});

test('worktrees are grouped: your folder, those with a terminal, each team run, those nothing uses', () => {
  const groups = pickGroups([OWN, LEFT, TASK, DRAG, GONE, LANDING, FONTS], look);
  assert.deepEqual(groups.map(g => g.heading), [GROUP.own, GROUP.agents, runHeading('Quieter settings'), GROUP.none]);
  assert.deepEqual(groups.map(g => g.rows.map(r => r.label)), [
    ['app'],
    ['Move terminal to window', 'Font defaults'],
    ['The run\'s branch', 'Keyboard page'],
    ['fix-paste'],
  ]);
});

test('a row names its branch, is marked when the window shows it, and carries its terminal', () => {
  const [own, agents] = pickGroups([OWN, DRAG, FONTS], look);
  assert.deepEqual(own.rows[0], { path: '/code/app', label: 'app', branch: 'main', state: '', changes: 1, current: false, own: true, terminal: null });
  assert.equal(agents.rows[0].current, true);
  assert.equal(agents.rows[0].branch, 'agent/drag');
  assert.equal(agents.rows[0].terminal, 't1');
});

test('a row ends with its terminal\'s state and how many files are changed', () => {
  const rows = pickGroups([OWN, DRAG, FONTS, LEFT], look).flatMap(g => g.rows);
  assert.deepEqual(rows.map(rowHint), ['1 changed', 'Done', 'Needs you · 4 changed', '']);
});

test('on a server no terminal is looked for: the other worktrees are under one heading', () => {
  const groups = pickGroups([OWN, DRAG, LEFT], { ...look, remote: true, terminalIn: () => { throw new Error('not asked'); }, runOf: () => null });
  assert.deepEqual(groups.map(g => g.heading), [GROUP.own, GROUP.remote]);
  assert.deepEqual(groups[1].rows.map(r => r.label), ['agent-drag', 'fix-paste']);
});

test('two runs of one name stay two groups', () => {
  const groups = pickGroups([OWN, LANDING, TASK], { ...look, runOf: w => (w === LANDING ? { id: 'r1', run: 'Same', task: null } : w === TASK ? { id: 'r2', run: 'Same', task: null } : null) });
  assert.deepEqual(groups.map(g => g.heading), [GROUP.own, runHeading('Same'), runHeading('Same')]);
});

test('a detached worktree shows its commit where its branch would be', () => {
  const [, none] = pickGroups([OWN, worktree('/code/app.worktrees/try', null, { head: 'abcdef1234567' })], look);
  assert.equal(none.rows[0].branch, 'abcdef1');
});

test('an agent\'s state is said in the words the status bar uses', () => {
  assert.equal(stateWord('working'), 'Working');
  assert.equal(stateWord('needs-input'), 'Needs you');
  assert.equal(stateWord('done'), 'Done');
  assert.equal(stateWord('error'), 'Failed');
  assert.equal(stateWord('idle'), '');
  assert.equal(stateWord(undefined), '');
});
