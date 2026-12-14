// Tests for the app's zoom slider (js/zoomrules.js): the window status bar's and the Settings row's are the same one.
// Run with: node --test tests/js/zoomrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { clampZoom, zoomOf, zoomText, zoomSliderHtml, ZOOM_SLIDER_CLASS, ZOOM_VALUE_CLASS } = await import('../../src/Termilly.Desktop/wwwroot/js/zoomrules.js');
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

test('the slider spans the range in steps and says its percentage', () => {
  const html = zoomSliderHtml(120);
  assert.match(html, new RegExp(`class="[^"]*${ZOOM_SLIDER_CLASS}[^"]*" type="range" min="${minZoom}" max="${maxZoom}" step="${zoomStep}" value="120"`));
  assert.match(html, new RegExp(`class="[^"]*${ZOOM_VALUE_CLASS}[^"]*"[^>]*>120%<`));
  assert.equal(zoomText(120), '120%');
});

test('the track is filled up to the value', () => {
  assert.match(zoomSliderHtml(minZoom), /--fill:0%/);
  assert.match(zoomSliderHtml(maxZoom), /--fill:100%/);
});

test('the window status bar and Settings both show the slider', () => {
  assert.match(read('js/windowbar.js'), /zoomSliderHtml\(zoomOf\(state\.settings\)/);
  assert.match(read('js/settings/appearancetext.js'), /zoomSliderHtml\(zoomOf\(state\.settings\)/);
});

test('the zoom is set when the slider is let go, not while it moves (the page would move under the pointer)', () => {
  const js = read('js/zoomslider.js');
  assert.match(js, /addEventListener\('change'/);
  assert.doesNotMatch(js, /addEventListener\('input',[^\n]*setZoom/);
});
