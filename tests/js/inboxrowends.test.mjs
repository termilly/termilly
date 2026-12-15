// Tests for the end of a notification row that opens (css/inbox.css): its × sits at the far right, over the age, as on
// every other row, and the chevron to the left of both.
// Run with: node --test tests/js/inboxrowends.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/inbox.css', import.meta.url), 'utf8');
/** How far from the row's right edge a rule puts its button, in px. @param {string} selector */
const rightOf = selector => {
  const at = css.indexOf(`\n${selector} {`);
  assert.notEqual(at, -1, `${selector} has a rule`);
  return Number(css.slice(at, css.indexOf('}', at)).match(/right: (\d+)px/)?.[1]);
};

test('the chevron sits left of the ×, and the × keeps the place it has on every row', () => {
  assert.ok(rightOf('.inbox-panel .inbox-expand') > rightOf('.inbox-panel .inbox-clear'));
  assert.doesNotMatch(css, /has-expand > \.inbox-clear/);
});
