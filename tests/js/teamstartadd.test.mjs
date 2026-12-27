// Tests for what the start page adds to a goal: its file chips, the team line and a saved goal (src/Termilly.Desktop/wwwroot/js/teamstartadd.js).
// Run with: node --test tests/js/teamstartadd.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
const nothing = () => {};
globalThis.window = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, addEventListener: nothing, external: { receiveMessage: nothing, sendMessage: nothing }, matchMedia: () => ({ matches: false, addEventListener: nothing }) };
globalThis.document = { documentElement: { dataset: {}, classList: { add: nothing, toggle: nothing } }, body: { dataset: {}, classList: { add: nothing, toggle: nothing } }, addEventListener: nothing, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
globalThis.localStorage = { getItem: () => null, setItem: nothing };

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { fileChipHtml, relativeTo, teamLineHtml, markdownOnly, linesWord, savedFill } = await import(`${js}teamstartadd.js`);

test('a path is shown from the folder with /, and kept whole when it is elsewhere', () => {
  assert.equal(relativeTo('D:\\repo', 'D:\\repo\\docs\\plan.md'), 'docs/plan.md');
  assert.equal(relativeTo('D:/repo/', 'D:/REPO/a.md'), 'a.md');
  assert.equal(relativeTo('D:/repo', 'E:/notes/a.md'), 'E:/notes/a.md');
  assert.equal(relativeTo('', 'a/b.md'), 'a/b.md');
});

test('a file chip shows its icon, the path from the folder, its lines and a ×, and takes itself out on a click', () => {
  const html = fileChipHtml('D:/repo/docs/a&b.md', 'D:/repo', 42);
  assert.match(html, /^<button class="tm-goal-chip" data-tm-start="unpick" data-kind="files" data-id="D:\/repo\/docs\/a&amp;b\.md"/);
  assert.match(html, /<span>docs\/a&amp;b\.md<\/span><span class="tm-chip-sub">42 lines<\/span>/);
  assert.match(html, /<svg viewBox="0 0 10 10">/);
});

test('one line is "1 line"; a file not read yet shows no count', () => {
  assert.equal(linesWord(1), '1 line');
  assert.equal(linesWord(0), '0 lines');
  assert.equal(linesWord(undefined), '');
  assert.doesNotMatch(fileChipHtml('a.md', '', undefined), /tm-chip-sub/);
});

test('only Markdown files are taken from what is dropped, once each', () => {
  assert.deepEqual(markdownOnly(['a.md', 'b.txt', 'C.MARKDOWN', 'a.md', '']), ['a.md', 'C.MARKDOWN']);
});

const TEAM = { id: 't', name: 'Full team', members: [
  { role: 'orchestrator', agent: 'claude' }, { role: 'builder', agent: 'claude' }, { role: 'builder', agent: 'claude' }, { role: 'reviewer', agent: 'codex' }] };

test('the team line names the team\'s members by role, with an agent that is not Claude', () => {
  assert.match(teamLineHtml(TEAM), /^<div class="tm-team-line">Orchestrator, 2 builders, Reviewer \(Codex\)<\/div>$/);
});

test('a saved goal fills every field, its issues as numbers', () => {
  const fill = savedFill({ id: 's', name: 'N', goal: 'G', files: ['a.md'], tasks: ['k1'], issues: ['o/r#7', 'bad'], teamId: 't', folder: 'D:/f', branch: 'b', check: 'c' });
  assert.deepEqual({ ...fill, issues: fill.issues.map(i => i.number) }, { goal: 'G', team: 't', folder: 'D:/f', branch: 'b', check: 'c', files: ['a.md'], tasks: ['k1'], issues: [7], allowEverything: false });
});

test('a saved goal fills Allow everything as it was saved', () => {
  const goal = { id: 's', name: 'N', goal: 'G', files: [], tasks: [], issues: [], teamId: 't', folder: 'D:/f', branch: 'b', check: 'c' };
  assert.equal(savedFill({ ...goal, allowEverything: true }).allowEverything, true);
});

test('the team line is empty when there is no team', () => {
  assert.equal(teamLineHtml(undefined), '');
});
