// @ts-check
// Double-click on a terminal in the sidebar renames it there, as it does on its title bar's name.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/sidebar.js js/rename.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const ROW = '.ws-item .tab-row[data-tab]';
const FIELD = `${ROW} .rename-input`;

test('a double-click on a terminal in the sidebar renames it', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'sidebar-rename' });
    await app.waitFor('.pane .xterm');
    await app.eval((t, row) => t.dblclick(`${row} .name`), ROW);
    await app.waitFor(FIELD);
    await app.type(FIELD, 'server');
    await app.key(FIELD, 'Enter');
    await app.waitFor(FIELD, { gone: true });
    await until(async () => await app.text(`${ROW} .name`) === 'server', 'the sidebar does not show the new name');
    assert.equal(await app.text('.pane .pane-name'), 'server');

    await app.eval((t, row) => t.dblclick(row), ROW);
    await app.waitFor(FIELD);
    await app.key(FIELD, 'Escape');
    await app.waitFor(FIELD, { gone: true });
    assert.equal(await app.text(`${ROW} .name`), 'server');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
