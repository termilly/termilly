// @ts-check
// Every panel's title bar is a terminal's: the sidebar's, Files', Clipboard's, the notification center's, the Notepad's
// and To do's have the same height, fill and text, dim until the panel is in use; names in the sidebar are as big.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/filepanel.js js/clipboard.js js/inboxpanel.js css/base.css css/panes.css css/panels.css css/sidebar.css css/windows.css
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

/** The terminal's title bar every other is held to. */
const TERMINAL = { bar: '.pane .pane-header', title: '.pane .pane-title' };
/** The other panels: their title bar, their title, and how the page opens a docked one. */
const PANELS = [
  { name: 'Workspaces', bar: '.side-head', title: '.side-head > span' },
  { name: 'Files', bar: '.files-panel > .files-head', title: '.files-panel .files-title', module: 'filepanel.js', toggle: 'toggleFiles' },
  { name: 'Clipboard', bar: '.clips-panel > .files-head', title: '.clips-panel .files-title', module: 'clipboard.js', toggle: 'toggleClips' },
  { name: 'Notifications', bar: '.inbox-panel > .files-head', title: '.inbox-panel .files-title', module: 'inboxpanel.js', toggle: 'toggleInbox' },
  { name: 'Notepad', bar: '.notepad-panel:not(.todo-panel) > .files-head', title: '.notepad-panel:not(.todo-panel) .files-title', module: 'notepad.js', toggle: 'toggleNotepadFromKeys' },
  { name: 'To do', bar: '.todo-panel > .files-head', title: '.todo-panel .files-title', module: 'todopanel.js', toggle: 'toggleTodo' },
];

/** Opens or closes a docked tool as its toolbar button does. */
const toggle = (app, panel) => app.eval(async (t, m, f) => (await t.import(m))[f](), panel.module, panel.toggle);

/** A title bar as it's drawn. */
const look = (app, { bar, title }) => app.eval((t, barAt, titleAt) => {
  const barStyle = globalThis.getComputedStyle(t.$(barAt));
  const text = globalThis.getComputedStyle(t.$(titleAt));
  return {
    height: t.$(barAt).offsetHeight, fill: barStyle.backgroundColor, line: barStyle.borderBottom,
    size: text.fontSize, weight: text.fontWeight, letters: text.textTransform, spacing: text.letterSpacing,
  };
}, bar, title);

const colorOf = (app, selector) => app.eval((t, at) => globalThis.getComputedStyle(t.$(at)).color, selector);
const sizeOf = (app, selector) => app.eval((t, at) => globalThis.getComputedStyle(t.$(at)).fontSize, selector);

test('every panel has the terminal’s title bar, bright only while in use', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'title-bars' });
    await app.waitFor('.pane.focused .xterm');
    const terminal = await look(app, TERMINAL);
    for (const panel of PANELS) {
      if (panel.module) await toggle(app, panel);
      await app.waitFor(panel.title);
      assert.deepEqual(await look(app, panel), terminal, panel.name);
      if (panel.module) await toggle(app, panel);
    }
    assert.equal(await sizeOf(app, '.tab-row .name'), terminal.size, 'a terminal in the sidebar');
    assert.equal(await sizeOf(app, '.ws-row .ws-name'), terminal.size, 'a workspace in the sidebar');

    const [, files, clips] = PANELS;
    await toggle(app, files);
    await toggle(app, clips);
    await app.waitFor('.clips-panel .files-search');
    await app.eval(t => t.$('.clips-panel .files-search').focus());
    const bright = await colorOf(app, '.pane.focused .pane-title');
    await app.waitFor('.clips-panel:focus-within');
    // The colour fades in: wait for it to arrive.
    await app.eval(t => Promise.all(t.$('.clips-panel .files-title').getAnimations().map(a => a.finished)));
    assert.equal(await colorOf(app, clips.title), bright, 'Clipboard, in use');
    assert.notEqual(await colorOf(app, files.title), bright, 'Files, not in use');
    assert.equal(await app.text(files.title), `Files ${await app.text('.pane.focused .pane-name')}`, 'the terminal after Files, no workspace');
    await app.screenshot();
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
