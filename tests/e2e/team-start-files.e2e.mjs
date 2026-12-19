// Start team run in the Files menu of a Markdown file: after Open in Notepad, none on a text file, and clicked through to the
// start page with the file in the goal; shot in both themes. The fixture lives under the home folder, not /tmp: the tree opens
// down to the terminal's folder and lists every folder on the way, and a /tmp with a hundred thousand leftovers of earlier test
// runs froze the app for minutes (what looked like a hang of Files beside a start page was that).
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/teamstartentry.js js/filepanel.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { noTour, clickText, until } from './gitsteps.mjs';
import { menuSteps, START_FILE, MENU_ROW } from './startmenus.mjs';

const SEARCH = '[data-files-search]';
let repo;
let app;
let scratch = '';
let failed = false;
const { rows, shoot, startPage, fileNames } = menuSteps(() => app);

/**
 * Clicks (or right-clicks) the deepest row of the tree with exactly this name: the tree starts at / and lists the home folder
 * too, where other names like it exist.
 * @param {string} name @param {boolean} right
 */
const onRow = (name, right) => until(() => app.eval((t, want, isRight) => {
  const found = t.$$('.files-item').filter(e => e.querySelector('.files-name')?.textContent.trim() === want);
  const el = found.sort((a, b) => Number(b.dataset.depth) - Number(a.dataset.depth))[0];
  if (!el) return false;
  el.setAttribute('data-e2e-target', '');
  try {
    if (isRight) t.contextmenu('[data-e2e-target]');
    else t.click('[data-e2e-target]');
  } finally {
    el.removeAttribute('data-e2e-target');
  }
  return true;
}, name, right), `the row ${name}`);

before(async () => {
  scratch = await mkdtemp(path.join(homedir(), '.e2e-start-files-'));
  const tmp = process.env.TMPDIR;
  process.env.TMPDIR = scratch;
  try {
    repo = await makeRepo({ files: { 'docs/plan.md': '# Plan\n\nDo it.\n', 'notes.txt': 'n\n' } });
  } finally {
    if (tmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = tmp;
  }
  app = await startApp({ name: 'team-start-files', folder: repo.path });
  await app.waitFor('.pane .xterm');
  await noTour(app);
  // The terminal that is in the repository's folder (the other one is at home).
  await app.eval(async (t, folder) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(x => x.view?.term && x.cwd === folder);
    (await t.import('filepanel.js')).toggleFiles(tab);
  }, repo.path);
  await app.waitFor(SEARCH);
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

test('a Markdown file has Start team run with this file after Open in Notepad, a text file has none, and it opens the start page', async () => {
  try {
    // Found with the panel's search, which looks in the terminal's folder: the tree itself doesn't open down to it here.
    await app.type(SEARCH, 'notes.txt');
    await onRow('notes.txt', true);
    await app.waitFor(MENU_ROW);
    assert.ok(!(await rows()).includes(START_FILE), 'a .txt file has no Start entry');
    await app.key('.context-menu', 'Escape');
    await until(() => app.eval(t => !t.$('.context-menu:not([hidden])')), 'the menu to close');
    await app.type(SEARCH, 'plan.md');
    await onRow('plan.md', true);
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

