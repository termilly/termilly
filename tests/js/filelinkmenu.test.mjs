// Tests for a file's part of the right-click menu (js/filelinkmenu.js), and that a link in the chat says which file it is
// (js/compactlinks.js). Run with: node --test tests/js/filelinkmenu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { fileLinkItems } = await import(`${js}/filelinkmenu.js`);
const { linkedHtml } = await import(`${js}/chatlinktext.js`);
const { PAGE } = await import(`${js}/protocol.js`);

const path = 'D:\\repo\\src\\app.js';
/** The menu of a file, what it copied and how often it opened it. @param {object} [more] */
function menu(more) {
  /** @type {string[]} */ const copied = [];
  let opened = 0;
  const items = fileLinkItems({ path, folder: false, elsewhere: false, open: () => { opened++; }, ...more }, text => copied.push(text));
  return { labels: items.map(i => i.label), pick: (/** @type {string} */ label) => items.find(i => i.label === label)?.action?.(), copied, opened: () => opened };
}

test('a file: open it, open its directory, copy its name or its whole path', () => {
  const m = menu();
  assert.deepEqual(m.labels, ['Open file', 'Open directory', 'Copy filename', 'Copy full path']);
  m.labels.forEach(m.pick);
  assert.equal(m.opened(), 1);
  assert.deepEqual(m.copied, ['app.js', path]);
  assert.equal(sentToHost.filter(s => s.type === PAGE.openPath).at(-1).path, path);
});

test('a folder has no file to open; one on another machine no directory here', () => {
  assert.deepEqual(menu({ folder: true }).labels, ['Open directory', 'Copy folder name', 'Copy full path']);
  assert.deepEqual(menu({ elsewhere: true }).labels, ['Open file', 'Copy filename', 'Copy full path']);
});

test('a path in the chat holds the whole path it leads to, a web address none', () => {
  const text = 'src/app.js https://a.b/c';
  const html = linkedHtml(text, [{ start: 0, end: 10, text: 'src/app.js', path }]);
  assert.ok(html.includes(`data-link="src/app.js" data-path="${path}"`));
  assert.equal(html.split('data-path').length, 2);
});
