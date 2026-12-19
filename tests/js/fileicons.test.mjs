// Tests for fileicons.js: what kind a file is, which the Notepad opens, and that every icon is a 16 by 16 drawing of
// whole pixels, so none is ever blurred.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILE_KIND, FILE_MARK_VARIABLES, ICON_GRIDS, ICON_PART, ICON_SIZE, faintFileMarks, fileKind, opensInNotepad, entryIconHtml } from '../../src/Termilly.Desktop/wwwroot/js/fileicons.js';

test('a file is known by its extension, in any case', () => {
  assert.equal(fileKind('README.md'), FILE_KIND.markdown);
  assert.equal(fileKind('NOTES.TXT'), FILE_KIND.text);
  assert.equal(fileKind('appsettings.json'), FILE_KIND.json);
  assert.equal(fileKind('termilly.yml'), FILE_KIND.config);
  assert.equal(fileKind('build.log'), FILE_KIND.log);
  assert.equal(fileKind('downloads.csv'), FILE_KIND.table);
  assert.equal(fileKind('install.ps1'), FILE_KIND.code);
  assert.equal(fileKind('logo.png'), FILE_KIND.picture);
  assert.equal(fileKind('release.zip'), FILE_KIND.archive);
  assert.equal(fileKind('termilly.exe'), FILE_KIND.other);
});

test('dot files go by the name after the dot, and LICENSE-like names are text', () => {
  assert.equal(fileKind('.gitignore'), FILE_KIND.config);
  assert.equal(fileKind('.editorconfig'), FILE_KIND.config);
  assert.equal(fileKind('LICENSE'), FILE_KIND.text);
  assert.equal(fileKind('Makefile'), FILE_KIND.other);
});

test('the Notepad opens text files, and leaves code, pictures and the rest to the preview', () => {
  for (const name of ['a.md', 'a.txt', 'a.json', 'a.yaml', 'a.toml', 'a.ini', '.env', 'a.log', 'a.csv', '.gitignore', 'LICENSE']) {
    assert.ok(opensInNotepad(name), `${name} opens in the Notepad`);
  }
  for (const name of ['a.js', 'a.cs', 'a.xml', 'a.png', 'a.zip', 'a.exe', 'Makefile']) {
    assert.ok(!opensInNotepad(name), `${name} stays in the preview`);
  }
});

test('every drawing is 16 by 16, of known letters only', () => {
  for (const [name, grid] of Object.entries(ICON_GRIDS)) {
    assert.equal(grid.length, ICON_SIZE, `${name} rows`);
    for (const row of grid) {
      assert.equal(row.length, ICON_SIZE, `${name}: ${row}`);
      assert.ok([...row].every(c => c === '.' || c in ICON_PART), `${name}: ${row}`);
    }
  }
});

test('every kind has its own drawing, and each but other has a mark', () => {
  const drawings = Object.values(FILE_KIND).map(kind => ICON_GRIDS[kind].join());
  assert.equal(new Set(drawings).size, drawings.length);
  for (const kind of Object.values(FILE_KIND).filter(k => k !== FILE_KIND.other)) {
    assert.ok(ICON_GRIDS[kind].join().includes('m'), `${kind} has a mark`);
  }
});

test('an icon is drawn at its size, on whole pixels, with the kind the CSS colours by', () => {
  const svg = entryIconHtml({ name: 'notes.md', isDirectory: false });
  assert.match(svg, /width="16" height="16" viewBox="0 0 16 16"/);
  assert.match(svg, /data-kind="markdown"/);
  assert.doesNotMatch(svg.replace(/viewBox="[^"]*"/, ''), /\d\.\d/);
  assert.match(entryIconHtml({ name: 'src', isDirectory: true }), /data-kind="folder"/);
  assert.match(entryIconHtml({ name: 'src', isDirectory: true }, true), /data-kind="folderOpen"/);
});

test('a mark that would hardly show on the panel takes the text colour; one that shows keeps its own', () => {
  const ansi = ['#000000', '#ff5555', '#50fa7b', '#f1fa8c', '#22232d', '#ff79c6', '#8be9fd', '#ffffff'];
  const marks = faintFileMarks({ raised: '#21222c', text: '#f8f8f2' }, ansi);
  assert.deepEqual(marks, { '--file-markdown': '#f8f8f2' });
  assert.ok(FILE_MARK_VARIABLES.includes('--file-markdown'));
});
