// Tests for Clean up branches (src/Termilly.Desktop/wwwroot/js/gitprune.js): which group a branch is in, what starts
// ticked, and what the dialog says about getting a branch back.
// Run with: node --test tests/js/gitprune.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { pruneGroups, groupHtml, pruneSub, deleteLabel } = await import('../../src/Termilly.Desktop/wwwroot/js/gitprune.js');

/** @param {string} name @param {string[]} reasons @param {number} [unmerged] */
const branch = (name, reasons, unmerged = 0) => ({ name, reasons, unmerged, lastDate: '2026-11-26T10:00:00Z', worktree: null });
const DONE = branch('done', ['merged']);
const GONE = branch('gone', ['merged', 'gone']);
const OWN = branch('own', ['gone'], 2);
const OLD = branch('old', ['old'], 1);
const names = groups => groups.map(g => [g.name, g.branches.map(b => b.name), g.open]);

test('each branch is in one group, with the long untouched ones folded', () => {
  assert.deepEqual(names(pruneGroups([OLD, OWN, DONE, GONE])), [
    ['Merged', ['done'], true], ['Gone from the remote', ['own', 'gone'], true], ['No commits for 3 months', ['old'], false]]);
});

test('a merged branch that is old too is under Merged', () => {
  assert.deepEqual(names(pruneGroups([branch('both', ['merged', 'old'])])), [['Merged', ['both'], true]]);
});

test('the long untouched ones are open when there is nothing else', () => {
  assert.deepEqual(names(pruneGroups([OLD])), [['No commits for 3 months', ['old'], true]]);
});

test('a branch with commits only on it starts unticked and says how many', () => {
  const [html] = pruneGroups([GONE, OWN, branch('one', ['gone'], 1)]).map(groupHtml);
  const ticked = [...html.matchAll(/value="([^"]+)"( checked)?/g)].map(m => [m[1], !!m[2]]);
  assert.deepEqual(ticked, [['gone', true], ['own', false], ['one', false]]);
  assert.match(html, /2 commits only here/);
  assert.match(html, /1 commit only here/);
});

test('Enter on a group\'s buttons never deletes', () => {
  const buttons = groupHtml(pruneGroups([DONE])[0]).match(/<button[^>]*>/g) ?? [];
  assert.equal(buttons.length, 2);
  for (const b of buttons) assert.match(b, /data-no-enter/);
});

test('a branch\'s name is never markup', () => {
  assert.doesNotMatch(groupHtml(pruneGroups([branch('a"<b>', ['merged'])])[0]), /a"|<b>a|"<b>/);
});

test('the button says how many go', () => {
  assert.deepEqual([0, 1, 10].map(deleteLabel), ['Delete', 'Delete 1 branch', 'Delete 10 branches']);
});

test('on a server, where no backup is kept, it doesn\'t promise Undo', () => {
  assert.equal(pruneSub('origin/main', false), 'Compared with origin/main. Deleted branches stay in Local history for 30 days, and Undo puts them back.');
  assert.equal(pruneSub('origin/main', true), 'Compared with origin/main. On a server, deleted branches can\'t be put back.');
});

test('its button stands beside the search in Branches only, and not for a server', async () => {
  const { gw, ui, GIT_TAB } = await import('../../src/Termilly.Desktop/wwwroot/js/gitwindowstate.js');
  const { els } = await import('../../src/Termilly.Desktop/wwwroot/js/gitwindowparts.js');
  await import('../../src/Termilly.Desktop/wwwroot/js/gitwindow.js');
  const shown = (/** @type {string} */ tab, /** @type {string | null} */ server = null) => {
    Object.assign(gw, { tab, server });
    ui.renderTabs();
    return [!els.historyScopeEl.hidden, !els.pruneEl.hidden, !els.historyBarEl.hidden];
  };
  assert.deepEqual(shown(GIT_TAB.changes), [false, false, false]);
  assert.deepEqual(shown(GIT_TAB.history), [true, false, false]);
  assert.deepEqual(shown(GIT_TAB.branches), [false, true, false]);
  assert.deepEqual(shown(GIT_TAB.branches, 'ssh-1'), [false, false, false]);
});
