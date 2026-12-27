// Tests for badgeicons.js: every badge has a picture, in whole pixels at both sizes (some are vectors), sitting in the badge's
// middle, so none is ever blurred by a half pixel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';
import { BADGE_PICTURES, BADGE_VECTORS, ROADMAP_ICON } from '../../src/Termilly.Desktop/wwwroot/js/badgeicons.js';
import { PROFILE_ICON } from '../../src/Termilly.Desktop/wwwroot/js/constants.js';

const { badgeMarkHtml, BADGE_SIZE } = await import('../../src/Termilly.Desktop/wwwroot/js/ui.js');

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

test('under the terminal that started it, every icon is 12 pixels, drawn for that size and in the middle', () => {
  const TINY_PX = 12;
  for (const [icon, { tiny, small }] of Object.entries(BADGE_PICTURES)) {
    const rows = tiny ?? small;
    assert.ok(rows.length === TINY_PX && rows.every(r => r.length === TINY_PX && /^[#+.]+$/.test(r)), `${icon} isn't ${TINY_PX} x ${TINY_PX} of # + .`);
    const [left, right, top, bottom] = margins(rows);
    assert.deepEqual([left, top], [right, bottom], `${icon} isn't in the middle`);
  }
  for (const icon of [...Object.keys(BADGE_PICTURES), ...Object.keys(BADGE_VECTORS)]) {
    assert.match(badgeMarkHtml(icon, BADGE_SIZE.tiny), /width="12" height="12"/, icon);
  }
});

test('PowerShell 7 is its logo as a vector drawn for each size, its edges on whole pixels', () => {
  const pwsh = BADGE_VECTORS[PROFILE_ICON.pwsh];
  assert.ok(pwsh, 'PowerShell 7 has no vector');
  for (const [kind, px] of [['tiny', 12], ['small', 14], ['large', 18]]) {
    assert.equal(pwsh[kind]?.viewBox, `0 0 ${px} ${px}`, `${kind} isn't drawn at ${px} pixels`);
    // The panel's top and bottom edges and the underscore lie on whole pixels: no blurred half rows.
    const [top, bottom] = [...pwsh[kind].path.matchAll(/L?[\d.]+ ([\d.]+)/g)].slice(0, 3).map(m => Number(m[1])).filter((y, i) => i !== 1);
    assert.ok(Number.isInteger(top) && Number.isInteger(bottom), `${kind}'s panel edges are between pixels`);
    assert.match(pwsh[kind].path, /M\d+ \d+H\d+V\d+H\d+Z$/, `${kind}'s underscore isn't on whole pixels`);
  }
});

test('Codex is OpenAI\'s mark as a vector: its loops are too fine for a pixel grid at badge size', () => {
  assert.ok(BADGE_VECTORS[PROFILE_ICON.codex]?.small.path, 'Codex has no vector');
  assert.ok(!Object.hasOwn(BADGE_PICTURES, PROFILE_ICON.codex), 'Codex is still a pixel picture');
});

test('GitHub Copilot is the GitHub mark as a vector, at the usual size of vectors', () => {
  assert.ok(BADGE_VECTORS[PROFILE_ICON.copilot]?.path, 'Copilot has no vector');
  assert.ok(!Object.hasOwn(BADGE_PICTURES, PROFILE_ICON.copilot), 'Copilot is still a pixel picture');
  assert.match(badgeMarkHtml(PROFILE_ICON.copilot, BADGE_SIZE.small), /width="14" height="14"/);
  assert.match(badgeMarkHtml(PROFILE_ICON.copilot, BADGE_SIZE.large), /width="18" height="18"/);
});

test('Codex is as big as the other vectors on a small badge, a pixel smaller each way on a large one', () => {
  const sizeOf = (/** @type {string} */ icon, /** @type {string} */ size) => /width="([0-9]+)" height="([0-9]+)"/.exec(badgeMarkHtml(icon, size))?.slice(1).map(Number);
  assert.deepEqual([BADGE_SIZE.small, BADGE_SIZE.large].map(size => sizeOf(PROFILE_ICON.codex, size)), [[14, 14], [17, 17]]);
  assert.deepEqual([BADGE_SIZE.small, BADGE_SIZE.large].map(size => sizeOf(PROFILE_ICON.pwsh, size)), [[14, 14], [18, 18]]);
});

test('Claude is its logo as a vector, 16 pixels on small and large badges: as wide on a terminal as on a team member', () => {
  assert.ok(BADGE_VECTORS[PROFILE_ICON.claude]?.path, 'Claude has no vector');
  assert.ok(!Object.hasOwn(BADGE_PICTURES, PROFILE_ICON.claude), 'Claude is still a pixel picture');
  for (const size of [BADGE_SIZE.small, BADGE_SIZE.large]) assert.match(badgeMarkHtml(PROFILE_ICON.claude, size), /width="16" height="16"/);
});

test('the agents and shells of the + menu, but Claude, are all 14 pixels on their longest side', () => {
  const { openCode, powerShell, cmd, bash, codex, copilot, pwsh } = PROFILE_ICON;
  for (const icon of [openCode, powerShell, cmd, bash]) {
    const rows = BADGE_PICTURES[icon].small;
    const [left, , top] = margins(rows);
    assert.equal(rows.length - 2 * Math.min(left, top), 14, icon);
  }
  for (const icon of [codex, copilot, pwsh]) assert.match(badgeMarkHtml(icon, BADGE_SIZE.small), /width="14" height="14"/, icon);
});

test('OpenCode is its logo: a frame a quarter of its width thick, its opening filled from the bottom by the half-strength block, wall to wall', () => {
  for (const [size, rows] of Object.entries(BADGE_PICTURES[PROFILE_ICON.openCode])) {
    const top = rows.findIndex(row => /[#+]/.test(row));
    const ink = rows.slice(top, rows.length - top);
    const left = ink[0].indexOf('#');
    const width = ink[0].lastIndexOf('#') - left + 1;
    const wall = width / 4;
    const frame = '#'.repeat(width);
    const open = (/** @type {string} */ inside) => `${'#'.repeat(wall)}${inside.repeat(width - 2 * wall)}${'#'.repeat(wall)}`;
    const body = ink.map(row => row.slice(left, left + width));
    assert.ok(ink.every(row => !/[#+]/.test(row.slice(0, left) + row.slice(left + width))), size);
    const middle = body.slice(wall, -wall);
    const block = middle.filter(row => row === open('+')).length;
    assert.deepEqual([...body.slice(0, wall), ...body.slice(-wall)], Array(2 * wall).fill(frame), size);
    assert.deepEqual(middle, [...Array(middle.length - block).fill(open('.')), ...Array(block).fill(open('+'))], size);
    assert.equal(block, Math.round(middle.length * 2 / 3), size); // the logo's block fills two thirds of the opening
  }
});
