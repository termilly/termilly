// The terminals, Chat views and panels (File Explorer, To do) scroll without waiting for the page's script: a wheel
// listener that may stop the scroll (passive: false) on the space around them made every scroll under it wait, so they
// lagged while an agent kept the page busy. Text size is Ctrl + and - (js/textsize.js), not Ctrl+wheel.
// Run with: node --test tests/js/wheelscroll.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const main = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/js/main.js', import.meta.url), 'utf8');

test('nothing listens to the wheel on the space around the terminals and panels', () => {
  assert.doesNotMatch(main, /byId\(WORKSPACE_ID\)\.addEventListener\(\s*'wheel'/);
});
