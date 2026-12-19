// Tests for the app's zoom buttons (js/zoomrules.js): the window status bar's and the Settings row's are the same ones.
// Run with: node --test tests/js/zoomrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { clampZoom, zoomOf, zoomStepped, zoomText, zoomStepsHtml, ZOOM_OUT_CLASS, ZOOM_IN_CLASS, ZOOM_VALUE_CLASS } = await import('../../src/Termilly.Desktop/wwwroot/js/zoomrules.js');
const { INTERFACE_SETTINGS } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { minZoom, maxZoom, defaultZoom, zoomStep } = INTERFACE_SETTINGS;

const read = path => fs.readFileSync(new URL(`../../src/Termilly.Desktop/wwwroot/${path}`, import.meta.url), 'utf8');

test('a zoom stays inside the range the host accepts', () => {
  assert.equal(clampZoom(minZoom - zoomStep), minZoom);
  assert.equal(clampZoom(maxZoom + zoomStep), maxZoom);
  assert.equal(clampZoom(defaultZoom + zoomStep), defaultZoom + zoomStep);
});

test('settings without a zoom are at the designed size', () => {
  assert.equal(zoomOf({ interface: {} }), defaultZoom);
  assert.equal(zoomOf({}), defaultZoom);
  assert.equal(zoomOf({ interface: { zoom: 150 } }), 150);
});

test('- and + go one step, and stop at the ends', () => {
  assert.equal(zoomStepped(defaultZoom, 1), defaultZoom + zoomStep);
  assert.equal(zoomStepped(defaultZoom, -1), defaultZoom - zoomStep);
  assert.equal(zoomStepped(maxZoom, 1), maxZoom);
  assert.equal(zoomStepped(minZoom, -1), minZoom);
});

test('the control is -, the percentage, +, in that order, and no slider', () => {
  const html = zoomStepsHtml(120);
  const order = [ZOOM_OUT_CLASS, ZOOM_VALUE_CLASS, ZOOM_IN_CLASS].map(c => html.indexOf(`class="${c}"`));
  assert.ok(order[0] >= 0 && order[0] < order[1] && order[1] < order[2], html);
  assert.match(html, new RegExp(`class="${ZOOM_VALUE_CLASS}"[^>]*>120%<`));
  assert.equal(zoomText(120), '120%');
  assert.doesNotMatch(html, /type="range"/);
});

test('the window status bar and Settings both show it, and neither a slider', () => {
  for (const file of ['js/windowbar.js', 'js/settings/appearancetext.js']) {
    assert.match(read(file), /zoomStepsHtml\(zoomOf\(state\.settings\)/);
    assert.doesNotMatch(read(file), /zoom-slider|zoomSlider/);
  }
});

test('a short Settings window scrolls its list, whose rows keep their height', () => {
  const css = read('css/settings.css');
  assert.match(css, /\.set-nav \{[^}]*overflow-y: auto;/);
  assert.match(css, /\.set-nav > \* \{ flex: none; \}/);
});
