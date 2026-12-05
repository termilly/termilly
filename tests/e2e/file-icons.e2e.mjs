// @ts-check
// The Files panel's icons and its double click, as a user meets them: folders and each kind of file drawn with their
// own icon (no emoji), in colour (Line) or grey (Quiet) as Settings says; a double click on a text file opens it in
// the Notepad (shown again, not twice, the second time), on code in the preview as before, and on a text file too big
// for the Notepad in the preview instead. Right-click offers Open in Notepad on text files only.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/fileicons.js js/filepanel.js js/copyto.js js/notepad.js css/fileicons.css src/Termilly.App/Features/Notepad.cs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const NOTES = '# Notes\n\nfrom the Files panel\n';
/** Over the Notepad's 2 MB (Features/Notepad.cs). */
const TOO_BIG = 2 * 1024 * 1024 + 1;

/**
 * Where the test's folders go: not the system's temp folder, which the tree would draw on the way down and which can
 * hold far too many entries on a busy machine (130,000 on the OptiPlex).
 */
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');

/** A folder with a sub-folder, a Markdown file, JSON, code and a log too big for the Notepad. */
async function makeFolder() {
  await mkdir(OUT, { recursive: true });
  const folder = await mkdtemp(path.join(OUT, 'fileicons-'));
  await mkdir(path.join(folder, 'docs'));
  await writeFile(path.join(folder, 'notes.md'), NOTES);
  await writeFile(path.join(folder, 'settings.json'), '{ "a": 1 }\n');
  await writeFile(path.join(folder, 'script.js'), 'console.log(1);\n');
  await writeFile(path.join(folder, 'huge.log'), 'x'.repeat(TOO_BIG));
  return folder;
}

/**
 * The Files panel open on the terminal in use, at the test's folder, its files drawn. The terminal says where it is
 * as its shell would (bash under the harness has no prompt hook to tell it).
 */
async function openFiles(app, folder) {
  // No welcome tour: offered a few seconds after a first start, its card would close the menus the tests open.
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
  await app.eval(async (t, folder) => {
    const { focusedTab } = await t.import('panes.js');
    const { emit, EVENTS } = await t.import('store.js');
    const tab = focusedTab();
    (await t.import('filepanel.js')).toggleFiles(tab);
    tab.cwd = folder;
    emit(EVENTS.cwd, tab);
  }, folder);
  await until(() => app.eval(t => t.$$('.files-item .files-name').some(n => n.textContent.trim() === 'notes.md')), 'the folder\'s files in the panel');
}

/** Runs a test helper on the row of a name: marks it, then calls `act` ('dblclick' or 'contextmenu') on the mark. */
const onRow = (app, name, act) => app.eval((t, name, act) => {
  const row = t.$$('.files-item[data-i]').find(r => r.querySelector('.files-name')?.textContent.trim() === name);
  if (!row) throw new Error(`no row for ${name}`);
  t.$$('[data-e2e-row]').forEach(r => r.removeAttribute('data-e2e-row'));
  row.setAttribute('data-e2e-row', '');
  t[act]('[data-e2e-row]');
}, name, act);

/** Each row's name and its icon's kind. */
const iconKinds = app => app.eval(t => Object.fromEntries(t.$$('.files-item[data-i]').map(r => [
  r.querySelector('.files-name')?.textContent.trim(), r.querySelector('.file-icon')?.getAttribute('data-kind') ?? null])));

/** The Notepad's pages that have a file. */
const notepadFiles = app => app.eval(async t => (await t.import('notepad.js')).notepadPages().filter(p => p.path).map(p => ({ path: p.path, text: p.text })));

/** Whether the preview shows a file, by its path. */
const previewShows = (app, file) => app.eval((t, file) => t.$$('.pv-tab').some(tab => !tab.closest('.notepad-panel') && tab.getAttribute('title') === file), file);

/** Whether a row's mark is drawn in the accent colour. */
const markInAccent = (app, name) => app.eval((t, name) => {
  const row = t.$$('.files-item[data-i]').find(r => r.querySelector('.files-name')?.textContent.trim() === name);
  const mark = row?.querySelector('.fi-mark');
  if (!mark) throw new Error(`no mark on ${name}`);
  const doc = mark.ownerDocument;
  const style = el => doc.defaultView.getComputedStyle(el);
  const probe = doc.createElement('span');
  probe.style.color = 'var(--accent)';
  doc.body.append(probe);
  const accent = style(probe).color;
  probe.remove();
  return style(mark).fill === accent;
}, name);

test('the Files panel draws an icon for each kind, in colour or grey as Settings says', async () => {
  const folder = await makeFolder();
  let app, failed = true;
  try {
    app = await startApp({ folder, name: 'file-icons' });
    await app.waitFor('.xterm');
    await openFiles(app, folder);
    const kinds = await iconKinds(app);
    assert.equal(kinds.docs, 'folder');
    assert.equal(kinds['notes.md'], 'markdown');
    assert.equal(kinds['settings.json'], 'json');
    assert.equal(kinds['script.js'], 'code');
    assert.equal(kinds['huge.log'], 'log');
    assert.ok(!(await app.eval(t => t.$('.files-list').textContent.includes('📁') || t.$('.files-list').textContent.includes('📄'))), 'no emoji left');

    assert.equal(await app.eval(t => t.$('body').dataset.fileIcons), 'line', 'Line unless Quiet is picked');
    assert.equal(await markInAccent(app, 'notes.md'), false, 'Line: the Markdown mark in its own colour');
    await app.eval(async t => (await t.import('preferences.js')).updateSettings('interface', { fileIcons: 'quiet' }));
    await until(async () => (await app.eval(t => t.$('body').dataset.fileIcons)) === 'quiet', 'Quiet shown');
    assert.equal(await markInAccent(app, 'notes.md'), true, 'Quiet: a Notepad file\'s mark in the accent');
    assert.equal(await markInAccent(app, 'script.js'), false, 'Quiet: code stays grey');
    failed = false;
  } finally {
    await app?.stop({ failed });
    await rm(folder, { recursive: true, force: true });
  }
});

test('a double click opens a text file in the Notepad, code in the preview, a file too big for the Notepad in the preview', async () => {
  const folder = await makeFolder();
  const notes = path.join(folder, 'notes.md');
  let app, failed = true;
  try {
    app = await startApp({ folder, name: 'file-icons-open' });
    await app.waitFor('.xterm');
    await openFiles(app, folder);

    await onRow(app, 'notes.md', 'dblclick');
    await until(async () => (await notepadFiles(app)).some(p => p.path === notes), 'notes.md in the Notepad');
    assert.equal((await notepadFiles(app)).find(p => p.path === notes)?.text, NOTES);
    assert.equal(await app.eval(t => t.$('.notepad-panel:not(.todo-panel)').hidden), false, 'the Notepad shown');

    await onRow(app, 'notes.md', 'dblclick');
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal((await notepadFiles(app)).filter(p => p.path === notes).length, 1, 'shown again, not opened twice');

    await onRow(app, 'script.js', 'dblclick');
    await until(() => previewShows(app, path.join(folder, 'script.js')), 'script.js in the preview');

    await onRow(app, 'huge.log', 'dblclick');
    await until(() => previewShows(app, path.join(folder, 'huge.log')), 'huge.log in the preview');
    assert.ok(!(await notepadFiles(app)).some(p => p.path.endsWith('huge.log')), 'not in the Notepad');
    failed = false;
  } finally {
    await app?.stop({ failed });
    await rm(folder, { recursive: true, force: true });
  }
});

test('right-click offers Open in Notepad on text files, not on code', async () => {
  const folder = await makeFolder();
  let app, failed = true;
  try {
    app = await startApp({ folder, name: 'file-icons-menu' });
    await app.waitFor('.xterm');
    await openFiles(app, folder);
    const entries = async name => {
      await onRow(app, name, 'contextmenu');
      await app.waitFor('.menu-row');
      const words = await app.eval(t => t.$$('.menu-row').map(r => r.textContent.trim()));
      await app.eval(t => t.key(null, 'Escape'));
      await until(() => app.eval(t => !t.$('.menu-row')), 'the menu closed');
      return words;
    };
    assert.ok((await entries('settings.json')).includes('Open in Notepad'));
    assert.ok(!(await entries('script.js')).includes('Open in Notepad'));
    failed = false;
  } finally {
    await app?.stop({ failed });
    await rm(folder, { recursive: true, force: true });
  }
});
