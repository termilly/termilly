// Tests for badgeicons.js: every badge has a picture, in whole pixels at both sizes (Codex's a vector), sitting in the badge's
// middle, so none is ever blurred by a half pixel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BADGE_PICTURES, BADGE_VECTORS, ROADMAP_ICON } from '../../src/Termilly.Desktop/wwwroot/js/badgeicons.js';
import { PROFILE_ICON } from '../../src/Termilly.Desktop/wwwroot/js/constants.js';

/** The sizes a picture may have: the small badge is 16 inside (14 in a menu), the others 24 and 26. */
const SIZES = { small: [12, 14], large: [16, 18] };

/**
 * The empty rows and columns around a picture's ink: left, right, top, bottom.
 * @param {string[]} rows
 */
function margins(rows) {
  const ink = rows.flatMap((r, y) => [...r].map((c, x) => (c === '.' ? null : [x, y]))).filter(p => p !== null);
  const xs = ink.map(p => p[0]), ys = ink.map(p => p[1]), last = rows.length - 1;
  return [Math.min(...xs), last - Math.max(...xs), Math.min(...ys), last - Math.max(...ys)];
}

test('every badge icon, and the agents on the roadmap, has a picture', () => {
  for (const icon of [...Object.values(PROFILE_ICON), ...Object.values(ROADMAP_ICON)]) {
    assert.ok(BADGE_PICTURES[icon] ?? BADGE_VECTORS[icon], `${icon} has no picture`);
  }
});

test('pictures are square, of whole pixels, and sit exactly in the middle', () => {
  for (const [icon, picture] of Object.entries(BADGE_PICTURES)) {
    for (const [kind, sizes] of Object.entries(SIZES)) {
      const rows = picture[kind], n = rows.length;
      assert.ok(sizes.includes(n), `${icon} ${kind} is ${n} tall`);
      assert.ok(rows.every(r => r.length === n && /^[#+.]+$/.test(r)), `${icon} ${kind} isn't ${n} x ${n} of # + .`);
      const [left, right, top, bottom] = margins(rows);
      assert.equal(left, right, `${icon} ${kind} leans sideways`);
      assert.equal(top, bottom, `${icon} ${kind} leans up or down`);
    }
  }
});

test('Codex is OpenAI\'s mark as a vector: its loops are too fine for a pixel grid at badge size', () => {
  assert.ok(BADGE_VECTORS[PROFILE_ICON.codex]?.path, 'Codex has no vector');
  assert.ok(!Object.hasOwn(BADGE_PICTURES, PROFILE_ICON.codex), 'Codex is still a pixel picture');
});
