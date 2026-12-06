// The + menu: one row of icons picks what's listed (terminals, agents and teams, hosts and serial), so the menu stays
// short. The title bar's + makes things in the workspace in front; the + on a workspace's row in the sidebar (shown in
// place of its count on hover; the row's shortcut is its tooltip now), in that workspace. Run with: npm run e2e (on
// Linux, under Xvfb).
// Covers: js/newmenu.js js/sidebar.js js/settings/teams.js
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

/** What the menu shows: the kind lit, its title, the profiles listed and the other entries. */
const menuNow = () => app.eval(t => ({
  shown: !t.$('#profile-menu').hidden,
  kinds: t.$$('#profile-menu .new-kind').map(k => k.dataset.newKind),
  on: t.$('#profile-menu .new-kind.on')?.dataset.newKind ?? null,
  title: t.$('#profile-menu .new-title').textContent.trim(),
  profiles: t.$$('#profile-items [data-profile]').map(p => p.dataset.profile),
  others: t.$$('#profile-items [data-new]').map(p => p.dataset.new),
}));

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

step('the + menu opens on Terminals: three kinds in a row of icons, and only the shells listed', async () => {
  await app.click('#new-button');
  const menu = await until(menuNow, m => m.shown && m.profiles.length > 0, 'the menu did not open');
  assert.deepEqual(menu.kinds, ['terminals', 'agents', 'hosts']);
  assert.equal(menu.on, 'terminals');
  assert.equal(menu.title, 'Terminals');
  assert.deepEqual(menu.others, [], 'no agent, team or refresh entries among the terminals');
  await app.screenshot('terminals');
});

step('Agents and teams lists the worktree agent, a team run and a new team; Hosts and serial none of the shells', async () => {
  const shells = (await menuNow()).profiles;
  await app.click(`${MENU} [data-new-kind="agents"]`);
  const agents = await until(menuNow, m => m.on === 'agents', 'the kind did not change');
  assert.equal(agents.title, 'Agents and teams');
  assert.deepEqual(agents.profiles, []);
  assert.deepEqual(agents.others, ['worktree', 'teamRun', 'team']);
  await app.screenshot('agents');
  await app.click(`${MENU} [data-new-kind="hosts"]`);
  const hosts = await until(menuNow, m => m.on === 'hosts', 'the kind did not change');
  assert.equal(hosts.title, 'Hosts and serial');
  assert.ok(hosts.profiles.every(p => !shells.includes(p)), 'a shell is listed among the hosts');
  assert.ok(hosts.profiles.length > 0 || await app.eval(t => t.$$('#profile-items .menu-empty').length) === 1, 'no hosts, and nothing said');
  await app.screenshot('hosts');
});

/** Whether the keys are in the menu: on one of its entries, or on the kind shown. */
const keysInMenu = () => app.eval(t => {
  const menu = t.$('#profile-menu');
  return menu.contains(menu.ownerDocument.activeElement);
});

step('Left and Right go through the kinds, and the menu opens again on the kind it was left on', async () => {
  assert.equal(await keysInMenu(), true, 'the keys left the menu when its kind changed');
  await app.key(MENU, 'ArrowRight');
  await until(menuNow, m => m.on === 'terminals', 'Right did not go on to Terminals');
  await app.key(MENU, 'ArrowLeft');
  await until(menuNow, m => m.on === 'hosts', 'Left did not go back to Hosts');
  await app.click('#new-button');
  await until(menuNow, m => !m.shown, 'the menu did not close');
  await app.click('#new-button');
  await until(menuNow, m => m.shown && m.on === 'hosts', 'the menu did not open on Hosts again');
  assert.equal(await keysInMenu(), true, 'opened on a kind, the menu did not take the keys');
  await app.key(MENU, 'ArrowRight');
  await until(menuNow, m => m.on === 'terminals', 'Right did not go on to Terminals');
});

step('a shell picked from the title bar\'s + opens in the workspace in front', async () => {
  const before = await workspaces();
  await app.click('#profile-items [data-profile]');
  const after = await until(workspaces, w => w.list.find(x => x.id === before.active).tabs === before.list.find(x => x.id === before.active).tabs + 1, 'no terminal opened');
  assert.equal(after.active, before.active);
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
  assert.equal(menu.on, 'terminals');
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
  await app.click('#profile-items [data-profile]');
  const count = (/** @type {{ list: { id: string, tabs: number }[] }} */ w, /** @type {string} */ id) => w.list.find(x => x.id === id).tabs;
  const after = await until(workspaces, w => count(w, second) === count(before, second) + 1, 'no terminal opened in the second workspace');
  assert.equal(count(after, first), count(before, first), 'the workspace in front got it instead');
});

step('Start a team run opens a submenu of ways in and the saved goals, its entry lit while it is open', async () => {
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
  await app.click(`${MENU} [data-new-kind="agents"]`);
  await app.click(`${MENU} [data-new="teamRun"]`);
  const rows = () => app.eval(t => t.$$('.popover.context-menu .menu-row').map(r => r.querySelector('.menu-label').firstChild.textContent));
  const seen = await until(rows, r => r.length >= 5, 'the submenu did not open');
  assert.deepEqual(seen, ['Write a goal', 'From a Markdown file', 'From a To do task', 'From a GitHub issue', 'Bump dependencies']);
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

step('New team opens Settings at Teams, on a new team to fill in', async () => {
  await app.click('#new-button');
  await until(menuNow, m => m.shown, 'the menu did not open');
  await app.click(`${MENU} [data-new-kind="agents"]`);
  await app.click(`${MENU} [data-new="team"]`);
  await app.waitFor('.set-teams .tm-templates');
  assert.equal(await app.eval(t => t.$('.set-teams .tm-team-name').value), 'New team');
});
