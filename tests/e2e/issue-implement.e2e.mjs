// @ts-check
// Implement from an issue: Who does it shows the list plan's agent with how it runs and each team with its members by
// what they do (a big team's short on the button, all of it in the list and on hover); the worktree is a switch that
// shows and hides Branch and From; From lists the repository's local branches, the one it's on first; a team picked
// hides the worktree choice (the team makes its own).
// Covers: js/issueimplement.js js/teammembers.js js/popups.js (dropdown looks) css/github.css css/menus.css
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';

/** A team of 15: 4 builders at once, 4 reviewers and three kinds of specialist. */
const BIG_TEAM = {
  id: 'big', name: 'Big team', buildersAtOnce: 4, costLimit: 10, sleepAfterMinutes: 60, asks: { plan: true, land: true, goal: true },
  members: ['builder', 'reviewer', 'reviewer', 'reviewer', 'reviewer', 'design UI', 'design UI', 'design UI', 'write docs', 'write docs', 'test on phones', 'test on phones']
    .map(role => ({ role, agent: 'claude', model: '', starts: 'perTask' })),
};
const BIG_SHORT = '15 members: 4 build, 4 review, +7 more';
const BIG_ALL = '15 members: 4 build, 4 review, 3 design UI, 2 write docs, 2 test on phones';

/** Lets a dialog or menu finish fading in before a screenshot. */
const settle = () => new Promise(resolve => setTimeout(resolve, 600));

/** What the dialog shows now. @param {any} app */
const seen = app => app.eval(t => {
  const who = /** @type {HTMLElement} */ (t.$('.dialog [name="who"] + .dropdown'));
  const base = /** @type {HTMLSelectElement} */ (t.$('.dialog [name="base"]'));
  return {
    who: who.querySelector('.dropdown-label')?.textContent, whoTitle: who.title, whoIcon: !!who.querySelector('.dropdown-icon svg'),
    worktree: t.$('.dialog [name="worktree"]')?.getAttribute('aria-checked'),
    worktreeShown: !t.$('.dialog .ii-worktree').hidden, teamNote: !t.$('.dialog .ii-team-note').hidden, branchesShown: !t.$('.dialog .gh-branch-fields').hidden,
    bases: [...base.options].map(o => o.value), base: base.value,
  };
});

test('Implement from an issue: who does it, the worktree switch, From\'s branches', async () => {
  const repo = await makeRepo({ files: { 'a.txt': 'a' }, branches: ['release/1.0', 'feature/old'] });
  let app, failed = true;
  try {
    app = await startApp({ folder: repo.folder, name: 'issue-implement' });
    await app.waitFor('.xterm');
    await app.eval(async (t, root, big) => {
      const { teams } = await t.import('teamstate.js');
      for (let i = 0; i < 100 && !teams.loaded; i++) await new Promise(r => setTimeout(r, 100));
      teams.list = [...teams.list, big];
      const { openImplementIssue } = await t.import('issueimplement.js');
      void openImplementIssue({ number: 88, title: 'Preview pane for local dev servers', body: '', url: '', labels: [{ name: 'enhancement' }] },
        { root, repo: 'me/app', defaultBranch: 'main', branch: 'main' });
      await t.waitFor('.dialog [name="who"] + .dropdown');
      for (let i = 0; i < 100 && /** @type {HTMLSelectElement} */ (t.$('.dialog [name="base"]')).options.length < 2; i++) await new Promise(r => setTimeout(r, 100));
    }, repo.folder, BIG_TEAM);

    const first = await seen(app);
    assert.match(first.who ?? '', /^\S.* in a new terminal$/, 'the agent, then how it runs');
    assert.equal(first.whoIcon, true);
    assert.equal(first.teamNote, false);
    assert.deepEqual({ worktree: first.worktree, worktreeShown: first.worktreeShown, branchesShown: first.branchesShown }, { worktree: 'true', worktreeShown: true, branchesShown: true });
    assert.equal(first.bases[0], 'main', 'the branch it is on first');
    assert.equal(first.base, 'main');
    assert.deepEqual([...first.bases].sort(), ['feature/old', 'main', 'release/1.0']);
    await settle();
    await app.screenshot('issue-implement-agent');

    // The switch hides Branch and From, and shows them again.
    await app.click('.dialog [name="worktree"]');
    assert.deepEqual(await app.eval(t => [t.$('.dialog [name="worktree"]').getAttribute('aria-checked'), t.$('.dialog .gh-branch-fields').hidden]), ['false', true]);
    await app.click('.dialog [name="worktree"]');
    assert.deepEqual(await app.eval(t => [t.$('.dialog [name="worktree"]').getAttribute('aria-checked'), t.$('.dialog .gh-branch-fields').hidden]), ['true', false]);

    // The list: each choice on two lines, the big team with all its members.
    await app.click('.dialog [name="who"] + .dropdown');
    await app.waitFor('.dropdown-menu .menu-row.two-line');
    const rows = await app.eval(t => t.$$('.dropdown-menu .menu-row').map(r => ({ name: r.querySelector('.menu-name')?.textContent, detail: r.querySelector('.menu-detail')?.textContent })));
    assert.deepEqual(rows.find(r => r.name === 'Big team'), { name: 'Big team', detail: BIG_ALL });
    assert.equal(rows.find(r => r.name === 'Quick fix')?.detail, '2 members: 1 build, 1 review');
    assert.equal(await app.eval(t => t.$$('.dropdown-menu .menu-row .menu-icon svg').length), rows.length, 'every row keeps its icon');
    await settle();
    await app.screenshot('issue-implement-list');

    // A team picked: its members short on the button, all on hover, and no worktree choice.
    await app.eval(t => /** @type {HTMLElement} */ (t.$$('.dropdown-menu .menu-row').find(r => r.querySelector('.menu-name')?.textContent === 'Big team')).click());
    const team = await seen(app);
    assert.equal(team.who, `Big team ${BIG_SHORT}`);
    assert.equal(team.whoTitle, BIG_ALL);
    assert.deepEqual([team.worktreeShown, team.branchesShown, team.teamNote], [false, false, true]);
    assert.equal(await app.eval(t => (l => l.scrollWidth > l.clientWidth)(/** @type {HTMLElement} */ (t.$('.dialog [name="who"] + .dropdown .dropdown-label')))), false, 'the short form fits, no "…"');
    await app.eval(t => { t.$('html').dataset.theme = 'light'; });
    await settle();
    await app.screenshot('issue-implement-team-light');
    failed = false;
  } finally {
    await app?.stop({ failed });
    await repo.dispose();
  }
});
