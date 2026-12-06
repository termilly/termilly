// Start team run in the Files menu of a Markdown file: after Open in Notepad, none on a text file, and clicked through to the
// start page with the file in the goal; shot in both themes. Alone in its app: Files opened beside the To do panel and a start
// page can hang the app (seen at the base commit too), so no other panel is opened here.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamstartentry.js js/filepanel.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { noTour, clickText, until } from './gitsteps.mjs';
import { menuSteps, START_FILE, MENU_ROW } from './startmenus.mjs';

let repo;
let app;
let failed = false;
const { rightClickText, rows, shoot, startPage, fileNames } = menuSteps(() => app);

before(async () => {
  repo = await makeRepo({ files: { 'docs/plan.md': '# Plan\n\nDo it.\n', 'notes.txt': 'n\n' } });
  app = await startApp({ name: 'team-start-files', folder: repo.path });
  await app.waitFor('.pane .xterm');
  await noTour(app);
  // The terminal that is in the repository's folder (the other one is at home).
  await app.eval(async (t, folder) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(x => x.view?.term && x.cwd === folder);
    (await t.import('filepanel.js')).toggleFiles(tab);
  }, repo.path);
  await app.waitFor('.files-item', { text: 'notes.txt' });
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

test('a Markdown file has Start team run with this file after Open in Notepad, a text file has none, and it opens the start page', async () => {
  try {
    await rightClickText('.files-item', 'notes.txt');
    await app.waitFor(MENU_ROW);
    assert.ok(!(await rows()).includes(START_FILE), 'a .txt file has no Start entry');
    await app.key('.context-menu', 'Escape');
    await until(() => app.eval(t => !t.$('.context-menu:not([hidden])')), 'the menu to close');
    await clickText(app, '.files-item', 'docs');
    await app.waitFor('.files-item', { text: 'plan.md' });
    await rightClickText('.files-item', 'plan.md');
    await app.waitFor(MENU_ROW);
    assert.deepEqual((await rows()).slice(0, 2), ['Open in Notepad', START_FILE]);
    await shoot('files-menu');
    await clickText(app, MENU_ROW, START_FILE);
    await app.waitFor('.tm-start');
    assert.deepEqual(fileNames(await startPage()), ['plan.md']);
  } catch (e) {
    failed = true;
    await app?.screenshot('files-menu-failed').catch(() => null);
    throw e;
  }
});
