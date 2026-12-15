// Tests for :has() in the stylesheets (src/Termilly.Desktop/wwwroot/css). A rule with :has() that ends in any element
// ("> :not(.a)") has the browser style the whole page again each time an element is added anywhere: 30 ms and more with
// a few long Chats open, at every line an agent writes. So such a rule names what it ends in: a class, an id or a tag.
// Run with: node --test tests/js/hascss.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const folder = new URL('../../src/Termilly.Desktop/wwwroot/css/', import.meta.url);

/** A text cut at the characters that aren't inside brackets and match. */
function cut(text, at) {
  const parts = [''];
  let depth = 0;
  for (const c of text) {
    if ('(['.includes(c)) depth++;
    if (')]'.includes(c)) depth--;
    if (!depth && at.test(c)) parts.push('');
    else parts[parts.length - 1] += c;
  }
  return parts.map(part => part.trim()).filter(Boolean);
}

/** What a selector ends in, without what it says that isn't or has. */
const endOf = selector => cut(selector, /[\s>+~]/).at(-1).replace(/:(?:not|has)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, '');
const namesElement = end => /[.#][\w-]|^[a-z]|:(?:is|where)\(/i.test(end);

/** The selectors with :has() in some CSS that end in any element. */
export const broad = css => css.replace(/\/\*[\s\S]*?\*\//g, '').split(/[{}]/).filter(text => text.includes(':has(') && !text.includes(';'))
  .flatMap(text => cut(text, /,/)).filter(selector => selector.includes(':has(') && !namesElement(endOf(selector)));

test('a rule that ends in any element is found, one that names it isn\'t', () => {
  assert.deepEqual(broad('.a:has(.b) > :not(.c) { color: red; }\n.x:has(.y):not(:has(.z)) .w:not(.v) { top: 0; }'), ['.a:has(.b) > :not(.c)']);
});

for (const file of readdirSync(folder).filter(name => name.endsWith('.css'))) {
  test(`${file}: every rule with :has() names the element it's for`, () => {
    assert.deepEqual(broad(readFileSync(new URL(file, folder), 'utf8')), []);
  });
}

test('every part of a terminal\'s title bar that Minimal hides on it is named there', () => {
  const header = readFileSync(new URL('../js/header.js', folder), 'utf8');
  const html = /const HEADER_HTML = `([\s\S]*?)`;/.exec(header)?.[1] ?? '';
  const [bar, actions] = html.split('<span class="pane-actions">');
  const css = readFileSync(new URL('minimal.css', folder), 'utf8').replace(/\r/g, '');
  const named = /> :is\(([^)]*)\),\n.*\.pane-actions > :where\(([^)]*)\):not\(\.agent-stop-btn\) \{ display: none; \}/.exec(css);
  assert.ok(named, 'the rule is there');
  const classes = text => [...text.matchAll(/^ {4,6}<\w+ class="([\w-]+)/gm)].map(m => `.${m[1]}`);
  const missing = (parts, list) => parts.filter(part => !list.split(', ').includes(part));
  assert.deepEqual(missing(classes(bar).filter(part => part !== '.tasks-chip'), named[1]), []);
  assert.deepEqual(missing(classes(actions), named[2]), []);
});
