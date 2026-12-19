// Tests that a menu opened from Settings shows over it (css/menus.css): the window is above ordinary popovers.
// Run with: node --test tests/js/settingsmenus.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/menus.css', import.meta.url), 'utf8');
/** The z-index a selector's rule sets. @param {string} selector */
const layerOf = selector => {
  const at = css.indexOf(`\n${selector} {`);
  return at < 0 ? 0 : Number(/z-index: ([0-9]+)/.exec(css.slice(at, css.indexOf('}', at)))?.[1]);
};

test('any popover opened while Settings shows is above it', () => {
  assert.ok(layerOf('#settings-layer:not([hidden]) ~ .popover') > layerOf('.modal-layer'));
});
