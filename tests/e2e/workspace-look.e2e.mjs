// How workspaces look (Settings › Appearance › Layout, js/workspacelook.js): their colour (the sidebar's dots, the
// title bar's, the collapsed sidebar's tiles, the swatches in menus, the Minimal dock's dot) and the sidebar's tree
// lines, each switched off and on with its switch in Settings, and how the sidebar marks the open terminal and its workspace.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/workspacelook.js js/sidebar.js js/workspaces.js css/sidebar.css css/sidebarmark.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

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

/** Flips a switch in Settings › Appearance › Layout, as the user does, then closes Settings. @param {string} key */
const flip = key => app.eval(async (t, key) => {
  (await t.import('settings.js')).openSettings('appearance-layout');
  await t.waitFor(`[data-setting="interface.${key}"]`);
  t.click(`[data-setting="interface.${key}"]`);
  await new Promise(r => setTimeout(r, 150));
  (await t.import('settings/page.js')).closeSettings();
  const { state } = await t.import('store.js');
  return state.settings.interface[key];
}, key);

/** Saves interface settings that have no switch here (the layout). @param {Record<string, unknown>} values */
const setInterface = values => app.eval(async (t, values) => {
  const { GROUPS } = await t.import('store.js');
  (await t.import('preferences.js')).updateSettings(GROUPS.interface, values);
  await new Promise(r => setTimeout(r, 150));
}, values);

/** Whether each place shows its workspace colour, and the sidebar its tree line. */
const looks = () => app.eval(async t => {
  const shows = el => !!el && el.ownerDocument.defaultView.getComputedStyle(el).display !== 'none';
  const tree = t.$('#sidebar .tab-tree');
  // The other workspace's swatch in a terminal's Move to workspace menu, opened as a right-click opens it.
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(x => x.wsId === state.activeId);
  (await t.import('tabmenu.js')).openTabMenu(tab, { x: 40, y: 40 });
  const move = t.$$('.context-menu .menu-row').find(r => r.querySelector('.menu-label').textContent.trim() === 'Move to workspace');
  move.dispatchEvent(new move.ownerDocument.defaultView.MouseEvent('mouseenter'));
  await new Promise(r => setTimeout(r, 50));
  const swatch = shows(t.$$('.context-menu .ws-swatch').at(-1));
  (await t.import('popups.js')).closeAll();
  return {
    sidebarDot: shows(t.$('#sidebar .ws-dot')),
    crumbDot: shows(t.$('.crumb-dot')),
    swatch,
    treeLine: tree ? tree.ownerDocument.defaultView.getComputedStyle(tree).borderLeftColor !== 'rgba(0, 0, 0, 0)' : null,
  };
});

before(async () => {
  app = await startApp({ name: 'workspace-look' });
  await app.waitFor('.pane .xterm');
  await app.waitFor('#sidebar .tab-tree');
  // Another workspace, for the Move to workspace menu to offer.
  await app.eval(async t => (await t.import('workspaces.js')).createWorkspace({ name: 'second', stay: true }));
});

after(async () => { await app?.stop({ failed }); });

step('a new installation starts without the colours and tree lines', async () => {
  const shown = await looks();
  assert.deepEqual({ sidebarDot: shown.sidebarDot, crumbDot: shown.crumbDot, swatch: shown.swatch, treeLine: shown.treeLine },
    { sidebarDot: false, crumbDot: false, swatch: false, treeLine: false });
});

step('switched on, the colours and tree lines show', async () => {
  assert.equal(await flip('workspaceDots'), true);
  assert.equal(await flip('treeLines'), true);
  const shown = await looks();
  assert.deepEqual({ sidebarDot: shown.sidebarDot, crumbDot: shown.crumbDot, swatch: shown.swatch, treeLine: shown.treeLine },
    { sidebarDot: true, crumbDot: true, swatch: true, treeLine: true });
});

step('Colour dots off takes every workspace colour away, and only that', async () => {
  assert.equal(await flip('workspaceDots'), false);
  const shown = await looks();
  assert.deepEqual({ sidebarDot: shown.sidebarDot, crumbDot: shown.crumbDot, swatch: shown.swatch, treeLine: shown.treeLine },
    { sidebarDot: false, crumbDot: false, swatch: false, treeLine: true });
  // The collapsed sidebar goes plain: the open one's bar in the accent, not the workspace's colour.
  await app.eval(async t => (await t.import('sidebar.js')).setSidebarOpen(false));
  await app.waitFor('.rail-tile');
  const tile = await app.eval(t => {
    const el = t.$('.rail-tile');
    const style = prop => el.ownerDocument.defaultView.getComputedStyle(prop ? el : el.ownerDocument.documentElement);
    return { colour: style(true).getPropertyValue('--c').trim(), accent: style(false).getPropertyValue('--accent').trim() };
  });
  assert.equal(tile.colour, tile.accent);
  await app.eval(async t => (await t.import('sidebar.js')).setSidebarOpen(true));
  assert.equal(await flip('workspaceDots'), true);
  assert.equal((await looks()).sidebarDot, true);
});

step('Tree lines off takes only the lines away', async () => {
  assert.equal(await flip('treeLines'), false);
  const shown = await looks();
  assert.deepEqual({ sidebarDot: shown.sidebarDot, treeLine: shown.treeLine }, { sidebarDot: true, treeLine: false });
  assert.equal(await flip('treeLines'), true);
  assert.equal((await looks()).treeLine, true);
});

/** What the sidebar's open terminal and its workspace have as their mark. */
const marks = () => app.eval(t => {
  const look = el => {
    if (!el) return null;
    const view = el.ownerDocument.defaultView;
    return { filled: view.getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)', after: view.getComputedStyle(el, '::after').content !== 'none' };
  };
  const row = t.$('#sidebar .ws-row.active');
  return { terminal: look(t.$('#sidebar .tab-row.focused')), workspace: look(row), block: look(row.parentElement).filled };
});

/** Picks a choice in Settings › Appearance › Layout by its name, then closes Settings. @param {string} key @param {string} name */
const choose = (key, name) => app.eval(async (t, key, name) => {
  (await t.import('settings.js')).openSettings('appearance-layout');
  t.$$(`[data-setting="interface.${key}"] button`).find(b => b.textContent.trim() === name).click();
  (await t.import('settings/page.js')).closeSettings();
  await new Promise(r => setTimeout(r, 300));
}, key, name);

/** The colours of the open terminal's mark and its workspace's, and whether the workspace's name is in a colour of its own. */
const colours = () => app.eval(t => {
  const row = t.$('#sidebar .ws-row.active');
  const view = row.ownerDocument.defaultView;
  const paint = el => [view.getComputedStyle(el).backgroundColor, view.getComputedStyle(el, '::after').backgroundColor].join();
  return { same: paint(t.$('#sidebar .tab-row.focused')) === paint(row), named: view.getComputedStyle(row.querySelector('.ws-name')).color !== view.getComputedStyle(row).color };
});

/** Whether the open workspace's name, and every other's, is in the colour of its dot (dark themes: light makes it darker). */
const namesInColour = () => app.eval(t => {
  const inColour = row => {
    const styleOf = selector => row.ownerDocument.defaultView.getComputedStyle(row.querySelector(selector));
    return styleOf('.ws-name').color === styleOf('.ws-dot').backgroundColor;
  };
  const others = t.$$('#sidebar .ws-row[data-ws]:not(.active)');
  return { open: inColour(t.$('#sidebar .ws-row.active')), others: others.length > 0 && others.every(inColour) };
});

step('Colour names gives every workspace its colour, and the accent colour wins on the open one', async () => {
  await setInterface({ theme: 'dark' });
  // Colours of their own, none the accent's, so they can all be told apart.
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { setWorkspaceColor } = await t.import('workspaces.js');
    state.workspaces.forEach((ws, i) => setWorkspaceColor(ws, ['#3fb950', '#f0883e', '#58a6ff'][i % 3]));
  });
  assert.deepEqual(await namesInColour(), { open: false, others: false });
  assert.equal(await flip('workspaceNameColors'), true);
  for (const [name, open] of /** @type {const} */ ([['Softer mark', true], ['Normal', true], ['Accent colour', false]])) {
    await choose('workspaceMark', name);
    assert.deepEqual(await namesInColour(), { open, others: true }, name);
    assert.equal((await colours()).named, true, name);
  }
  assert.equal(await flip('workspaceNameColors'), false);
});

step('Highlight marks the terminal in four ways, and its workspace softer, by name, or whole once folded', async () => {
  const none = { filled: false, after: false };
  for (const [name, mark, block] of /** @type {const} */ ([['Full row', { filled: false, after: true }, false], ['Block', { filled: true, after: false }, true],
    ['Bar', { filled: false, after: true }, false], ['Terminal', { filled: true, after: false }, false]])) {
    await choose('sidebarMark', name);
    await choose('workspaceMark', 'Softer mark');
    assert.deepEqual(await marks(), { terminal: mark, workspace: mark, block }, `${name}, softer`);
    assert.deepEqual(await colours(), { same: false, named: false }, `${name}, softer`);
    await choose('workspaceMark', 'Accent colour');
    assert.deepEqual(await marks(), { terminal: mark, workspace: none, block }, name);
    assert.equal((await colours()).named, true, name);
    await choose('workspaceMark', 'Normal');
    assert.deepEqual(await marks(), { terminal: mark, workspace: none, block }, `${name}, normal`);
    assert.equal((await colours()).named, false, `${name}, normal`);
    await app.screenshot(`highlight-${name.replace(' ', '-')}`);
    const fold = () => app.eval(async t => {
      t.$('#sidebar .ws-row.active .ws-chev').click();
      await new Promise(r => setTimeout(r, 300));
    });
    await fold();
    assert.deepEqual(await marks(), { terminal: null, workspace: mark, block: false }, `${name}, folded`);
    await fold();
  }
});

step('opening another workspace moves none of them, whatever the highlight', async () => {
  const tops = () => app.eval(t => t.$$('#sidebar .ws-row').map(r => Math.round(r.getBoundingClientRect().top)));
  const open = index => app.eval(async (t, index) => {
    t.$$('#sidebar .ws-row')[index].click();
    await new Promise(r => setTimeout(r, 300));
  }, index);
  for (const name of ['Block', 'Full row', 'Bar', 'Terminal']) {
    await choose('sidebarMark', name);
    await open(1);
    const second = await tops();
    await open(0);
    assert.deepEqual(await tops(), second, name);
  }
});

step("a terminal's icon and No terminals start under their workspace's name", async () => {
  await setInterface({ workspaceDots: false });
  const off = await app.eval(async t => {
    await new Promise(r => setTimeout(r, 200));
    const start = el => el.getBoundingClientRect().left + parseFloat(el.ownerDocument.defaultView.getComputedStyle(el).paddingLeft);
    return t.$$('#sidebar .ws-item').flatMap(ws => [...ws.querySelectorAll('.tab-tree > .tab-row, .tab-tree > .tab-empty')].map(row => start(row) - start(ws.querySelector('.ws-name'))));
  });
  await setInterface({ workspaceDots: true });
  assert.ok(off.length > 0);
  assert.deepEqual(off.filter(x => Math.abs(x) >= 0.5), []);
});

step("a workspace's + is in line with the header's, with and without a scrollbar", async () => {
  const offset = height => app.eval(async (t, height) => {
    const list = t.$('#ws-list .side-spaces');
    const plus = t.$('#sidebar .ws-new');
    list.style.maxHeight = height;
    plus.classList.add('open'); // shown as while its menu is open: the test has no pointer to hover with
    const middle = el => { const r = el.getBoundingClientRect(); return (r.left + r.right) / 2; };
    const seen = { scrolls: list.scrollHeight > list.clientHeight, off: Math.abs(middle(plus.querySelector('path')) - middle(t.$('#ws-add path'))) };
    plus.classList.remove('open');
    list.style.maxHeight = '';
    return seen;
  }, height);
  for (const [height, scrolls] of /** @type {const} */ ([['', false], ['40px', true]])) {
    const seen = await offset(height);
    assert.equal(seen.scrolls, scrolls);
    assert.ok(seen.off < 1, `${seen.off}px off`);
  }
});

step("in Minimal the dock's dot beside the name goes with Colour dots", async () => {
  await setInterface({ layout: 'minimal', minimalButtons: 'dock' });
  await app.waitFor('.dock-ws-dot');
  const dock = () => app.eval(t => {
    const dot = t.$('.dock-ws-dot');
    const style = dot.ownerDocument.defaultView.getComputedStyle(dot);
    return { shows: style.display !== 'none' };
  });
  assert.equal((await dock()).shows, true);
  assert.equal(await flip('workspaceDots'), false);
  assert.equal((await dock()).shows, false);
  assert.equal(await flip('workspaceDots'), true);
  assert.equal((await dock()).shows, true);
  await setInterface({ layout: 'normal' });
});
