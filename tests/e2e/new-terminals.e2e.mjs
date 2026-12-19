// @ts-check
// Settings, Terminal, New terminals open: beside the terminal in use (as before), or as a tab with it. A split asked
// for by name (Split right, Split down) is a split either way.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/panes.js js/settings/terminal.js css/terminals.css js/minimal.js js/settings/appearancelayout.js src/Termilly.App/Settings/SettingGroups.cs src/Termilly.App/Settings/SettingValues.cs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** The choice in Settings, and its buttons by value (C#'s SettingValues.NewTerminals). */
const CHOICE = '.seg[data-setting="terminal.newTerminals"]';
const AS_TAB = `${CHOICE} [data-value="tab"]`;
const BESIDE = 'split';
const TAB = 'tab';

/**
 * The shown workspace's layout as words: a terminal's name, [a|b] for terminals side by side, {a,b*} for a tab group
 * (the star marks the one shown), and the name of the terminal in use.
 */
const layout = app => app.eval(async t => {
  const { state } = await t.import('store.js');
  const ws = state.workspaces.find(w => w.id === state.activeId);
  const name = id => state.tabs.get(id)?.name;
  const words = node => (node.kind === 'leaf' ? name(node.tabId)
    : node.kind === 'split' ? `[${words(node.a)}|${words(node.b)}]`
      : `{${node.items.map(i => name(i.tabId) + (i.tabId === node.active ? '*' : '')).join(',')}}`);
  return { tree: words(ws.root), inUse: name(ws.focusId) };
});

const setting = app => app.eval(async t => (await t.import('store.js')).state.settings.terminal.newTerminals);

/** Opens a terminal the way the + button does, under a name. */
const open = (app, name) => app.eval(async (t, name) => void (await t.import('panes.js')).newTab({ name }), name);

test('new terminals open beside the one in use, or as a tab with it once the setting says so', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'new-terminals' });
    await app.waitFor('.pane .xterm');
    await app.eval(async t => { [...(await t.import('store.js')).state.tabs.values()][0].name = 'one'; });

    // As it always was: beside the terminal in use.
    assert.equal(await setting(app), BESIDE);
    await open(app, 'two');
    assert.deepEqual(await layout(app), { tree: '[one|two]', inUse: 'two' });

    // Picked in Settings: the next one is a tab with the terminal in use, shown and in use.
    await app.eval(async t => (await t.import('settings.js')).openSettings('terminal'));
    await app.waitFor(AS_TAB);
    await app.click(AS_TAB);
    await until(async () => (await setting(app)) === TAB, 'the setting saved');
    await open(app, 'three');
    assert.deepEqual(await layout(app), { tree: '[one|{two,three*}]', inUse: 'three' });

    // One more joins the same tabs, after the one in use.
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { focusTab } = await t.import('panes.js');
      focusTab([...state.tabs.values()].find(tab => tab.name === 'two'));
    });
    await open(app, 'four');
    assert.deepEqual(await layout(app), { tree: '[one|{two,four*,three}]', inUse: 'four' });

    // A split asked for is still a split: beside the whole tab group.
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { splitFocused } = await t.import('panes.js');
      splitFocused('column');
      [...state.tabs.values()].at(-1).name = 'five';
    });
    assert.deepEqual(await layout(app), { tree: '[one|[{two,four*,three}|five]]', inUse: 'five' });
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

/** The shown tab of a tab group, and where its accent line lies and starts and ends (px). */
const SHOWN_TAB = '.strip-tab.active';
const line = app => app.eval((t, sel) => {
  const tab = t.$(sel);
  const own = globalThis.getComputedStyle(tab);
  const edge = globalThis.getComputedStyle(tab, '::before');
  const strip = globalThis.getComputedStyle(tab.closest('.tab-strip'));
  return { top: edge.top, bottom: edge.bottom, left: edge.left, right: edge.right, corner: own.borderTopLeftRadius, frame: own.borderLeftWidth, indent: strip.paddingLeft };
}, SHOWN_TAB);

test('a shown tab\'s accent line runs along its bottom: in Normal edge to edge, in Minimal inside its frame', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'tab-line' });
    await app.waitFor('.pane .xterm');
    await app.eval(async t => {
      (await t.import('preferences.js')).updateSettings('terminal', { newTerminals: 'tab' });
      (await t.import('panes.js')).newTab({ name: 'two' });
    });
    await app.waitFor(SHOWN_TAB);

    // The line lies along the tab's bottom, from its one outer edge to the other (placed from inside the frame).
    const normal = await line(app);
    const over = `-${normal.frame}`;
    assert.notEqual(normal.frame, '0px');
    assert.deepEqual({ bottom: normal.bottom, left: normal.left, right: normal.right }, { bottom: '0px', left: over, right: over });

    await app.eval(async t => (await t.import('preferences.js')).updateSettings('interface', { layout: 'minimal', minimalButtons: 'dock' }));
    await until(async () => (await app.eval(t => t.$('body').dataset.layout)) === 'minimal', 'Minimal shown');
    const minimal = await line(app);
    // Under the tab's name; otherwise as it was: inside the frame, and the strip keeps its room before the first tab.
    assert.deepEqual({ bottom: minimal.bottom, left: minimal.left, right: minimal.right }, { bottom: '0px', left: '0px', right: '0px' });
    assert.notEqual(minimal.indent, '0px', 'Minimal\'s line keeps the strip as it was');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

/** The choice in Settings, Appearance, Layout (C#'s SettingValues.TabMark). */
const MARK = '.seg[data-setting="interface.tabMark"]';
/**
 * How the shown tab and its terminal are drawn, and the accent and soft ring as the browser writes them. The tab's
 * edge is its own frame under the line, and otherwise the outline drawn over it: one frame of one colour on every
 * side (so its corners are drawn as its terminal's are), cut off along the bottom, with the two sides carried down.
 */
const mark = app => app.eval((t, sel) => {
  const tab = t.$(sel);
  const doc = tab.ownerDocument;
  const css = (el, part) => globalThis.getComputedStyle(el, part);
  const colour = value => {
    const probe = doc.createElement('i');
    probe.style.color = value;
    doc.body.append(probe);
    const got = css(probe).color;
    probe.remove();
    return got;
  };
  for (const moving of doc.getAnimations()) moving.finish();
  const pane = tab.closest('.tab-group').querySelector('.pane.focused');
  const over = css(tab, '::before');
  const line = over.backgroundColor === colour('var(--accent)');
  const sides = new Set([over.borderTopColor, over.borderRightColor, over.borderBottomColor, over.borderLeftColor]);
  return {
    line,
    tabEdge: line ? css(tab).borderTopColor : over.borderTopColor, tabRing: line ? 'none' : over.boxShadow,
    oneFrame: !line && sides.size === 1 && over.borderBottomWidth === over.borderTopWidth && over.clipPath !== 'none',
    sidesDown: css(tab, '::after').content !== 'none' ? css(tab, '::after').borderLeftColor : null,
    indent: tab.closest('.tab-strip').querySelector('.strip-tab').getBoundingClientRect().left - pane.getBoundingClientRect().left,
    paneEdge: css(pane).borderTopColor, paneRing: css(pane).boxShadow, overEdge: css(pane, '::after').boxShadow,
    joined: css(tab.closest('.tab-strip-bar')).marginBottom === '-1px',
    accent: colour('var(--accent)'), soft: colour('var(--accent-soft)'), strong: colour('var(--border-strong)'),
  };
}, SHOWN_TAB);

test('the shown tab is marked by a line, an accent outline, one outline with its terminal, or a soft one; Minimal follows the pick', async () => {
  let app, failed = true;
  const pick = async value => {
    await app.eval(async (t, v) => (await t.import('preferences.js')).updateSettings('interface', { tabMark: v }), value);
    await until(async () => (await app.eval(t => t.$('body').dataset.tabMark)) === value, `${value} shown`);
    return mark(app);
  };
  try {
    app = await startApp({ name: 'tab-mark' });
    await app.waitFor('.pane .xterm');
    await app.eval(async t => {
      (await t.import('preferences.js')).updateSettings('terminal', { newTerminals: 'tab' });
      (await t.import('panes.js')).newTab({ name: 'two' });
    });
    await app.waitFor(SHOWN_TAB);

    // As it was: the line, the tab's own grey edge, the terminal's soft ring.
    const line = await mark(app);
    assert.equal(await app.eval(t => t.$('body').dataset.tabMark), 'line');
    assert.equal(line.line, true);
    assert.notEqual(line.tabEdge, line.accent);
    assert.equal(line.joined, false);
    assert.equal(line.indent, 0, 'the first tab starts where its terminal does');
    assert.ok(line.paneRing.includes(line.soft), `the terminal in use has its soft ring: ${line.paneRing}`);

    // Outline: the tab's edge is the accent, no line; its terminal as before.
    const outline = await pick('outline');
    assert.deepEqual({ line: outline.line, tabEdge: outline.tabEdge, joined: outline.joined }, { line: false, tabEdge: outline.accent, joined: false });
    assert.deepEqual({ oneFrame: outline.oneFrame, sidesDown: outline.sidesDown, indent: outline.indent }, { oneFrame: true, sidesDown: outline.accent, indent: 0 });
    assert.deepEqual({ edge: outline.paneEdge, ring: outline.paneRing }, { edge: line.paneEdge, ring: line.paneRing });

    // Joined: one accent outline around the tab and its terminal, which loses the soft ring.
    const joined = await pick('joined');
    assert.deepEqual({ line: joined.line, tabEdge: joined.tabEdge, paneEdge: joined.paneEdge, ring: joined.paneRing, joined: joined.joined },
      { line: false, tabEdge: joined.accent, paneEdge: joined.accent, ring: 'none', joined: true });
    assert.deepEqual({ oneFrame: joined.oneFrame, sidesDown: joined.sidesDown, indent: joined.indent }, { oneFrame: true, sidesDown: joined.accent, indent: 0 });

    // Soft: the tab takes its terminal's edge and soft ring; the terminal as before.
    const soft = await pick('soft');
    assert.deepEqual({ line: soft.line, tabEdge: soft.tabEdge, joined: soft.joined }, { line: false, tabEdge: soft.strong, joined: true });
    assert.ok(soft.tabRing.includes(soft.soft), `the tab has the soft ring: ${soft.tabRing}`);
    assert.deepEqual({ oneFrame: soft.oneFrame, sidesDown: soft.sidesDown, indent: soft.indent }, { oneFrame: true, sidesDown: soft.strong, indent: 0 });
    assert.deepEqual({ edge: soft.paneEdge, ring: soft.paneRing }, { edge: line.paneEdge, ring: line.paneRing });

    // The choice is in Settings.
    await app.eval(async t => (await t.import('settings.js')).openSettings('appearance-layout'));
    await app.waitFor(`${MARK} [data-value="joined"]`);
    assert.equal(await app.eval((t, sel) => t.$(`${sel} button.on`).dataset.value, MARK), 'soft');

    // Minimal draws the pick as Normal does. Its terminals have no frame: Joined's accent edge is drawn over the one in use.
    await app.eval(async t => (await t.import('preferences.js')).updateSettings('interface', { layout: 'minimal', minimalButtons: 'dock' }));
    await until(async () => (await app.eval(t => t.$('body').dataset.layout)) === 'minimal', 'Minimal shown');
    const minSoft = await mark(app);
    assert.deepEqual({ line: minSoft.line, tabEdge: minSoft.tabEdge, joined: minSoft.joined, oneFrame: minSoft.oneFrame, indent: minSoft.indent },
      { line: false, tabEdge: minSoft.strong, joined: true, oneFrame: true, indent: 0 });
    assert.ok(minSoft.tabRing.includes(minSoft.soft), `the tab has the soft ring: ${minSoft.tabRing}`);
    // The shape carries on around the terminal in use: its edge drawn over it, the soft ring around it, and not
    // Minimal's own in-use edge.
    assert.ok(minSoft.overEdge.includes(minSoft.strong) && minSoft.overEdge.includes('inset') && !minSoft.overEdge.includes(minSoft.accent),
      `the terminal in use has the tab's edge: ${minSoft.overEdge}`);
    assert.ok(minSoft.paneRing.includes(minSoft.soft), `the terminal in use has the soft ring: ${minSoft.paneRing}`);
    const minOutline = await pick('outline');
    assert.deepEqual({ line: minOutline.line, tabEdge: minOutline.tabEdge, joined: minOutline.joined, sidesDown: minOutline.sidesDown, indent: minOutline.indent },
      { line: false, tabEdge: minOutline.accent, joined: false, sidesDown: minOutline.accent, indent: 0 });
    const minJoined = await pick('joined');
    assert.deepEqual({ line: minJoined.line, tabEdge: minJoined.tabEdge, joined: minJoined.joined }, { line: false, tabEdge: minJoined.accent, joined: true });
    assert.ok(minJoined.overEdge.includes(minJoined.accent) && minJoined.overEdge.includes('inset'), `the terminal in use has the accent edge: ${minJoined.overEdge}`);
    const minLine = await pick('line');
    assert.deepEqual({ line: minLine.line, joined: minLine.joined, accentEdge: minLine.tabEdge === minLine.accent }, { line: true, joined: false, accentEdge: false });
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

/** A workspace's layout by the workspace's name, written as layout() writes it. */
const layoutOf = (app, wsName) => app.eval(async (t, wsName) => {
  const { state } = await t.import('store.js');
  const ws = state.workspaces.find(w => w.name === wsName);
  const name = id => state.tabs.get(id)?.name;
  const words = node => (node.kind === 'leaf' ? name(node.tabId)
    : node.kind === 'split' ? `[${words(node.a)}|${words(node.b)}]`
      : `{${node.items.map(i => name(i.tabId) + (i.tabId === node.active ? '*' : '')).join(',')}}`);
  return words(ws.root);
}, wsName);

test('as tabs: a terminal set aside is never the tab shown, a team\'s page keeps its own layout, and the Notepad\'s tabs keep theirs', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'new-terminals-away' });
    await app.waitFor('.pane .xterm');
    const home = await app.eval(async t => {
      const { state } = await t.import('store.js');
      (await t.import('preferences.js')).updateSettings('terminal', { newTerminals: 'tab' });
      (await t.import('preferences.js')).updateSettings('interface', { tabMark: 'joined' });
      [...state.tabs.values()][0].name = 'one';
      return state.workspaces.find(w => w.id === state.activeId).name;
    });
    await open(app, 'two');
    assert.equal(await layoutOf(app, home), '{one,two*}');

    // The terminal in use is set aside but its tabs still show another: the new one is a tab after that one.
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { setAsideTab } = await t.import('panes.js');
      const two = [...state.tabs.values()].find(tab => tab.name === 'two');
      setAsideTab(two);
      // As after the terminal in use went to a window of its own while this one was set aside: it's the one left.
      state.workspaces.find(w => w.id === state.activeId).focusId = two.id;
    });
    await open(app, 'three');
    assert.equal(await layoutOf(app, home), '{one,three*,two}');

    // A terminal set aside, moved in from another workspace, goes beside the tabs: it can't be the one shown.
    await app.eval(async (t, home) => {
      const { state } = await t.import('store.js');
      const { createWorkspace } = await t.import('workspaces.js');
      const { newTab, setAsideTab, moveTab } = await t.import('panes.js');
      const other = createWorkspace({ name: 'other', startWith: 'empty', stay: true });
      const four = newTab({ wsId: other.id, name: 'four' });
      newTab({ wsId: other.id, name: 'five' });
      setAsideTab(four);
      moveTab(four, state.workspaces.find(w => w.name === home).id, { follow: false });
    }, home);
    assert.equal(await layoutOf(app, home), '[{one,three*,two}|four]');

    // A team's page lays its members out itself: they open side by side whatever the setting.
    await app.eval(async t => {
      const { createWorkspace } = await t.import('workspaces.js');
      const { newTab } = await t.import('panes.js');
      const ws = createWorkspace({ name: 'crew', startWith: 'empty', stay: true });
      ws.team = { run: 'r1' };
      newTab({ wsId: ws.id, name: 'a', team: { run: 'r1', member: 'a' } });
      newTab({ wsId: ws.id, name: 'b', team: { run: 'r1', member: 'b' } });
    });
    assert.equal(await layoutOf(app, 'crew'), '[a|b]');

    // A tab bar that isn't a terminal group's (the Notepad's) isn't pulled over what's under it.
    const pulled = await app.eval(t => {
      const bar = t.$('body').ownerDocument.createElement('div');
      bar.className = 'tab-strip-bar';
      t.$('body').append(bar);
      const got = { layout: t.$('body').dataset.layout, mark: t.$('body').dataset.tabMark, margin: globalThis.getComputedStyle(bar).marginBottom };
      bar.remove();
      return got;
    });
    assert.deepEqual(pulled, { layout: 'normal', mark: 'joined', margin: '0px' });
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

/** A tab in a group's strip, by its terminal's name. */
const stripTabOf = (app, name) => app.eval(async (t, name) => {
  const { state } = await t.import('store.js');
  return `.strip-tab[data-tab="${[...state.tabs.values()].find(tab => tab.name === name)?.id}"]`;
}, name);

test('a click on a tab in a group shows its terminal (Linux drags tabs with the system\'s drag and drop)', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'tab-click' });
    await app.waitFor('.pane .xterm');
    await app.eval(async t => {
      [...(await t.import('store.js')).state.tabs.values()][0].name = 'one';
      (await t.import('preferences.js')).updateSettings('terminal', { newTerminals: 'tab' });
    });
    await open(app, 'two');
    await app.waitFor(SHOWN_TAB);
    assert.deepEqual(await layout(app), { tree: '{one,two*}', inUse: 'two' });

    await app.click(await stripTabOf(app, 'one'));
    await until(async () => (await layout(app)).inUse === 'one', 'the clicked tab shown');
    assert.deepEqual(await layout(app), { tree: '{one*,two}', inUse: 'one' });

    // Its close button closes it, and doesn't show it first.
    await app.click(`${await stripTabOf(app, 'two')} .strip-close`);
    await until(async () => (await layout(app)).tree === 'one', 'the closed tab gone');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
