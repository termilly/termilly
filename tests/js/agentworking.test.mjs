// Tests for what shows beside "is working" in the Chat view (js/agentworking.js): always the pulsing dot, with no
// choice in Settings; and the title bar logo, always as drawn.
// Run with: node --test tests/js/agentworking.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot';
const js = `${root}/js`;
const { WORKING_DOT } = await import(`${js}/agentworking.js`);
const { SETTING_VALUES } = await import(`${js}/constants.js`);
const source = path => fs.readFileSync(new URL(`${root}/${path}`, import.meta.url), 'utf8');

test('the dot is the pulsing dot, in its 16px box, so the words after it start at the same place', () => {
  assert.equal(WORKING_DOT, '<span class="cv-glyph" data-glyph="dot"><i></i></span>');
  assert.match(source('css/agentworking.css'), /\.cv-glyph \{ display: inline-grid; flex: none; place-items: center; width: 16px; height: 16px;/);
  assert.match(source('js/compact.js'), /\$\{WORKING_DOT\}\$\{name\} is working/);
});

test('Settings has no choice for it, nor for the title bar logo\'s colours', () => {
  assert.doesNotMatch(source('js/settings/appearanceagents.js'), /While an agent works/);
  assert.doesNotMatch(source('js/settings/appearancelayout.js'), /Title bar logo|logoColors/);
  assert.equal(SETTING_VALUES.agentWorking, undefined);
  assert.equal(SETTING_VALUES.logoColors, undefined);
});

test('the logo keeps its own colours', () => {
  const css = source('css/statusbar.css');
  assert.match(css, /\.logo-square \{ fill: #111111; \}/);
  assert.match(css, /\.logo-letters \{ fill: #ffffff; \}/);
  assert.doesNotMatch(css, /data-logo-colors/);
});
