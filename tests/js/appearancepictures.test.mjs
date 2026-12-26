// Tests for Settings › Appearance's choices as pictures (js/settings/appearancepictures.js): every choice of the Layout
// and Text tabs' settings shows a small picture of itself, and each picture is drawn on whole pixels.
// Run with: node --test tests/js/appearancepictures.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const { SETTING_VALUES } = await import(`${root}js/constants.js`);
const { PICTURES, cursorChoice, lineHeightChoice, LINE_HEIGHTS } = await import(`${root}js/settings/appearancepictures.js`);
const { default: LAYOUT } = await import(`${root}js/settings/appearancelayout.js`);

/** The choices a picture choice offers, by its setting: each value, and whether its button holds a picture. */
function offered(html, key) {
  const from = html.indexOf(`data-setting="${key}"`);
  assert.ok(from >= 0, `${key} is offered`);
  const choice = html.slice(html.lastIndexOf('<span', from), html.indexOf('</button></span>', from));
  assert.match(choice, /class="seg pictures"/, `${key} is a picture choice`);
  return [...choice.matchAll(/<button data-value="([^"]+)">(<svg[^>]*>)?/g)].map(m => ({ value: m[1], picture: !!m[2] }));
}

const LAYOUT_SETTINGS = {
  'interface.layout': SETTING_VALUES.layout,
  'interface.minimalButtons': SETTING_VALUES.minimalButtons,
  'interface.toolbarStyle': SETTING_VALUES.toolbarStyle,
  'interface.toolbarForm': SETTING_VALUES.toolbarForm,
  'interface.paneNames': SETTING_VALUES.paneNames,
  'interface.tabMark': SETTING_VALUES.tabMark,
  'interface.sidebarMark': SETTING_VALUES.sidebarMark,
  'interface.workspaceMark': SETTING_VALUES.workspaceMark,
  'interface.fileIcons': SETTING_VALUES.fileIcons,
  'interface.menuPick': SETTING_VALUES.menuPick,
};

test('every Layout choice is a picture, and every value of its setting is offered', () => {
  const html = LAYOUT.html();
  for (const [key, values] of Object.entries(LAYOUT_SETTINGS)) {
    const choices = offered(html, key);
    assert.deepEqual(choices.map(c => c.value).sort(), [...values.all].sort(), key);
    assert.ok(choices.every(c => c.picture), `${key}: each choice has a picture`);
  }
});

test("the Text tab's cursor and line height choices are pictures", () => {
  const cursor = offered(cursorChoice(), 'terminal.cursorStyle');
  assert.deepEqual(cursor.map(c => c.value).sort(), [...SETTING_VALUES.cursorStyle.all].sort());
  assert.ok(cursor.every(c => c.picture));
  const heights = offered(lineHeightChoice(), 'terminal.lineHeight');
  assert.deepEqual(heights.map(c => c.value), LINE_HEIGHTS.map(([value]) => value));
  assert.ok(heights.every(c => c.picture));
});

test('the pictures are drawn on whole pixels: rectangles at whole numbers, lines through pixel middles', () => {
  for (const [key, byValue] of Object.entries(PICTURES)) {
    for (const [value, svg] of Object.entries(byValue)) {
      for (const [, cls, d] of svg.matchAll(/<path(?: class="([^"]+)")? d="([^"]+)"/g)) {
        const numbers = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
        // A 1px outline runs through pixel middles: it starts at a half (x.5 y.5) and moves whole pixels from there.
        // A fill is whole pixels throughout.
        const stroked = /\b(line|ring|softring|tick)\b/.test(cls ?? '');
        numbers.forEach((n, i) => {
          const starts = stroked && i < 2;
          const ok = starts ? Number.isInteger(n - 0.5) : stroked ? Number.isInteger(n * 2) : Number.isInteger(n);
          assert.ok(ok, `${key} ${value}: ${n} in ${d}`);
        });
      }
    }
  }
});
