// @ts-check
// GitHub's addresses by what they lead to, and GitHub's one mark on every link there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { gitHubName, isGitHub } = await import('../../src/Termilly.Desktop/wwwroot/js/githubaddress.js');
const { webIcon } = await import('../../src/Termilly.Desktop/wwwroot/js/webicon.js');
const { ICONS } = await import('../../src/Termilly.Desktop/wwwroot/js/ui.js');
const { BADGE_VECTORS } = await import('../../src/Termilly.Desktop/wwwroot/js/badgeicons.js');
const { PROFILE_ICON } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { wordsHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/chatlinktext.js');
const { shortLink, LINK } = await import('../../src/Termilly.Desktop/wwwroot/js/owngrouprules.js');

const REPO = 'https://github.com/acme/shop';
const SHA = '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d';

test('a commit, branch, pull request and issue have short names', () => {
  for (const [path, name] of [
    [`commit/${SHA}`, '1a2b3c4'], [`commit/${SHA}#diff-0`, '1a2b3c4'], [`pull/12/commits/${SHA}`, '1a2b3c4'],
    ['pull/12', 'PR #12'], ['pull/12/files', 'PR #12'], ['pull/12#issuecomment-5', 'PR #12'], ['issues/7', 'Issue #7'], ['issues/7/', 'Issue #7'],
    ['tree/main', 'main'], ['tree/feature/new-cart', 'feature/new-cart'], ['commits/feature/x', 'feature/x'],
    ['pull/new/feature/x', 'feature/x'], ['tree/fix%23a', 'fix#a'], ['tree/100%', '100%'],
  ]) assert.equal(gitHubName(`${REPO}/${path}`), name, path);
});

test('GitHub’s other pages and other sites have none', () => {
  for (const address of [REPO, `${REPO}/issues`, `${REPO}/issues/new`, `${REPO}/pulls`, `${REPO}/tree`, `${REPO}/blob/main/a.js`, 'https://github.com/',
    'https://gitlab.com/acme/shop/issues/7', 'https://github.com.evil.example/acme/shop/pull/12', 'https://evil.example/github.com/acme/shop/pull/12', 'not an address']) {
    assert.equal(gitHubName(address), null, address);
  }
});

test('GitHub’s mark is the Copilot terminal’s, on GitHub’s links alone', () => {
  assert.ok(ICONS.github.includes(BADGE_VECTORS[PROFILE_ICON.copilot].path));
  assert.equal(webIcon(REPO, ICONS.web), ICONS.github);
  assert.equal(webIcon('https://a.b/github.com', ICONS.web), ICONS.web);
  assert.ok(isGitHub('https://www.github.com/acme') && !isGitHub('https://notgithub.com/acme'));
});

test('the Chat draws them with the mark and the name; a link’s own name stays', () => {
  const html = wordsHtml(`Opened ${REPO}/pull/12.`);
  assert.equal(html.replace(/<[^>]*>/g, ''), 'Opened PR #12.');
  assert.ok(html.includes(ICONS.github) && html.includes(`data-link="${REPO}/pull/12"`));
  assert.equal(wordsHtml(`[the fix](${REPO}/pull/12)`).replace(/<[^>]*>/g, ''), 'the fix');
  assert.ok(wordsHtml('https://a.b/c').includes(ICONS.web));
});

test('a sidebar group’s link has the same name', () => {
  assert.equal(shortLink({ kind: LINK.web, to: `${REPO}/issues/7` }), 'Issue #7');
});
