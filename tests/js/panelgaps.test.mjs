// Settings › Appearance › Layout › Gaps between panels (js/panelgaps.js): off, the page's body says the panels are
// joined, which the stylesheets read; on (as it starts), it says nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { panelsOf, PANELS_JOINED } from '../../src/Termilly.Desktop/wwwroot/js/panelrules.js';

test('gaps stay until the setting takes them away', () => {
  assert.equal(panelsOf({}), undefined);
  assert.equal(panelsOf({ panelGaps: true }), undefined);
  assert.equal(panelsOf({ panelGaps: false }), PANELS_JOINED);
});
