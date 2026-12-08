// The + menu: a find box over one list (agents, shells, and entries whose submenus hold the hosts), so the menu stays
// short. The title bar's + makes things in the workspace in front; the + on a workspace's row in the sidebar (shown in
// place of its count on hover; the row's shortcut is its tooltip now), in that workspace. Run with: npm run e2e (on
// Linux, under Xvfb).
// Covers: js/newmenu.js js/newkinds.js js/sidebar.js js/settings/teams.js js/remotepc.js js/ssh.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

let app;
let failed = false;
const MENU = '#profile-menu';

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

/** What the menu shows: its headings, the profiles and other entries listed, the picked row, and whether it has the keys. */
const menuNow = () => app.eval(t => ({
  shown: !t.$('#profile-menu').hidden,
  heads: t.$$('#profile-items .menu-group > span:first-child').map(h => h.textContent),
  profiles: t.$$('#profile-items [data-profile]').map(p => p.dataset.profile),
  others: t.$$('#profile-items [data-new]').map(p => p.dataset.new),
  picked: t.$$('#profile-items .sel').map(r => r.dataset.profile ?? r.dataset.new),
  typed: t.$('#new-find').value,
  keys: t.$('#profile-menu').ownerDocument.activeElement === t.$('#new-find'),
}));
const FIND = '#new-find';
/** A shell of this computer: the first row under Terminals. */
const SHELL = '#profile-items .menu-group ~ .menu-group + [data-profile]';

/** Each workspace's id, name and how many terminals it has, and which is in front. */
const workspaces = () => app.eval(async t => {
  const { state, tabsOf } = await t.import('store.js');
  return { active: state.activeId, list: state.workspaces.map(w => ({ id: w.id, name: w.name, tabs: tabsOf(w).length })) };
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

before(async () => {
  app = await startApp({ name: 'new-menu' });
  await app.waitFor('.pane .xterm');
  // No welcome tour: offered a few seconds after a first start, its card would close a menu a step opens.
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
});

after(async () => { await app?.stop({ failed }); });

step('the + menu is one list, agents then shells, with the keys in its find box', async () => {
  await app.click('#new-button');
  const menu = await until(menuNow, m => m.shown && m.profiles.length > 0, 'the menu did not open');
  assert.deepEqual(menu.heads, ['Agents', 'Terminals']);
  assert.deepEqual(menu.others.slice(0, 2), ['worktree', 'teamRun']);
  assert.equal(menu.picked.length, 1);
  assert.equal(menu.keys, true, 'the find box did not take the keys');
  await app.screenshot('menu');
});

step('typing finds in it and Down picks the next row; opened again, nothing is typed', async () => {
  await app.type(FIND, 'worktree');
  const found = await until(menuNow, m => m.picked[0] === 'worktree', 'typing did not find the worktree agent');
  assert.ok(found.others.includes('worktree'));
  await app.screenshot('found');
  await app.type(FIND, 'zzzz');
  await app.waitFor('#profile-items .menu-empty', { text: 'Nothing found' });
  await app.type(FIND, '');
  const first = (await until(menuNow, m => m.heads.length === 2, 'the whole list did not come back')).picked[0];
  await app.key(FIND, 'ArrowDown');
  await until(menuNow, m => m.picked[0] !== first, 'Down did not pick the next row');
  await app.type(FIND, 'team');
  await app.click('#new-button');
  await until(menuNow, m => !m.shown, 'the menu did not close');
  await app.click('#new-button');
  const again = await until(menuNow, m => m.shown, 'the menu did not open again');
  assert.deepEqual([again.typed, again.picked[0], again.keys], ['', first, true]);
});

step('a shell picked from the title bar\'s + opens in the workspace in front', async () => {
  const before = await workspaces();
  await app.click(SHELL);
  const after = await until(workspaces, w => w.list.find(x => x.id === before.active).tabs === before.list.find(x => x.id === before.active).tabs + 1, 'no terminal opened');
  assert.equal(after.active, before.active);
  assert.equal((await menuNow()).shown, false);
});

step('the shortcut a row shows opens it while the find box has the keys', async () => {
  const count = (/** @type {Awaited<ReturnType<typeof workspaces>>} */ w) => w.list.find(x => x.id === w.active).tabs;
  const before = count(await workspaces());
  await app.click('#new-button');
  await until(menuNow, m => m.shown && m.keys, 'the menu did not open');
  await app.key(FIND, '!', { code: 'Digit1', ctrlKey: true, shiftKey: true });
  await until(workspaces, w => count(w) === before + 1, 'no terminal opened');
  assert.equal((await menuNow()).shown, false);
});

step('a workspace\'s row has a + in place of its shortcut, which is its tooltip; its menu makes things in that workspace', async () => {
  const second = await app.eval(async t => (await t.import('workspaces.js')).createWorkspace({ name: 'second' }).id);
  const first = (await workspaces()).list[0].id;
  await app.waitFor(`#ws-list .ws-row[data-ws="${second}"]`);
  assert.equal(await app.eval((t, id) => t.$$(`#ws-list .ws-row[data-ws="${id}"] [data-new-in]`).length, second), 1);
  await app.click(`#ws-list .ws-row[data-ws="${first}"]`);
  assert.equal(await app.eval(t => t.$$('#ws-list .ws-key').length), 0, 'the shortcut is no longer drawn on the row');
  assert.equal(await app.eval((t, id) => t.$(`#ws-list .ws-row[data-ws="${id}"]`).title, first), 'Ctrl+Alt+1');
  const before = await workspaces();
  await app.click(`#ws-list .ws-row[data-ws="${second}"] [data-new-in]`);
  const menu = await until(menuNow, m => m.shown && m.profiles.length > 0, 'the row\'s + did not open the menu');
  assert.deepEqual(menu.heads, ['Agents', 'Terminals']);
  assert.equal(await app.text(`${MENU} .new-where`), 'in second', 'the menu says which workspace it makes things in');
  await app.screenshot('in-workspace');
  // Its + is drawn in the middle of its button, on whole pixels, so the hover's outline sits evenly around it.
  const plus = await app.eval((t, id) => {
    const button = t.$(`#ws-list .ws-row[data-ws="${id}"] [data-new-in]`).getBoundingClientRect();
    const icon = t.$(`#ws-list .ws-row[data-ws="${id}"] [data-new-in] path`).getBoundingClientRect();
    return { size: button.width, drawn: icon.width, dx: (icon.left + icon.right - button.left - button.right) / 2, dy: (icon.top + icon.bottom - button.top - button.bottom) / 2 };
  }, second);
  assert.ok(plus.size > plus.drawn && plus.drawn > 0, `the + is not drawn inside its button: ${JSON.stringify(plus)}`);
  assert.deepEqual({ dx: plus.dx, dy: plus.dy }, { dx: 0, dy: 0 }, 'the + is off the middle of its button');
  await app.click(SHELL);
  const count = (/** @type {{ list: { id: string, tabs: number }[] }} */ w, /** @type {string} */ id) => w.list.find(x => x.id === id).tabs;
  const after = await until(workspaces, w => count(w, second) === count(before, second) + 1, 'no terminal opened in the second workspace');
  assert.equal(count(after, first), count(before, first), 'the workspace in front got it instead');
});

step("a workspace's right-click menu opens the same menu beside it, for that workspace, and picking closes both", async () => {
  const count = (/** @type {{ list: { id: string, tabs: number }[] }} */ w, /** @type {string} */ id) => w.list.find(x => x.id === id).tabs;
  const before = await workspaces();
  const other = before.list.find(w => w.id !== before.active);
  await app.eval((t, id) => {
    const row = t.$(`#ws-list .ws-row[data-ws="${id}"]`);
    const { left, top } = row.getBoundingClientRect();
    row.dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: left + 20, clientY: top + 5 }));
  }, other.id);
  await app.waitFor('.context-menu .menu-row');
  assert.deepEqual(await app.eval(t => t.$$('.context-menu .menu-label').slice(0, 2).map(l => l.textContent)), ['New terminal here', 'New default terminal here']);
  await app.click('.context-menu .menu-row');
  await until(menuNow, m => m.shown && m.keys, 'the menu did not open beside it');
  assert.equal(await app.text(`${MENU} .new-where`), `in ${other.name}`);
  assert.equal(await app.eval(t => t.$$('.context-menu').length), 1, 'the right-click menu did not stay');
  await app.click(SHELL);
  await until(workspaces, w => count(w, other.id) === count(before, other.id) + 1, 'no terminal opened in that workspace');
  assert.deepEqual([(await menuNow()).shown, await app.eval(t => t.$$('.context-menu').length)], [false, 0]);
});

step('Team run opens a submenu of ways in and the saved goals, its entry lit while it is open', async () => {
  await app.eval(async t => {
    const { savedGoals } = await t.import('savedgoals.js');
    const { teams } = await t.import('teamstate.js');
    const { emit, EVENTS } = await t.import('store.js');
    savedGoals.list = [{ id: 's1', name: 'Bump dependencies', goal: '', files: [], tasks: [], issues: [], teamId: teams.list[0]?.id ?? '', folder: '', branch: '', check: '' }];
    savedGoals.loaded = true;
    emit(EVENTS.savedGoals);
  });
  await app.click('#new-button');
  await until(menuNow, m => m.shown, 'the menu did not open');
  await app.click(`${MENU} [data-new="teamRun"]`);
  const rows = () => app.eval(t => t.$$('.popover.context-menu .menu-row').map(r => r.querySelector('.menu-label').firstChild.textContent));
  const seen = await until(rows, r => r.length >= 6, 'the submenu did not open');
  assert.deepEqual(seen, ['Write a goal', 'From a Markdown file', 'From a To do task', 'From a GitHub issue', 'Bump dependencies', 'New team']);
  assert.equal(await app.eval(t => t.$(`${'#profile-menu'} [data-new="teamRun"]`).classList.contains('open')), true, 'the entry is not lit');
  assert.equal(await app.eval(t => t.$$('.popover.context-menu').length), 1, 'more than one submenu');
  // The submenu fades in, and the picture is taken in each theme once it has.
  for (const theme of ['dark', 'light']) {
    await app.eval((t, name) => { t.$('html').dataset.theme = name; }, theme);
    await new Promise(resolve => setTimeout(resolve, 600));
    await app.screenshot(`submenu-${theme}`);
  }
  await app.eval(async t => { (await t.import('popups.js')).closeAll(); });
});

step('Add new Termilly computer opens the pairing dialog; Add new SSH host, first in the SSH hosts, the connection dialog', async () => {
  await app.click('#new-button');
  const menu = await until(menuNow, m => m.shown, 'the menu did not open');
  assert.equal(menu.others.indexOf('ssh') - menu.others.indexOf('computer'), 1, 'the computer is not right above the SSH hosts');
  await app.click(`${MENU} [data-new="computer"]`);
  await app.waitFor('.modal-layer [data-pc-address]');
  assert.equal((await menuNow()).shown, false);
  await app.click('.modal-layer [data-cancel]');
  await app.click('#new-button');
  await until(menuNow, m => m.shown, 'the menu did not open again');
  await app.click(`${MENU} [data-new="ssh"]`);
  await app.waitFor('.popover.context-menu .menu-row .menu-label', { text: 'Add new SSH host' });
  await app.screenshot('ssh-hosts');
  await app.click('.popover.context-menu .menu-row');
  await app.waitFor('.modal-layer .ssh-conn [name=host]');
  assert.equal((await menuNow()).shown, false);
  await app.click('.modal-layer [data-cancel]');
});

step('New team opens Settings at Teams, on a new team to fill in', async () => {
  await app.click('#new-button');
  await until(menuNow, m => m.shown, 'the menu did not open');
  await app.type(FIND, 'new team');
  await until(menuNow, m => m.picked[0] === 'team', 'New team was not found');
  await app.key(FIND, 'Enter');
  await app.waitFor('.set-teams .tm-templates');
  assert.equal(await app.eval(t => t.$('.set-teams .tm-team-name').value), 'New team');
});
