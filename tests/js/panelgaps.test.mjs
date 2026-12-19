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

test('the terminal in use is marked by the line beside it turning accent, not by a second line next to it', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/minimal.css', import.meta.url), 'utf8');
  // A terminal with a line at its left: right of a divider, or beside the open sidebar in Normal.
  assert.match(css, /\.split\.row > \.divider \+ \.cell \.cell\) > \.pane[^{]*\{ --in-use-edge: transparent; \}/);
  assert.match(css, /::before \{ content: ""; position: absolute; top: 0; bottom: 0; left: calc\(-1 \* var\(--hairline\)\); width: var\(--hairline\);[^}]*background: var\(--accent\)/);
});
