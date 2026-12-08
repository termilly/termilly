// Tests for the + menu's own icons (newmenuicons.js) and their colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';
import { NEW_MENU_ICONS } from '../../src/Termilly.Desktop/wwwroot/js/newmenuicons.js';

const { MAKE } = await import('../../src/Termilly.Desktop/wwwroot/js/newmenu.js');
const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/teams.css', import.meta.url), 'utf8');

test('each is drawn on the 16 pixel grid the menu shows it at', () => {
  for (const [name, svg] of Object.entries(NEW_MENU_ICONS)) assert.match(svg, /^<svg viewBox="0 0 16 16">/, name);
});

test('a worktree is as bright as the text, a team run the teams’ green, the others grey', () => {
  assert.ok(css.includes(`.new-row[data-new="${MAKE.worktree}"] .new-glyph { color: var(--text); }`));
  assert.ok(css.includes(`.new-row[data-new="${MAKE.teamRun}"] .new-glyph { color: var(--team); }`));
  assert.match(css, /^\.new-glyph \{[^}]*color: var\(--muted\);/m);
});
