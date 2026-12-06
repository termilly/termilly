// Tests for the permission dialog's layout (src/Termilly.Desktop/wwwroot/css/askdialog.css): its choices are always
// drawn whole; in a short window the command or steps above them give way and scroll.
// Run with: node --test tests/js/askdialogcss.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/askdialog.css', import.meta.url), 'utf8');
/** @param {string} selector */
const rule = selector => {
  const at = css.indexOf(`\n${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

test('the choices never shrink or scroll: every one is drawn whole', () => {
  const choices = rule('.ask-choices');
  assert.match(choices, /flex: none/);
  assert.doesNotMatch(choices, /overflow-y: auto|max-height/);
});

test('the command or steps take what room is left, and scroll', () => {
  const body = rule('.ask-body');
  assert.match(body, /flex: 1 1 auto/);
  assert.match(body, /min-height: 0/);
  assert.match(body, /overflow: auto/);
});
