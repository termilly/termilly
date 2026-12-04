// Tests for how the Settings page is laid out (js/settings/*.js, with the SSH and Serial sections' ssh.js and
// serial.js): Terminal comes before Teams in the nav, the Terminal page's rows sit under named groups, and every
// description the page writes (a row's, or a set-desc paragraph's) is short enough to read at a glance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const jsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/Termilly.Desktop/wwwroot/js');
const settingsDir = path.join(jsDir, 'settings');
/** Every file that writes a Settings section: [name shown in failures, path]. */
const SECTION_FILES = [
  ...fs.readdirSync(settingsDir).filter(f => f.endsWith('.js')).map(f => [f, path.join(settingsDir, f)]),
  ['ssh.js', path.join(jsDir, 'ssh.js')],
  ['serial.js', path.join(jsDir, 'serial.js')],
];
const source = (/** @type {string} */ file) => fs.readFileSync(path.join(settingsDir, file), 'utf8');

/** The longest a description may be, in characters, as it reads on the page. */
const MAX_DESCRIPTION = 90;
const QUOTES = '\'"`';
const OPEN = '([{';
const CLOSE = ')]}';

/**
 * Where a string literal that starts at `start` ends (just past its closing quote); a template's ${...} may hold
 * anything, strings too.
 * @param {string} src
 * @param {number} start
 */
function stringEnd(src, start) {
  const quote = src[start];
  let i = start + 1;
  while (i < src.length && src[i] !== quote) {
    if (src[i] === '\\') i += 2;
    else if (quote === '`' && src.startsWith('${', i)) i = groupEnd(src, i + 1);
    else i++;
  }
  return i + 1;
}

/**
 * Where a bracketed group that opens at `start` ends (just past its closing bracket).
 * @param {string} src
 * @param {number} start
 */
function groupEnd(src, start) {
  let depth = 0;
  for (let i = start; i < src.length;) {
    if (QUOTES.includes(src[i])) { i = stringEnd(src, i); continue; }
    if (OPEN.includes(src[i])) depth++;
    else if (CLOSE.includes(src[i]) && --depth === 0) return i + 1;
    i++;
  }
  return src.length;
}

/**
 * Where an argument that starts at `start` ends: at the comma or closing bracket that ends it.
 * @param {string} src
 * @param {number} start
 */
function argumentEnd(src, start) {
  let i = start;
  while (i < src.length && !',)]}'.includes(src[i])) {
    if (QUOTES.includes(src[i])) i = stringEnd(src, i);
    else if (OPEN.includes(src[i])) i = groupEnd(src, i);
    else i++;
  }
  return i;
}

/**
 * The texts an expression can show, each as it reads: every string literal at its top level (each branch of a
 * ternary, say), with a template's ${...} filled by the longest text the expression in it can show. Tags don't count.
 * An expression without a literal of its own shows the file's string constants it names.
 * @param {string} expr
 * @param {Map<string, string>} constants the file's string constants, by name
 * @returns {string[]}
 */
function texts(expr, constants) {
  const found = [];
  for (let i = 0; i < expr.length;) {
    if (!QUOTES.includes(expr[i])) { i++; continue; }
    const end = stringEnd(expr, i);
    found.push(templateText(expr.slice(i + 1, end - 1), expr[i] === '`', constants));
    i = end;
  }
  return found.length ? found : (expr.match(/\b[A-Z][A-Z0-9_]*\b/g) ?? []).flatMap(name => constants.get(name) ?? []);
}

/**
 * A literal's text as it reads, its ${...} (in a template) filled by the longest text each can show.
 * @param {string} body
 * @param {boolean} template
 * @param {Map<string, string>} constants the file's string constants, by name
 */
function templateText(body, template, constants) {
  let text = '';
  for (let i = 0; i < body.length;) {
    if (template && body.startsWith('${', i)) {
      const end = groupEnd(body, i + 1);
      text += texts(body.slice(i + 2, end - 1), constants).reduce((a, b) => (b.length > a.length ? b : a), '');
      i = end;
    } else text += body[i++];
  }
  return text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

/** Every description in the Settings sections: row()'s second argument and set-desc paragraphs, with file and text. */
function descriptions() {
  return SECTION_FILES.flatMap(([file, full]) => {
    const src = fs.readFileSync(full, 'utf8');
    const constants = new Map([...src.matchAll(/^const ([A-Z][A-Z0-9_]*) = '([^'\n]*)';/gm)].map(m => [m[1], m[2]]));
    const rows = [...src.matchAll(/\brow\(/g)].flatMap(m => {
      const first = argumentEnd(src, m.index + m[0].length);
      if (src[first] !== ',') return [];
      return texts(src.slice(first + 1, argumentEnd(src, first + 1)), constants);
    });
    const paragraphs = [...src.matchAll(/<(\w+) class="set-desc[^"]*">/g)].map(m => {
      const start = m.index + m[0].length;
      return templateText(src.slice(start, src.indexOf(`</${m[1]}>`, start)), true, constants);
    });
    return [...rows, ...paragraphs].map(text => ({ file, text }));
  });
}

/** The sections' names in the nav's order, as sections.js lists them. */
function navOrder() {
  const list = /\[(appearance,[^\]]+)\]\.map/.exec(source('sections.js'));
  assert.ok(list, 'the nav list in sections.js');
  return list[1].split(',').map(name => name.trim());
}

test('Terminal comes before Teams in the nav', () => {
  const order = navOrder();
  assert.ok(order.indexOf('terminal') >= 0 && order.indexOf('teams') >= 0);
  assert.ok(order.indexOf('terminal') < order.indexOf('teams'), order.join(', '));
});

test('every Terminal row is under a named group', () => {
  assert.doesNotMatch(source('terminal.js'), /group\(''/);
  for (const heading of ['Shell', 'Output', 'Mouse and clipboard', 'Clipboard history', 'Agents', 'Status bar']) {
    assert.match(source('terminal.js'), new RegExp(`group\\('${heading}'`), heading);
  }
});

test('descriptions are found, written out and filled in', () => {
  const all = descriptions().map(d => d.text);
  assert.ok(all.includes('For new terminals and Ctrl+Shift+T.'), 'a plain row description');
  assert.ok(all.some(t => t.startsWith('Opens your history if your Windows password is reset')), 'a template, filled in');
  assert.ok(all.some(t => t.startsWith('With {url}, an action shows only on links')), 'a set-desc paragraph');
  assert.ok(all.includes('{selection} {url} {image} {file} {line} {folder} {repo} {branch} {port}'), 'a constant, filled in');
});

test(`no description is longer than ${MAX_DESCRIPTION} characters`, () => {
  const long = descriptions().filter(d => d.text.length > MAX_DESCRIPTION).map(d => `${d.file}: ${d.text}`);
  assert.deepEqual(long, []);
});
