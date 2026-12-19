// Tests for scrollbarVars (src/Termilly.Desktop/wwwroot/js/scrollvars.js): the compact view's scrollbar takes the
// terminal's slider colours and width, so it looks like the Full view's. Run with: node --test tests/js/scrollvars.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrollbarVars, SCROLL_VAR } from '../../src/Termilly.Desktop/wwwroot/js/scrollvars.js';

test('the slider colours become the scrollbar variables', () => {
  assert.deepEqual(scrollbarVars({
    scrollbarSliderBackground: 'rgba(1, 1, 1, 0.1)',
    scrollbarSliderHoverBackground: 'rgba(2, 2, 2, 0.2)',
    scrollbarSliderActiveBackground: 'rgba(3, 3, 3, 0.3)',
  }, 8), {
    [SCROLL_VAR.thumb]: 'rgba(1, 1, 1, 0.1)',
    [SCROLL_VAR.hover]: 'rgba(2, 2, 2, 0.2)',
    [SCROLL_VAR.active]: 'rgba(3, 3, 3, 0.3)',
    [SCROLL_VAR.width]: '8px',
  });
});

test('a theme without slider colours clears them, so the stylesheet fallback shows', () => {
  assert.deepEqual(scrollbarVars({}, 8), { [SCROLL_VAR.thumb]: '', [SCROLL_VAR.hover]: '', [SCROLL_VAR.active]: '', [SCROLL_VAR.width]: '8px' });
});
