// The page a workspace with no terminals shows (js/emptyworkspace.js, research/mockups/empty-workspace A): its name,
// chips in rows Terminals / Agents / Hosts with the default shell first and its Ctrl+Shift+T, links at the foot, the
// keys on the default chip; a chip opens a terminal there and the page goes. Screenshots in light and dark, Normal and
// Minimal. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/emptyworkspace.js js/newkinds.js js/newmenu.js js/panes.js js/filepanel.js css/emptyworkspace.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp } from './harness.mjs';

/** Where the test's folders go: not the system's temp folder, which can hold far too many entries to draw. */
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');

let app;
let failed = false;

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
  const shown = node => !!node && node.ownerDocument.defaultView.getComputedStyle(node).display !== 'none';
  const first = el?.querySelector('[data-ew-first]');
  return {
    shown: !!el && t.visible('.ws-layer.active .ew-page'),
    title: el?.querySelector('.ew-title')?.textContent.trim() ?? null,
    caps: [...(el?.querySelectorAll('.ew-cap') ?? [])].map(c => c.textContent.trim()),
    chips: [...(el?.querySelectorAll('.ew-chip') ?? [])].map(c => c.dataset.ewProfile ?? c.dataset.ewMake),
    first: first?.dataset.ewProfile ?? null,
    firstKeys: [...(first?.querySelectorAll('.ew-always kbd') ?? [])].map(k => k.textContent),
    firstKeysShown: shown(first?.querySelector('.ew-always')),
    firstDigit: [...(first?.querySelectorAll('.ew-keys:not(.ew-always) kbd') ?? [])].map(k => k.textContent),
    defaultDigit: state.profiles.findIndex(p => p.id === defaultProfile()) + 1,
    hoverKeysShown: [...(el?.querySelectorAll('.ew-chip:not(:focus) .ew-keys:not(.ew-always)') ?? [])].some(shown),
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

after(async () => { await app?.stop({ failed }); });

step('a workspace with no terminals shows its name, the rows of chips and the links', async () => {
  const seen = await until(page, p => p.shown, 'no empty page');
  assert.equal(seen.title, 'empty');
  assert.equal(seen.caps[0], 'Terminals');
  assert.ok(seen.caps.includes('Agents'), 'an Agents row: Start a team run is always there');
  assert.ok(seen.chips.includes('teamRun'));
  assert.deepEqual(seen.links, ['Snippets', 'Files', 'Workspace settings'], 'no Git: the workspace has no folder in a repository');
  assert.equal(seen.tabs, 0);
});

step('the default shell comes first, with its Ctrl+Shift+T always shown; every digit, its own too, only on hover', async () => {
  const seen = await page();
  assert.equal(seen.first, seen.defaultId);
  assert.equal(seen.chips[0], seen.defaultId);
  assert.deepEqual(seen.firstKeys, ['Ctrl', 'Shift', 'T']);
  assert.equal(seen.firstKeysShown, true);
  assert.deepEqual(seen.firstDigit, ['Ctrl', 'Shift', String(seen.defaultDigit)], 'its own digit too, for hover');
  assert.equal(seen.hoverKeysShown, false, 'digits only on hover');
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

/** The names the Files panel lists now, and whether it's open. */
const filesNow = () => app.eval(t => ({
  open: !t.$('.files-panel').hidden,
  names: t.$$('.files-panel .files-name').map(n => n.textContent.trim()),
}));

/** Sets the empty workspace's folder, as editing it does. @param {string} folder */
const setFolder = folder => app.eval(async (t, folder) => {
  const { state, emit, EVENTS } = await t.import('store.js');
  state.workspaces.find(w => w.id === state.activeId).cwd = folder;
  emit(EVENTS.workspaces);
}, folder);

/** Puts the fake profiles first (SSH host, WSL distro, agent) and makes one the default. @param {string[]} keep the real ones left @param {string} def */
const setProfiles = (keep, def) => app.eval(async (t, keep, def) => {
  const { state, emit, EVENTS } = await t.import('store.js');
  globalThis.__profiles ??= [...state.profiles];
  globalThis.__default ??= state.settings.shells.defaultProfile;
  const fakes = [
    { id: 'fake-ssh', name: 'fake server', description: '', icon: 'ssh', source: 'ssh', tags: [] },
    { id: 'fake-wsl', name: 'fake distro', description: '', icon: 'wsl', source: 'wsl', tags: [] },
    { id: 'fake-agent', name: 'fake agent', description: '', icon: 'claude', startCommand: 'claude', tags: [] },
  ];
  state.profiles.splice(0, state.profiles.length, ...fakes, ...globalThis.__profiles.filter(p => keep.includes('all') || keep.includes(p.id)));
  state.settings.shells.defaultProfile = def;
  emit(EVENTS.profiles);
}, keep, def);

/**
 * Right-clicks a folder in Files and picks Open a terminal here, if it's offered; then closes what it opened.
 * @param {string} name the folder's name
 */
const openHere = name => app.eval(async (t, name) => {
  const row = t.$$('.files-panel .files-item').find(r => r.querySelector('.files-name')?.textContent.trim() === name);
  row.dispatchEvent(new row.ownerDocument.defaultView.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 60 }));
  await new Promise(r => setTimeout(r, 100));
  const item = t.$$('.context-menu .menu-row').find(m => m.querySelector('.menu-label')?.textContent.trim() === 'Open a terminal here');
  if (!item) {
    (await t.import('popups.js')).closeAll();
    return { offered: false };
  }
  item.click();
  await new Promise(r => setTimeout(r, 300));
  const { state, tabsOf, wsById, isRemote, profileOf } = await t.import('store.js');
  const tab = tabsOf(wsById(state.activeId))[0];
  const result = { offered: true, profile: tab?.profile, remote: tab ? isRemote(tab) : null, source: tab ? profileOf(tab)?.source ?? null : null, cwd: tab?.startCwd ?? null };
  if (tab) (await t.import('panes.js')).closeTab(tab);
  return result;
}, name);

step('Files shows this computer\'s files at the workspace\'s folder and opens its terminals with a shell of this computer: SSH or WSL default, a new folder, no shell of this computer', async () => {
  await mkdir(OUT, { recursive: true });
  const first = await mkdtemp(path.join(OUT, 'empty-ws-'));
  const second = await mkdtemp(path.join(OUT, 'empty-ws-'));
  await mkdir(path.join(first, 'alpha-marker'));
  await mkdir(path.join(second, 'beta-marker'));
  const filesLink = '.ws-layer.active .ew-page [data-ew-link="files"]';
  const openFiles = async () => {
    await app.click(filesLink);
    await until(filesNow, f => f.open && f.names.includes('beta-marker'), 'Files did not show the workspace\'s folder');
  };
  /** Opens a terminal from Files and checks it's one of this computer's shells there. @param {string} why */
  const opensLocally = async why => {
    const opened = await openHere('beta-marker');
    assert.equal(opened.offered, true, why);
    assert.ok(!['fake-ssh', 'fake-wsl', 'fake-agent'].includes(opened.profile), `${why}: opened with ${opened.profile}`);
    assert.equal(opened.remote, false, why);
    assert.ok(opened.cwd?.endsWith('beta-marker'), `${why}: opened in ${opened.cwd}`);
    await until(page, p => p.shown && p.tabs === 0, 'the empty page did not come back once the terminal closed');
    await until(filesNow, f => !f.open, 'Files did not close with its terminal');
  };
  try {
    // An SSH host first and the default: a terminal with no profile of its own would count as it, and as a server.
    await setProfiles(['all'], 'fake-ssh');
    await setFolder(first);
    await app.click(filesLink);
    await until(filesNow, f => f.open && f.names.includes('alpha-marker'), 'Files did not show the workspace\'s folder');
    await setFolder(second);
    await until(filesNow, f => f.open && f.names.includes('beta-marker') && !f.names.includes('alpha-marker'), 'Files did not follow the new folder');
    await app.screenshot('empty-files');
    await opensLocally('SSH host as the default');
    await setProfiles(['all'], 'fake-wsl');
    await openFiles();
    await opensLocally('WSL distro as the default');
    // No shell of this computer: Files still shows its folder, and offers no terminal there.
    await setProfiles([], 'fake-ssh');
    await openFiles();
    assert.deepEqual(await openHere('beta-marker'), { offered: false });
    await app.click(filesLink);
    await until(filesNow, f => !f.open, 'Files did not close');
  } finally {
    await app.eval(async t => {
      const { state, emit, EVENTS } = await t.import('store.js');
      state.profiles.splice(0, state.profiles.length, ...globalThis.__profiles);
      state.settings.shells.defaultProfile = globalThis.__default;
      state.workspaces.find(w => w.id === state.activeId).cwd = null;
      emit(EVENTS.profiles);
    });
    await rm(first, { recursive: true, force: true });
    await rm(second, { recursive: true, force: true });
  }
});

step('a chip opens its shell in this workspace, and the page goes', async () => {
  await app.click('.ws-layer.active .ew-page [data-ew-first]');
  const seen = await until(page, p => p.tabs === 1 && !p.shown, 'no terminal opened');
  assert.equal(seen.tabs, 1);
  await app.waitFor('.ws-layer.active .pane .xterm');
});
