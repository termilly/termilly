// Covers: js/scrollback.js js/palette.js js/closedterminals.js js/workspaces.js
// A hit outside the preview remains searchable after closing and reopening its terminal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';

test('search reads past the preview and reopens the whole saved terminal', async () => {
  const app = await startApp({ name: 'scrollback-search' });
  try {
    await app.waitFor('.pane .xterm');
    await skipTour(app);
    const marker = 'scrollbacktestmarker';
    await app.eval(async t => (await t.import('workspaces.js')).createWorkspace({ name: 'Read back' }).id);
    await until(() => app.eval(async t => !!(await t.import('panes.js')).focusedTab()?.view?.term), 'second terminal');
    await app.eval(async (t, marker) => {
      const { focusedTab } = await t.import('panes.js');
      const term = focusedTab().view.term;
      await new Promise(resolve => term.write(marker + '\r\n' + 'filler\r\n'.repeat(2500), resolve));
      const { openPalette } = await t.import('palette.js');
      openPalette({ filter: 'open', query: marker });
    }, marker);
    await app.waitFor('#pal-results .res');
    await app.eval(async t => {
      (await t.import('palette.js')).closePalette();
      const { state } = await t.import('store.js');
      (await t.import('workspaces.js')).closeWorkspace(state.workspaces.find(w => w.name === 'Read back'));
    });
    const preview = await app.eval(async t => {
      const [entry] = await (await t.import('closedterminals.js')).freshClosedTerminals();
      return { count: entry.outputCount, lines: entry.lines };
    });
    assert.ok(preview.count > 2500);
    assert.ok(preview.lines.length < preview.count);
    assert.ok(!preview.lines.some(line => line.includes(marker)));
    await app.eval(async (t, marker) => {
      (await t.import('palette.js')).openPalette({ filter: 'closed', query: marker });
    }, marker);
    await app.waitFor('#pal-results .res');
    await app.click('#pal-preview [data-act="go"]');
    await until(() => app.eval(async (t, marker) => {
      const { focusedTab } = await t.import('panes.js');
      const { bufferLines } = await t.import('terminals.js');
      return bufferLines(focusedTab()).some(line => line.includes(marker));
    }, marker), 'the full output to be restored');
  } finally {
    await app.stop();
  }
});
