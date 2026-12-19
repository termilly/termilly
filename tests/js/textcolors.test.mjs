// Tests for how bright the app's text is in every theme (css/base.css, js/themes.js): Dark and Light read faint as
// muted; in every theme a sidebar name that isn’t in use is a step below the text
// and above details. The faintest text is still readable on the sidebar and panels.
// Run with: node --test tests/js/textcolors.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';
import { contrast, readable } from '../../src/Termilly.Desktop/wwwroot/js/colour.js';
import { state } from '../../src/Termilly.Desktop/wwwroot/js/store.js';

const { THEMES, importedThemes } = await import('../../src/Termilly.Desktop/wwwroot/js/themes.js');
const css = file => readFile(new URL(`../../src/Termilly.Desktop/wwwroot/css/${file}`, import.meta.url), 'utf8');
/** WCAG's minimum for small text. */
const READABLE = 4.5;
const STEPS = ['--text', '--text-name', '--muted', '--faint'];

/** Dark's or Light's variables, from base.css. @param {string} selector */
async function baseVars(selector) {
  const all = await css('base.css');
  const at = all.indexOf(`${selector} {`);
  return Object.fromEntries([...all.slice(at, all.indexOf('\n}', at)).matchAll(/^ {2}(--[\w-]+): (#[0-9a-f]{6});/gm)].map(m => [m[1], m[2]]));
}

/** @param {string} name @param {Record<string, string | undefined>} vars @param {string[]} [steps] */
function checkSteps(name, vars, steps = STEPS) {
  const ratios = steps.map(v => contrast(String(vars[v]), String(vars['--surface'])));
  const said = `${name}: ${steps.map((v, i) => `${v} ${vars[v]} ${ratios[i].toFixed(2)}`).join(', ')}`;
  assert.ok(ratios.every(r => r >= READABLE), said);
  assert.ok(ratios.every((r, i) => i === 0 || r < ratios[i - 1]), said);
}

/** Dark and Light: faint reads as muted; text, names and details each a readable step below the one before. */
function checkThreeShades(/** @type {string} */ name, /** @type {Record<string, string>} */ vars) {
  assert.equal(vars['--faint'], vars['--muted'], `${name}: faint as muted`);
  checkSteps(name, { ...vars, '--faint': undefined }, ['--text', '--text-name', '--muted']);
}

test('Dark and Light: faint as muted, the other shades a step apart, and all readable', async () => {
  checkThreeShades('Dark', await baseVars(':root'));
  checkThreeShades('Light', await baseVars(':root[data-theme="light"]'));
});

test('every other theme too', () => {
  for (const theme of THEMES.filter(t => Object.keys(t.vars).length)) checkSteps(theme.name, theme.vars);
});

test('an imported scheme too', () => {
  const ansi = THEMES.find(t => t.id === 'graphite').preview.ink;
  state.settings = { interface: { customThemes: [
    { id: 'grey', name: 'Grey', background: '#202020', foreground: '#d0d0d0', ansi: Array.from({ length: 16 }, (_, i) => ansi[i % ansi.length]) },
    { id: 'white', name: 'White', background: '#ffffff', foreground: '#333333', ansi: Array.from({ length: 16 }, () => '#225588') },
  ] } };
  for (const theme of importedThemes()) checkSteps(theme.name, theme.vars);
});

test('an imported scheme whose own text barely reads keeps the rest as readable', () => {
  state.settings = { interface: { customThemes: [{ id: 'pale', name: 'Pale', background: '#ffffff', foreground: '#767676', ansi: Array.from({ length: 16 }, () => '#225588') }] } };
  const [{ vars }] = importedThemes();
  for (const step of STEPS) assert.ok(contrast(vars[step], vars['--surface']) >= READABLE, `${step} ${vars[step]}`);
});

test('a colour that reads well enough stays, and one that can’t goes no further than the colour it’s moved to', () => {
  assert.equal(readable('#cccccc', '#ffffff', '#000000', READABLE), '#cccccc');
  assert.equal(readable('#222222', '#444444', '#000000', READABLE), '#444444');
});

test('sidebar names that aren’t in use have the names’ colour, in the collapsed sidebar as well', async () => {
  const sidebar = await css('sidebar.css');
  for (const selector of ['.ws-row', '.tab-row', ':root.no-ws-dots .rail-tile']) {
    const at = sidebar.indexOf(`\n${selector} {`);
    assert.ok(at >= 0 && sidebar.slice(at, sidebar.indexOf('}', at)).includes(' color: var(--text-name);'), selector);
  }
});

test('an agent’s line and a subagent’s time are the size of details', async () => {
  const agents = await css('agents.css');
  for (const selector of ['.agent-line', '.sub-time']) assert.match(agents, new RegExp(`^\\${selector} \\{[^}]*font-size: var\\(--detail-size\\);`, 'm'));
});
