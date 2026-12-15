// The Chat view's feed is drawn again by patching (js/patchdom.js), not by replacing all its markup: while an agent
// works it is drawn several times a second, and a whole new feed each time had the page lay out the whole Chat again,
// so scrolling it (and every other list) lagged. Patching keeps the lines that stayed the same.
// Run with: node --test tests/js/chatfeed.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const compact = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/js/compact.js', import.meta.url), 'utf8');

test('the feed is patched, never given all new markup', () => {
  assert.doesNotMatch(compact, /feed\.innerHTML\s*=/);
  assert.match(compact, /drawFeed\(feed, parts, rest\)/);
});
