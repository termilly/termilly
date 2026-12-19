// Tests for a run's Summary view (src/Termilly.Desktop/wwwroot/js/teamsummary.js, research/mockups/team-finish): what
// was done, then where the changes go and Finish the run; while it finishes the same column shows each step, then
// what was done, with Undo the merge and Close the run.
// Run with: node --test tests/js/teamsummary.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { summaryHtml, defaultChoice, goalDetailsHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/teamsummary.js');
const { toggleFold, FOLD } = await import('../../src/Termilly.Desktop/wwwroot/js/teamshort.js');
const { FINISH_CHANGES, FINISH_STEP_STATE, FINISH_STEP_KIND } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

/** A run whose one task was accepted and whose summary is in. */
function run(over = {}) {
  return {
    id: 'r1', name: 'Notepad export', goal: 'Pages export as Markdown', baseBranch: 'main', teamBranch: 'team/notepad-export', check: 'npm test',
    state: 'running', started: '2026-12-03T14:02:00Z', cost: 6.2, checkedAt: '2026-12-03T15:08:00Z',
    team: { name: 'Full team', costLimit: 15 }, todo: { task: 't1', owner: 'w1' }, alsoTodo: [],
    tasks: [{ number: 1, title: 'Export a page', state: 'landed', commit: 'c19a0021ff', rounds: 1, member: null, changes: { files: 3, added: 142, removed: 3 } }],
    members: [{ id: 'orchestrator', role: 'orchestrator', name: 'Orchestrator', agent: 'claude', cost: 1.9 }], inbox: [], messages: [],
    summary: { met: true, text: 'All done', tasks: [{ number: 1, says: 'A page is written out.' }], noticed: ['Pictures aren\'t copied.'],
      total: { files: 3, added: 142, removed: 3 }, merge: { ok: true, why: '' }, at: '2026-12-03T15:10:00Z' },
    finish: null,
    ...over,
  };
}

/** @param {string} kind @param {string} st @param {string} text */
const step = (kind, st, text) => ({ kind, state: st, text, detail: '' });

test('before finishing: the summary, the three places the changes can go, the ticks and Finish the run', () => {
  const r = run();
  const html = summaryHtml(r, defaultChoice(r));
  for (const words of ['The goal is met', 'A page is written out.', 'Pictures aren', 'Merge into main', 'Open a pull request', 'Keep the branch',
    'Remove the run\'s worktrees', 'Mark the To do tasks done', 'Save the summary in the repository', 'Finish the run']) {
    assert.ok(html.includes(words), `missing: ${words}`);
  }
  assert.match(html, new RegExp(`value="${FINISH_CHANGES.merge}" checked`));
});

test('when it can\'t merge, it says why and a pull request is picked instead', () => {
  const r = run({ summary: { ...run().summary, merge: { ok: false, why: 'Your folder has other checked out' } } });
  const choice = defaultChoice(r);
  assert.equal(choice.changes, FINISH_CHANGES.pullRequest);
  const html = summaryHtml(r, choice);
  assert.ok(html.includes('Your folder has other checked out'));
  // Merge stays there: you may check out the branch meanwhile, and the merge itself says if it still can't.
  assert.doesNotMatch(html, new RegExp(`value="${FINISH_CHANGES.merge}" disabled`));
});

test('a finish that failed offers Try again, at its first step or past one; one that did all it could doesn\'t', () => {
  const failedAt = (/** @type {string[]} */ states) => run({ state: 'finished', finish: { ended: true, undone: false, mergeCommit: null,
    steps: states.map(st => step(FINISH_STEP_KIND.merge, st, 'Merge into main')) } });
  assert.ok(summaryHtml(failedAt([FINISH_STEP_STATE.failed, FINISH_STEP_STATE.skipped]), defaultChoice(run())).includes('Try again'));
  assert.ok(summaryHtml(failedAt([FINISH_STEP_STATE.done, FINISH_STEP_STATE.failed]), defaultChoice(run())).includes('Try again'));
  assert.ok(!summaryHtml(failedAt([FINISH_STEP_STATE.done, FINISH_STEP_STATE.done]), defaultChoice(run())).includes('Try again'));
  const undone = failedAt([FINISH_STEP_STATE.done, FINISH_STEP_STATE.failed]);
  undone.finish = { ...undone.finish, undone: true };
  assert.ok(!summaryHtml(undone, defaultChoice(run())).includes('Try again'));
});

test('a merge that sets your changes aside says so under Merge and on the goal card', () => {
  const note = 'Your changes that aren\'t committed in base.css are set aside for the merge and put back.';
  const r = run({ summary: { ...run().summary, merge: { ok: true, why: note } } });
  assert.ok(summaryHtml(r, defaultChoice(r)).includes('set aside for the merge'));
  assert.ok(goalDetailsHtml(r).includes('set aside for the merge'));
});

test('a goal that isn\'t met says so first', () => {
  assert.ok(summaryHtml(run({ summary: { ...run().summary, met: false } }), defaultChoice(run())).includes('The goal isn\'t met'));
});

test('a run with no To do task has nothing to mark done', () => {
  const r = run({ todo: null });
  assert.ok(!summaryHtml(r, defaultChoice(r)).includes('Mark the To do tasks done'));
  assert.equal(defaultChoice(r).tickTodo, false);
});

test('while it finishes, the same column shows each step as it happens', () => {
  const r = run({ state: 'finished', finish: { ended: false, undone: false, mergeCommit: null, steps: [
    step(FINISH_STEP_KIND.merge, FINISH_STEP_STATE.done, 'Merged into main'), step(FINISH_STEP_KIND.todo, FINISH_STEP_STATE.doing, 'Marking the To do tasks done'),
    step(FINISH_STEP_KIND.worktrees, FINISH_STEP_STATE.waiting, 'Remove the run\'s worktrees')] } });
  const html = summaryHtml(r, defaultChoice(r));
  assert.ok(html.includes('Finishing'));
  assert.ok(html.includes('Merged into main'));
  assert.ok(html.includes(`sdo-${FINISH_STEP_STATE.doing}`));
  assert.ok(!html.includes('Open a pull request'));
});

test('once finished: what was done, Undo the merge while it can be, and Close the run', () => {
  const finished = (/** @type {boolean} */ undone) => run({ state: 'finished', finish: { ended: true, undone, mergeCommit: 'm1',
    steps: [step(FINISH_STEP_KIND.merge, FINISH_STEP_STATE.done, 'Merged into main')] } });
  const html = summaryHtml(finished(false), defaultChoice(run()));
  assert.ok(html.includes('Done'));
  assert.ok(html.includes('Undo the merge'));
  assert.ok(html.includes('Close the run'));
  assert.ok(!html.includes('Finish the run'));
  assert.ok(!summaryHtml(finished(true), defaultChoice(run())).includes('Undo the merge'));
});

test('the summary keeps Activity under it, folded until you open it', () => {
  const r = run({ messages: [{ from: 'orchestrator', to: 'you', kind: 'note', text: 'Looks done', at: '2026-12-03T15:10:00Z' }] });
  const html = summaryHtml(r, defaultChoice(r));
  assert.match(html, /1 message,/);
  assert.doesNotMatch(html, /Looks done/);
  assert.match(summaryHtml(r, defaultChoice(r), { folded: false, filter: 'all' }), /Looks done/);
});

test('the goal card says what was done in numbers, and where the changes are', () => {
  const html = goalDetailsHtml(run());
  assert.match(html, /The goal looks met/);
  assert.match(html, /1 of 1<\/b> accepted/);
  assert.match(html, /3<\/b> files/);
  assert.match(html, /npm test<\/b> passed 1\d:08/);
  assert.match(html, /\$6\.20<\/b> of \$15/);
  assert.match(html, /Merges into main without conflicts\. Nothing is pushed\./);
  assert.match(goalDetailsHtml(run({ summary: { ...run().summary, met: false, merge: { ok: false, why: 'It conflicts with main.' } } })), /The goal isn't met[\s\S]*It conflicts with main\./);
});

test('Delete the run\'s branches is ticked by default; it says what stays, and needs the worktrees removed', () => {
  const r = run();
  const choice = defaultChoice(r);
  assert.equal(choice.deleteBranches, true);
  const tickOf = html => html.match(/<input type="checkbox" data-tm-fin="deleteBranches"[^>]*>/)?.[0] ?? '';
  const merged = summaryHtml(r, choice);
  assert.match(tickOf(merged), / checked/);
  assert.ok(merged.includes('Delete the run\'s branches'));
  assert.ok(!merged.includes('The branch is kept'), 'the worktrees tick no longer says the branch is kept');
  // Not merged: the team branch stays, and it says so.
  const kept = summaryHtml(r, { ...choice, changes: FINISH_CHANGES.keep });
  assert.ok(kept.includes(`${r.teamBranch} is kept`));
  // A branch checked out in a worktree can't go: without removing the worktrees the tick is off.
  assert.match(tickOf(summaryHtml(r, { ...choice, removeWorktrees: false })), / disabled/);
});

test('the summary shows the goal as written and links back to the Markdown files picked for it', () => {
  const r = run({ goal: 'Pages export\n\n## docs/a.md\n\nLong text', asked: 'Pages export', files: ['D:/repo/docs/a.md', 'D:/repo/b.md'] });
  const html = summaryHtml(r, defaultChoice(r));
  assert.ok(html.includes('tm-short">Pages export<'));
  assert.ok(!html.includes('Long text'));
  assert.match(html, /data-tm="openFile" data-path="D:\/repo\/docs\/a\.md"[^>]*>a\.md</);
  assert.match(html, /data-path="D:\/repo\/b\.md"[^>]*>b\.md</);
});

test('a run without files, or one saved before files existed, shows its goal and no file list', () => {
  const html = summaryHtml(run(), defaultChoice(run()));
  assert.ok(html.includes('tm-short">Pages export as Markdown<'));
  assert.ok(!html.includes('The whole goal'), 'a goal of one line is all there');
  assert.ok(!html.includes('tm-sum-picked'));
});

test('a long goal is one line, and all of it waits in a closed box, also when the plan\'s box was left open', () => {
  const r = run({ id: 'long', goal: 'Export\n\n## Why\nAll **pages**', goalLine: 'Pages export' });
  toggleFold(r.id, FOLD.goal);
  const html = () => summaryHtml(r, defaultChoice(r));
  assert.match(html(), /tm-short">Pages export<[^]*aria-expanded="false"[^]*The whole goal<span class="tm-fold-n">5 words · from To do</);
  assert.ok(!html().includes('<strong>pages</strong>'));
  toggleFold(r.id, FOLD.summaryGoal);
  assert.match(html(), /aria-expanded="true"[^]*<strong>pages<\/strong>/);
});

test('a long goal without the Orchestrator\'s line is cut short, with all of it in the box', () => {
  const goal = 'word '.repeat(200).trim();
  const html = summaryHtml(run({ id: 'cut', goal }), defaultChoice(run()));
  assert.ok(!html.includes(goal));
  assert.match(html, /tm-short">[^<]{1,201}…<[^]*The whole goal/);
});
