// Tests for lines at display scales other than 100% (src/Termilly.Desktop/wwwroot/js/hairline.js and the style
// sheets): a line drawn as a box, a gap or a shadow is --hairline wide, a 1px border's width on this display, so at
// 125% or 150% it stays one device pixel, as the borders beside it do, and doesn't come out thick or blurred.
// Run with: node --test tests/js/hairline.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const cssDir = new URL('../../src/Termilly.Desktop/wwwroot/css/', import.meta.url);
const sheets = await Promise.all((await readdir(cssDir)).filter(n => n.endsWith('.css')).map(async name => ({ name, text: await readFile(new URL(name, cssDir), 'utf8') })));
/** Every declaration in the style sheets, as "sheet: property: value". */
const declarations = sheets.flatMap(({ name, text }) => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)].map(m => ({ where: `${name}: ${m[1]}: ${m[2].trim()}`, property: m[1], value: m[2] })));

let changed = () => {};
const doc = /** @type {any} */ (globalThis.document);
doc.head = doc.createElement('head');
/** What was set on the root's own style: the main window's root attributes reach a detached one. */
const onRoot = /** @type {string[]} */ ([]);
doc.documentElement.style = { setProperty: (/** @type {string} */ name) => onRoot.push(name) };
const win = /** @type {any} */ (globalThis.window);
doc.defaultView = win;
win.devicePixelRatio = 1.5;
win.matchMedia = () => ({ matches: true, addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ fn) => { changed = fn; } });
const { hairlineAt, hairlineRule } = await import(`${js}/hairline.js`);
/** The window's own line width rule, as its style sheet has it now. */
const shown = () => doc.head.children.find((/** @type {any} */ c) => c.tag === 'style')?.textContent;

test('a line is one device pixel at every scale, and whole ones from 200%', () => {
  assert.equal(hairlineAt(1), 1);
  assert.equal(hairlineAt(1.25), 0.8);
  assert.equal(hairlineAt(1.5), 2 / 3);
  assert.equal(hairlineAt(1.75), 1 / 1.75);
  assert.equal(hairlineAt(2), 1);
  assert.equal(hairlineAt(2.5), 0.8);
  assert.equal(hairlineAt(0.75), 1 / 0.75, 'under 100% still a whole device pixel');
});

test('the window gets its line width, and a new one when it moves to a screen with another scale', () => {
  assert.equal(shown(), `html:root { --hairline: ${2 / 3}px; }`);
  win.devicePixelRatio = 1.25;
  changed();
  assert.equal(shown(), hairlineRule(1.25));
  assert.equal(hairlineRule(1.25), 'html:root { --hairline: 0.8px; }');
});

test("the width is the window's own, not on its root: a detached window takes the main window's root attributes", () => {
  assert.deepEqual(onRoot, []);
});

test('base.css gives the line width 1px until the page sets it', () => {
  assert.ok(declarations.some(d => d.where === 'base.css: --hairline: 1px'));
});

test('no line is drawn as a 1px box: a separator, a divider, a gap', () => {
  const boxes = declarations.filter(d => /^(width|height|--gap)$/.test(d.property) && /^\s*1px\s*$/.test(d.value));
  assert.deepEqual(boxes.map(d => d.where), []);
});

test('no line is drawn as a 1px shadow: a ring, an inset outline, a one-sided edge', () => {
  const shadows = declarations.filter(d => (d.property === 'box-shadow' || /^--.*(ring|edge)/.test(d.property))
    && d.value.split(/,(?![^(]*\))/).some(part => /^\s*(inset\s+)?(0|-?1px)\s+(0|-?1px)(\s+0)?(\s+1px)?\s/.test(part)
      && /(^|\s)-?1px\s/.test(part) && !/^\s*(inset\s+)?\S+\s+\S+\s+[1-9]/.test(part)));
  assert.deepEqual(shadows.map(d => d.where), []);
});

test("a terminal's frame and in-use edge are a border, which keeps to whole device pixels where a shadow would blur", () => {
  assert.ok(sheets.some(s => s.text.includes('.pane::after { content: ""; position: absolute; inset: 0; z-index: 5; box-sizing: border-box; border: var(--hairline) solid transparent;')));
  assert.ok(sheets.some(s => s.text.includes('.pane[data-activity="needs"]::after { border-color: var(--attention); }')));
  assert.ok(sheets.some(s => s.text.includes('.pane.focused::after { border-left-color: var(--in-use-edge); }')));
});

test("a docked tool's line under the mouse lies on the gap's line, at every scale and on every side", () => {
  assert.ok(sheets.some(s => s.text.includes('.files-grip { --beside: calc(-3px - var(--hairline)); --reach: calc(6px + var(--hairline)); width: var(--reach); }')));
});

test("Soft tabs' ring meets the terminal's at every scale: their clip and the sides' last part are two lines tall", () => {
  const terminals = sheets.find(s => s.name === 'terminals.css')?.text ?? '';
  assert.ok(terminals.includes('clip-path: inset(calc(-1 * var(--hairline)) calc(-1 * var(--hairline)) calc(2 * var(--hairline))); }'));
  assert.ok(terminals.includes('.strip-tab.active::after { height: calc(2 * var(--hairline)); border-color: var(--border-strong); }'));
});
