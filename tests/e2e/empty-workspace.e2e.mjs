// The page a workspace with no terminals shows (js/emptyworkspace.js, research/mockups/empty-workspace A): its name,
// chips in rows Terminals / Agents / Hosts with the default shell first and no keys on them, links at the foot, all in
// the middle of the page (a short window scrolls from its top). Keyboard focus starts on the default shell's chip; a
// chip opens a terminal there and the page goes. Screenshots in light and dark, Normal and Minimal. Run with: npm run e2e (on Linux, under Xvfb).
// The foot's worktrees switch (research/mockups/worktree-empty-workspace D) turns them on and off and picks their branch.
// Covers: js/emptyworkspace.js js/workspaceworktrees.js js/newkinds.js js/newmenu.js js/panes.js css/emptyworkspace.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';

let app;
let failed = false;
let repo;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** The empty workspace's page as a user sees it, the default profile, and how many terminals the workspace has. */
const page = () => app.eval(async t => {
  const { state, tabsOf, wsById, defaultProfile } = await t.import('store.js');
  const el = t.$('.ws-layer.active .ew-page');
  const first = el?.querySelector('[data-ew-first]');
  return {
    shown: !!el && t.visible('.ws-layer.active .ew-page'),
    title: el?.querySelector('.ew-title')?.textContent.trim() ?? null,
    caps: [...(el?.querySelectorAll('.ew-cap') ?? [])].map(c => c.textContent.trim()),
    chips: [...(el?.querySelectorAll('.ew-chip') ?? [])].map(c => c.dataset.ewProfile ?? c.dataset.ewMake),
    first: first?.dataset.ewProfile ?? null,
    keys: el?.querySelectorAll('.ew-chip kbd').length ?? 0,
    links: [...(el?.querySelectorAll('.ew-link') ?? [])].map(l => l.textContent.trim()),
    focused: el?.contains(el.ownerDocument.activeElement) ? el.ownerDocument.activeElement.dataset.ewProfile ?? null : null,
    defaultId: defaultProfile(),
    tabs: tabsOf(wsById(state.activeId)).length,
  };
});

/** Waits until a check holds. @template T @param {() => Promise<T>} read @param {(seen: T) => boolean} ok @param {string} what */
async function until(read, ok, what) {
  const end = Date.now() + 20000;
  let seen;
  while (Date.now() < end) {
    seen = await read();
    if (ok(seen)) return seen;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`${what}: ${JSON.stringify(seen)}`);
}

/** Saves interface settings (the theme, the layout). @param {Record<string, unknown>} values */
const setInterface = values => app.eval(async (t, values) => {
  const { GROUPS } = await t.import('store.js');
  (await t.import('preferences.js')).updateSettings(GROUPS.interface, values);
  await new Promise(r => setTimeout(r, 200));
}, values);

before(async () => {
  app = await startApp({ name: 'empty-workspace' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
    const { createWorkspace, START_WITH } = await t.import('workspaces.js');
    createWorkspace({ name: 'empty', startWith: START_WITH.empty });
  });
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('a workspace with no terminals shows its name, the rows of chips and the links', async () => {
  const seen = await until(page, p => p.shown, 'no empty page');
  assert.equal(seen.title, 'empty');
  assert.equal(seen.caps[0], 'Terminals');
  assert.ok(seen.caps.includes('Agents'), 'an Agents row: Start a team run is always there');
  assert.ok(seen.chips.includes('teamRun'));
  assert.deepEqual(seen.links, ['Workspace settings'], 'no Git: the workspace has no folder in a repository');
  assert.equal(seen.tabs, 0);
});

step('the default shell comes first, and no chip shows keys', async () => {
  const seen = await page();
  assert.equal(seen.first, seen.defaultId);
  assert.equal(seen.chips[0], seen.defaultId);
  assert.equal(seen.keys, 0);
});

/** How far the body is from each side of the page, and how far the page is scrolled. */
const place = () => app.eval(t => {
  const el = t.$('.ws-layer.active .ew-page');
  const outer = el.getBoundingClientRect();
  const inner = el.querySelector('.ew-body').getBoundingClientRect();
  const title = el.querySelector('.ew-title').getBoundingClientRect();
  return {
    left: inner.left - outer.left, right: outer.right - inner.right, top: inner.top - outer.top, bottom: outer.bottom - inner.bottom,
    titleBelowTop: title.top - outer.top, titleAboveBottom: outer.top + el.clientHeight - title.bottom, scrolls: el.scrollHeight > el.clientHeight,
  };
});

step('the page is in the middle, and a short one scrolls to its title', async () => {
  const seen = await place();
  assert.ok(Math.abs(seen.left - seen.right) <= 2, JSON.stringify(seen));
  assert.ok(Math.abs(seen.top - seen.bottom) <= 2, JSON.stringify(seen));
  const setHeight = height => app.eval((t, height) => { t.$('.ws-layer.active .ew-page').style.maxHeight = height; }, height);
  await setHeight('120px');
  try {
    await app.eval(t => { t.$('.ws-layer.active .ew-page').scrollTop = 0; });
    const short = await place();
    assert.equal(short.scrolls, true, JSON.stringify(short));
    assert.ok(short.titleBelowTop >= 0 && short.titleAboveBottom >= 0, JSON.stringify(short));
  } finally {
    await setHeight('');
  }
});

step('the keys are on the default shell\'s chip once the workspace is in front', async () => {
  await app.eval(async t => (await t.import('panes.js')).restoreFocus());
  const seen = await until(page, p => p.focused !== null, 'no chip has the keys');
  assert.equal(seen.focused, seen.defaultId);
});

step('screenshots: dark and light, Normal and Minimal', async () => {
  for (const theme of ['dark', 'light']) {
    await setInterface({ theme, layout: 'normal' });
    await app.screenshot(`empty-${theme}-normal`);
    await setInterface({ theme, layout: 'minimal' });
    assert.equal((await page()).shown, true, `the page shows in Minimal, ${theme}`);
    await app.screenshot(`empty-${theme}-minimal`);
  }
  await setInterface({ theme: 'dark', layout: 'normal' });
});

step('a chip opens its shell in this workspace, and the page goes', async () => {
  await app.click('.ws-layer.active .ew-page [data-ew-first]');
  const seen = await until(page, p => p.tabs === 1 && !p.shown, 'no terminal opened');
  assert.equal(seen.tabs, 1);
  await app.waitFor('.ws-layer.active .pane .xterm');
});

step('in a repository, the foot\'s switch turns the workspace\'s worktrees on and off, and shows where they start from', async () => {
  repo = await makeRepo({ files: { 'a.txt': 'one\n' }, branches: ['develop'] });
  await app.eval(async (t, cwd) => {
    const { createWorkspace, START_WITH } = await t.import('workspaces.js');
    createWorkspace({ name: 'repo', cwd, startWith: START_WITH.empty });
  }, repo.folder);
  const foot = () => app.eval(async t => {
    const { state, wsById } = await t.import('store.js');
    const sw = t.$('.ws-layer.active .ew-page .ew-switch');
    return {
      label: sw?.textContent.trim() ?? null, checked: sw?.getAttribute('aria-checked') ?? null,
      from: t.$('.ws-layer.active .ew-page .ew-from')?.textContent.trim() ?? null,
      workIn: wsById(state.activeId)?.agentsWorkIn ?? null, startsFrom: wsById(state.activeId)?.worktreesFrom ?? null,
    };
  });
  let seen = await until(foot, f => f.checked === 'false', 'no switch in the foot');
  assert.equal(seen.label, 'Agents in worktrees');
  assert.equal(seen.from, null, 'no branch while worktrees are off');
  await app.click('.ws-layer.active .ew-page .ew-switch');
  seen = await until(foot, f => f.checked === 'true' && f.from !== null, 'the switch did not turn on');
  assert.equal(seen.workIn, 'worktree');
  await app.screenshot('empty-worktrees-on');
  await app.click('.ws-layer.active .ew-page .ew-from');
  await app.waitFor('.bl-pop .bp-row');
  await app.eval(async t => {
    const row = [...t.$$('.bl-pop .bp-row')].find(r => r.querySelector('.bp-name')?.textContent.trim() === 'develop');
    row?.click();
  });
  seen = await until(foot, f => f.startsFrom === 'develop', 'the branch was not picked');
  assert.match(seen.from ?? '', /develop/);
  await app.click('.ws-layer.active .ew-page .ew-switch');
  seen = await until(foot, f => f.checked === 'false', 'the switch did not turn off');
  assert.equal(seen.workIn, null);
});
