// Tests for the app's corner radius (Settings › Appearance › Layout, js/corners.js): every corner the stylesheets give
// a size is drawn times --corners, so the setting reaches all of them, new ones too. Circles (50%) and pill shapes
// (999px) keep their shape, and 0 stays square.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const wwwroot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/Termilly.Desktop/wwwroot');
/** The app's stylesheets (the phone's have no such setting). */
const sheets = [path.join(wwwroot, 'app.css'), ...fs.readdirSync(path.join(wwwroot, 'css')).map(f => path.join(wwwroot, 'css', f))];
const PILL = 999;

/** Every corner size in a stylesheet: [file, property and value] for each border radius declaration. */
const radii = () => sheets.flatMap(file => [...fs.readFileSync(file, 'utf8')
  .matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*[^;}]+/g)].map(([found]) => [path.basename(file), found]));

/**
 * The sizes in pixels in a declaration that aren't drawn times --corners: not 0, not a pill, not in
 * calc(… * var(--corners)). One built on the shared --radius follows it (base.css).
 * @param {string} declaration
 */
function unscaled(declaration) {
  if (declaration.includes('var(--radius)')) return [];
  const rest = declaration.replace(/calc\(\d*\.?\d+px \* var\(--corners\)\)/g, '');
  return [...rest.matchAll(/(\d*\.?\d+)px\b/g)].map(([, n]) => Number(n)).filter(n => n !== 0 && n < PILL);
}

test('every corner with a size in pixels is drawn times --corners', () => {
  const missed = radii().filter(([, found]) => unscaled(found).length);
  assert.deepEqual(missed, []);
});

test('the shared radius is drawn times --corners, and --corners starts as drawn', () => {
  const base = fs.readFileSync(path.join(wwwroot, 'css/base.css'), 'utf8');
  assert.match(base, /--corners: 1;/);
  assert.match(base, /--radius: calc\(10px \* var\(--corners\)\);/);
});

test('circles and pills keep their shape', () => {
  const kept = radii().map(([, found]) => found).filter(found => /50%|999px/.test(found));
  assert.ok(kept.length > 0);
  assert.ok(kept.every(found => !found.includes('--corners')));
});
