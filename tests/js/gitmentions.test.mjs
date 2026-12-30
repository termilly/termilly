// @ts-check
// Tests of the branches, pull requests and issues named in a chat (js/gitmentions.js) and how they're drawn.
// Run with: node --test tests/js/gitmentions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { gitMentions, branchPage } = await import(`${js}gitmentions.js`);
const { wordsHtml } = await import(`${js}chatlinktext.js`);
const { ICONS } = await import(`${js}ui.js`);

const WEB = 'https://github.com/a/shop';
const NAMES = { web: WEB, local: ['main', 'release/next', 'feature/here'], pushed: ['main', 'release/next', 'fix/there'] };
/** @param {string} text @param {any} [names] */
const found = (text, names = NAMES) => gitMentions(text, names).map((/** @type {any} */ m) => [text.slice(m.start, m.end), m.text]);
/** @param {string} text @param {any} [names] */
const drawn = (text, names = NAMES) => wordsHtml(text, gitMentions(text, names));
/** @param {string} html */
const words = html => html.replace(/<[^>]*>/g, '');

test('issues and pull requests, with the word before the number', () => {
  assert.deepEqual(found('Fixes #119, PR #12 (issue #7) and #1/#2.'), [['#119', `${WEB}/issues/119`], ['PR #12', `${WEB}/pull/12`],
    ['issue #7', `${WEB}/issues/7`], ['#1', `${WEB}/issues/1`], ['#2', `${WEB}/issues/2`]]);
});

test('other numbers stay text', () => {
  for (const text of ['[Image #1] here', 'see [x](#12)', 'C#7', '&#39;', '#112233', '#12px', '`#333`', '```css\na { color: #333 }\n```', '#0']) assert.deepEqual(found(text), [], text);
  assert.deepEqual(found('#12', { ...NAMES, web: null }), []);
  assert.deepEqual(found('#12 `main`', null), []);
});

test('branches the repository has, as code or with a slash', () => {
  assert.deepEqual(found('Into `main`, release/next. Then origin/fix/there'), [['main', `${WEB}/tree/main`],
    ['release/next', `${WEB}/tree/release/next`], ['origin/fix/there', `${WEB}/tree/fix/there`]]);
  for (const text of ['the main thing', 'and/or', '`feature/none`', 'src/release/next', 'release/next/a.js', 'D:\\release/next', 'https://x.y/release/next']) assert.deepEqual(found(text), [], text);
  assert.deepEqual(found('`release/next`').length, 1);
});

test('a branch leads to its ref in the Git window, one on GitHub with an arrow to its page', () => {
  const html = drawn('Into `main` and origin/fix/there');
  assert.match(html, /data-link="https:\/\/github\.com\/a\/shop\/tree\/main" data-branch="refs\/heads\/main" title="main\nClick to open it in the Git window"/);
  assert.match(html, /data-branch="refs\/remotes\/origin\/fix\/there"/);
  assert.equal(html.split('cv-link-pick').length - 1, 2);
  assert.deepEqual(['refs/heads/main', 'refs/remotes/origin/fix/there', 'refs/heads/feature/here'].map(ref => branchPage(ref, NAMES)), [`${WEB}/tree/main`, `${WEB}/tree/fix/there`, null]);
  assert.equal(words(html), 'Into main and origin/fix/there');
});

test('a branch only here still has GitHub’s mark; in a repository elsewhere it has git’s and no arrow', () => {
  const html = drawn('On `feature/here`.');
  assert.match(html, /data-link="feature\/here" data-branch="refs\/heads\/feature\/here" title="feature\/here\nClick to open it in the Git window"/);
  assert.ok(html.includes(ICONS.github));
  assert.doesNotMatch(html, /<code>|data-web/);
  const elsewhere = drawn('On `main`.', { ...NAMES, web: null });
  assert.ok(elsewhere.includes(ICONS.git) && !elsewhere.includes(ICONS.github) && !elsewhere.includes('cv-link-pick'));
});

test('mentions show GitHub’s mark and the words as written', () => {
  const text = 'PR #12 and #119 on release/next';
  const html = drawn(text);
  assert.equal(words(html), text);
  assert.equal(html.split(ICONS.github).length - 1, 3);
  assert.doesNotMatch(html, /data-written/);
  assert.match(drawn('**Fixes #119**'), /^<b>Fixes <span class="cv-link"/);
});

test('a branch in a command stays as written; a named link keeps its own address', () => {
  assert.match(drawn('`git log release/next`'), /^<code>git log <span [^>]*data-quiet>release\/next<span class="cv-link-pick".*<\/span><\/span><\/code>$/);
  const html = drawn('[#12](https://github.com/b/c/pull/12)');
  assert.equal((html.match(/cv-link"/g) ?? []).length, 1);
  assert.match(html, /data-link="https:\/\/github\.com\/b\/c\/pull\/12"/);
});

test('a longer path is no shorter branch, and a branch may end in a sign', () => {
  const names = { ...NAMES, pushed: ['feature/ab', 'feature/abc', 'feature/abc+'] };
  assert.deepEqual(found('feature/abc/', names).concat(found('feature/abcd', names)), []);
  assert.deepEqual(found('feature/abc+ or feature/abc.', names).map(([name]) => name), ['feature/abc+', 'feature/abc']);
});

test('a number after its word may be long', () => {
  assert.deepEqual(found('PR #123456, issue #1234567').map(([name]) => name), ['PR #123456', 'issue #1234567']);
});

test('a long line of signs takes no time', () => {
  const started = Date.now();
  found(`a/b${'-'.repeat(100_000)}x ${'a/'.repeat(50_000)} ${'#'.repeat(50_000)}`);
  assert.ok(Date.now() - started < 1000);
});
