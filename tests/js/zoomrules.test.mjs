// Tests for the app's zoom slider (js/zoomrules.js): the window status bar's and the Settings row's are the same one.
// Run with: node --test tests/js/zoomrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { clampZoom, zoomOf, zoomText, zoomAtPointer, pointerAtZoom, grabOffset, zoomSliderHtml, ZOOM_SLIDER_CLASS, ZOOM_VALUE_CLASS } = await import('../../src/Termilly.Desktop/wwwroot/js/zoomrules.js');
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

test('the zoom under the pointer is read off the track as it was when the drag began, in steps', () => {
  // A track from 40% to 60% of the window's width.
  const track = { left: 0.4, width: 0.2 };
  assert.equal(zoomAtPointer(0.4, track), minZoom);
  assert.equal(zoomAtPointer(0.6, track), maxZoom);
  assert.equal(zoomAtPointer(track.left + track.width * ((defaultZoom - minZoom) / (maxZoom - minZoom)), track), defaultZoom);
  assert.equal(zoomAtPointer(0.1, track), minZoom);
  assert.equal(zoomAtPointer(0.9, track), maxZoom);
  assert.equal(zoomAtPointer(0.5 + 0.003, track) % zoomStep, 0);
});

test('taking hold of the knob moves nothing, and a press elsewhere on the track brings the knob there', () => {
  const track = { left: 0.4, width: 0.2 };
  const knob = pointerAtZoom(defaultZoom, track);
  // A little off the knob's middle: the drag keeps that distance.
  const held = knob + 0.004;
  const offset = grabOffset(held, defaultZoom, track);
  assert.equal(zoomAtPointer(held - offset, track), defaultZoom);
  assert.equal(zoomAtPointer(pointerAtZoom(maxZoom, track) + 0.004 - offset, track), maxZoom);
  // The knob at an end, held anywhere on it: no step away from the end.
  assert.equal(zoomAtPointer(0.404 - grabOffset(0.404, minZoom, track), track), minZoom);
  assert.equal(grabOffset(pointerAtZoom(maxZoom, track), defaultZoom, track), 0);
});

test('a drag ends when the pointer is taken away, not only when it is let go', () => {
  const js = read('js/zoomslider.js');
  assert.match(js, /for \(const type of \[\.\.\.DRAG_ENDS, 'pointercancel'\]\) document\.addEventListener\(type, endDrag\);/);
  assert.match(js, /addEventListener\('blur', endDrag\)/);
});

test('a short Settings window scrolls its list, whose rows keep their height', () => {
  const css = read('css/settings.css');
  assert.match(css, /\.set-nav \{[^}]*overflow-y: auto;/);
  assert.match(css, /\.set-nav > \* \{ flex: none; \}/);
});
