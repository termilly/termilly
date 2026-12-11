// The corners' shape (Settings › Appearance › Layout, a trial; css/corners.css): every corner the app rounds says in
// its own rule whether it stays round (a circle, a pill) or is a surface's, so the setting can cut or square the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CSS_FOLDER = fileURLToPath(new URL('../../src/Termilly.Desktop/wwwroot/css/', import.meta.url));
/** A rounding of one size, and what follows it up to the rule's end. */
const ROUNDING = /border-radius:\s*([^;{}]+?)\s*(?:;|(?=\}))([^{}]*)/g;
/** A circle's or a pill's rounding. */
const ALWAYS_ROUND = /^(50%|999px)$/;
/** A surface's rounding: the panels' own, or 8px and up. */
const SURFACE_FROM_PX = 8;
const isSurface = (/** @type {string} */ size) => size === 'var(--radius)' || (/^\d+px$/.test(size) && parseInt(size, 10) >= SURFACE_FROM_PX);

/** @returns {{ file: string, size: string, rest: string }[]} every rounding in the app's stylesheets */
function roundings() {
  return fs.readdirSync(CSS_FOLDER).filter(name => name.endsWith('.css')).flatMap(file =>
    [...fs.readFileSync(path.join(CSS_FOLDER, file), 'utf8').matchAll(ROUNDING)].map(m => ({ file, size: m[1], rest: m[2] })));
}

test('a circle or a pill keeps its shape whatever the corners setting', () => {
  const unsaid = roundings().filter(r => ALWAYS_ROUND.test(r.size) && !/corner-shape:\s*round/.test(r.rest));
  assert.deepEqual(unsaid.map(r => `${r.file}: ${r.size}`), []);
});

test('a rounding of a surface\'s size says whose it is: a surface\'s, a control\'s, or one that stays round', () => {
  const unsaid = roundings().filter(r => isSurface(r.size) && !/corner-shape:\s*(round|var\(--corner-(surface|control)\))/.test(r.rest));
  assert.deepEqual(unsaid.map(r => `${r.file}: ${r.size}`), []);
});
