// @ts-check
// Implement's window on an issue: the plan it opens with, the worktree switch, a preset saved, a team picked (each member has
// a worktree, so there's no switch), and Cancel starting nothing.
// Covers: js/implementwindow.js js/implementhtml.js js/implementsource.js js/implementmenus.js css/implement.css
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';

const WINDOW = '.dialog.implement';
const TREE = `${WINDOW} [data-im="flip"][data-at="tree"]`;
const BRANCH = `${WINDOW} [data-text="branch"]`;
const PRESET = 'My way';

/** Lets the window or a menu finish fading in before a screenshot. */
const settle = () => new Promise(resolve => setTimeout(resolve, 600));

/** What the window shows now. @param {any} app */
const seen = app => app.eval((t, sel) => {
  const box = /** @type {HTMLElement} */ (t.$(sel.window));
  return {
    title: box.querySelector('h3')?.textContent, tree: t.$(sel.tree)?.getAttribute('aria-checked') ?? null,
    branch: /** @type {HTMLInputElement | null} */ (t.$(sel.branch))?.value ?? null,
    plan: [...box.querySelectorAll('.im-stage b')].map(b => b.textContent), preset: box.querySelector('[data-im="preset"] .dropdown-label')?.textContent,
  };
}, { window: WINDOW, tree: TREE, branch: BRANCH });

test('Implement\'s window on an issue', async () => {
  const repo = await makeRepo({ files: { 'a.txt': 'a' }, branches: ['release/1.0', 'feature/old'] });
  let app, failed = true;
  try {
    app = await startApp({ folder: repo.folder, name: 'issue-implement' });
    await app.waitFor('.xterm');
    await app.eval(async (t, root) => {
      const { teams } = await t.import('teamstate.js');
      for (let i = 0; i < 100 && !teams.loaded; i++) await new Promise(r => setTimeout(r, 100));
      const { openImplementIssues } = await t.import('implementwindow.js');
      void openImplementIssues([{ number: 88, title: 'Preview pane for local dev servers', body: '', url: '', state: 'OPEN', comments: [], labels: [{ name: 'enhancement' }] }],
        { root, repo: 'me/app', defaultBranch: 'main' });
      await t.waitFor('.dialog.implement');
    }, repo.folder);
    const first = await seen(app);
    assert.equal(first.title, 'Preview pane for local dev servers');
    assert.equal(first.tree, 'true');
    assert.match(first.branch ?? '', /88-preview-pane/);
    assert.deepEqual([first.plan[0], first.plan.at(-1)], ['Create worktree', 'Hand off to you']);
    await settle();
    await app.screenshot('implement-issue');

    // The switch takes the new branch away, and brings it back.
    await app.click(TREE);
    const off = await seen(app);
    assert.equal(off.tree, 'false');
    assert.ok(!off.plan.includes('Create worktree'));
    await app.click(TREE);
    assert.equal((await seen(app)).branch, first.branch);

    // Saved as a preset, what's set goes by its name.
    await app.click(TREE);
    await app.click(`${WINDOW} [data-im="preset"]`);
    await app.waitFor('.im-menu .menu-row', { text: 'Save as a new preset' });
    await app.eval(t => /** @type {HTMLElement} */ (t.$$('.im-menu .menu-row').find(r => r.textContent.trim() === 'Save as a new preset')).click());
    await app.waitFor('.im-naming input');
    await app.eval((t, name) => {
      const box = /** @type {HTMLInputElement} */ (t.$('.im-naming input'));
      box.value = name;
      box.form?.requestSubmit();
    }, PRESET);
    assert.equal((await seen(app)).preset, PRESET);

    // A team: every member works in a worktree of its own, so there's nothing to switch.
    await app.click(`${WINDOW} [data-im="team"]`);
    const team = await seen(app);
    assert.deepEqual([team.tree, team.branch], [null, first.branch]);
    await app.eval(t => { t.$('html').dataset.theme = 'light'; });
    await settle();
    await app.screenshot('implement-team-light');

    await app.click(`${WINDOW} [data-cancel]`);
    assert.deepEqual(await app.eval(async t => (await t.import('store.js')).state.todo.jobs ?? []), [], 'Cancel starts nothing');
    failed = false;
  } finally {
    await app?.stop({ failed });
    await repo.dispose();
  }
});
