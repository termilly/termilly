// Tests for dropped files in the Chat view's prompt box (js/boxfiles.js): the box shows a file's name, the prompt gets its
// whole path, and a name follows the text as it's typed in. Run with: node --test tests/js/boxfiles.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { BoxFiles } = await import(`${js}/boxfiles.js`);
const { layerHtml } = await import(`${js}/boxfileview.js`);

const APP = 'D:\\repo\\src\\app.js', NOTES = 'D:\\My docs\\My notes.md', DOCS = '/home/me/docs';
/** A box with files dropped after some words. @param {string} before @param {string[]} paths */
function dropped(before, paths) {
  const files = new BoxFiles();
  files.in(before);
  const put = files.named(paths);
  const text = `${before}${put.map(f => f.name).join(' ')} `;
  files.put(text, put, before.length);
  return { files, text, names: files.in(text).map(f => f.name) };
}

test('a dropped file shows by its name and goes out as its whole path, quoted with spaces', () => {
  const { files, text } = dropped('look at ', [APP, NOTES]);
  assert.equal(text, 'look at app.js My notes.md ');
  assert.equal(files.whole(text), `look at ${APP} "${NOTES}" `);
});

test('a name inside a longer one is not taken for it', () => {
  const other = 'D:\\repo\\notes.md';
  const { files, text } = dropped('', [other, NOTES]);
  assert.equal(files.whole(text), `${other} "${NOTES}" `);
});

test('a second file of the same name shows its folder too', () => {
  const { files, text } = dropped('', [APP, 'D:\\repo\\test\\app.js']);
  assert.equal(text, 'app.js test\\app.js ');
  assert.equal(files.whole(text), `${APP} D:\\repo\\test\\app.js `);
});

test('dropped over a like name, or before one, it is still its file', () => {
  for (const [before, after] of [['app.ts', 'app.js '], ['app.txt', 'app.js app.txt']]) {
    const files = new BoxFiles();
    files.in(before);
    files.put(after, files.named([APP]), 0);
    assert.equal(files.whole(after), after.replace('app.js', APP));
  }
});

test('many files at once all keep their paths', () => {
  const paths = Array.from({ length: 120 }, (_, i) => `D:\\pics\\${i}.png`);
  const { files, text } = dropped('', paths);
  assert.equal(files.whole(text), `${paths.join(' ')} `);
});

test('words typed around a file leave it a file; the same word typed by hand is only a word', () => {
  const { files } = dropped('', [DOCS]);
  assert.equal(files.whole('see docs '), `see ${DOCS} `);
  let text = 'see docs, ';
  assert.equal(files.whole(text), `see ${DOCS}, `);
  for (const letter of 'fix docs') files.in(text += letter);
  assert.equal(files.whole(text), `see ${DOCS}, fix docs`);
});

test('a name typed into is text; joined to a word and apart again, it is its file', () => {
  const { files } = dropped('', [APP]);
  assert.equal(files.whole('app.jsx '), 'app.jsx ');
  assert.equal(files.whole('app.js '), `${APP} `);
  assert.equal(files.whole('ap.js '), 'ap.js ');
});

test('cut and pasted elsewhere, or undone, a file comes back', () => {
  const { files } = dropped('', [APP]);
  assert.equal(files.whole('look at '), 'look at ');
  assert.equal(files.whole('look at app.js'), `look at ${APP}`);
});

test('a prompt that could not go is back with its files, before what was typed meanwhile', () => {
  const { files, text } = dropped('look at ', [NOTES, APP]);
  const whole = files.whole(text).trim(), had = files.in(text);
  files.forget();
  const back = files.restored(whole, had, 'and more');
  assert.equal(back, 'look at My notes.md app.js\nand more');
  assert.equal(files.whole(back), `${whole}\nand more`);
});

test('once a prompt went, its files\' names are only words', () => {
  const { files, text } = dropped('', [APP]);
  files.whole(text);
  files.forget();
  assert.equal(files.whole('app.js'), 'app.js');
});

test('each name is drawn as a link that holds its path, the rest escaped', () => {
  const { files, text } = dropped('a<b ', [APP]);
  files.setFolder(APP, true);
  const html = layerHtml(text, files.in(text));
  assert.match(html, /^a&lt;b <span class="cv-link"/);
  assert.ok(html.includes(`data-path="${APP}" data-folder`));
  assert.ok(html.endsWith('>app.js</span> '));
});
