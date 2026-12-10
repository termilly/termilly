// Tests for what shows beside "is working" in the Termilly view (js/agentworking.js) and its choice in Settings
// (js/settings/agentworkingpick.js).
// Run with: node --test tests/js/agentworking.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { workingGlyphHtml, workingMarkAt } = await import(`${js}/agentworking.js`);
const { workingChoice } = await import(`${js}/settings/agentworkingpick.js`);
const { SETTING_VALUES } = await import(`${js}/constants.js`);
const { agentWorking } = SETTING_VALUES;

/** The frames of a mark, each as the set of cells it fills. @param {string} html */
const framesOf = html => [...html.matchAll(/<g [^>]*>(.*?)<\/g>/g)].map(m => new Set([...m[1].matchAll(/x="(\d+)" y="(\d+)"/g)].map(c => `${c[1]},${c[2]}`)));

test('the dot stays the pulsing dot it was, in the same box as the marks, so the words after start at the same place', () => {
  const DOT = '<span class="cv-glyph" data-glyph="dot"><i></i></span>';
  assert.equal(workingGlyphHtml(agentWorking.dot), DOT);
  assert.equal(workingGlyphHtml('anything else'), DOT);
  const css = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/agentworking.css', import.meta.url), 'utf8');
  assert.match(css, /\.cv-glyph \{ display: inline-grid; flex: none; place-items: center; width: 16px; height: 16px;/);
});

test('the blinking colon: four frames on the 16px grid, the T in each, the colon whole, bottom, whole, top', () => {
  const html = workingGlyphHtml(agentWorking.blink);
  assert.match(html, /viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges"/);
  const frames = framesOf(html);
  assert.equal(frames.length, 4);
  for (const f of frames) for (const cell of ['3,4', '8,5', '5,11', '6,11']) assert.ok(f.has(cell), `T's ${cell}`);
  const top = '10,6', low = '10,10';
  assert.deepEqual(frames.map(f => [f.has(top), f.has(low)]), [[true, true], [false, true], [true, true], [true, false]]);
});

test('the orbiting dot: twelve frames, the top dot stays, every cell whole pixels inside the grid', () => {
  const frames = framesOf(workingGlyphHtml(agentWorking.orbit));
  assert.equal(frames.length, 12);
  for (const f of frames) {
    assert.ok(f.has('10,6') && f.has('11,7'), 'the top dot');
    for (const cell of f) for (const n of cell.split(',').map(Number)) assert.ok(n >= 0 && n < 16, cell);
  }
});

/** @param {string} html */
const delaysOf = html => [...html.matchAll(/animation-delay:(-?[\d.]+)s/g)].map(m => Math.abs(Number(m[1])));

test('each frame starts its share of the round back, so frame k shows k/n of the way round', () => {
  assert.deepEqual(delaysOf(workingGlyphHtml(agentWorking.blink, 0)), [0, 1.05, 0.7, 0.35]);
});

test('drawn again later, the mark goes on from where the clock is in its round instead of starting over', () => {
  assert.deepEqual(delaysOf(workingGlyphHtml(agentWorking.blink, 0.5)), [0.5, 1.55, 1.2, 0.85]);
  assert.deepEqual(delaysOf(workingGlyphHtml(agentWorking.blink, 1.9)), [0.5, 1.55, 1.2, 0.85]);
});

test('Settings offers the dot, the blinking colon and the orbiting dot, each with its picture', () => {
  const html = workingChoice();
  assert.match(html, /data-setting="agents.working"/);
  assert.deepEqual([...html.matchAll(/data-value="(\w+)"/g)].map(m => m[1]), ['dot', 'blink', 'orbit']);
  assert.deepEqual([...html.matchAll(/<span>([^<]+)<\/span><\/button>/g)].map(m => m[1]), ['Dot', 'Blinking colon', 'Orbiting dot']);
  assert.match(workingMarkAt(agentWorking.orbit, 14, 16), /^<svg x="14" y="16" class="cv-mark-frames"/);
  assert.equal(workingMarkAt(agentWorking.dot, 14, 16), '');
});

test('the dot goes round clockwise: left along the bottom first, right along the top later', () => {
  const frames = framesOf(workingGlyphHtml(agentWorking.orbit, 0));
  const still = new Set([...frames[0]].filter(c => frames.every(f => f.has(c))));
  const at = k => [...frames[k]].filter(c => !still.has(c)).map(c => c.split(',').map(Number))
    .reduce(([x, y], [a, b]) => [Math.min(x, a), Math.min(y, b)], [99, 99]);
  assert.ok(at(2)[0] < at(1)[0] && at(1)[1] >= 12, 'leftwards along the bottom');
  assert.ok(at(8)[0] > at(7)[0] && at(7)[1] <= 1, 'rightwards along the top');
});
