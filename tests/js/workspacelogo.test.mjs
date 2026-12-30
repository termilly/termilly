// The colours of the logo in the Workspaces bar (js/titlebaricon.js, css/titlebarhover.css): the user's pick, which no
// other logo of the app follows.
// Run with: node --test tests/js/workspacelogo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { made } from './domstub.mjs';

const www = '../../src/Termilly.Desktop/wwwroot';
const { state, emit, EVENTS } = await import(`${www}/js/store.js`);
const { SETTING_VALUES } = await import(`${www}/js/constants.js`);
const { needsUnmet } = await import(`${www}/js/settings/controls.js`);
const { WORKSPACE_LOGO_PICK } = await import(`${www}/js/settings/appearancepictures.js`);
const { LAYOUT_TAB } = await import(`${www}/js/themepickerlayout.js`);
await import(`${www}/js/titlebaricon.js`);
const { appTools } = await import(`${www}/js/appmenu.js`);
const css = file => readFileSync(new URL(`${www}/css/${file}`, import.meta.url), 'utf8');
const logos = () => made.filter((/** @type {any} */ el) => el.className.startsWith('titlebar-icon'));
/** @param {string | undefined} workspaceLogo */
function pick(workspaceLogo) {
  state.settings.interface = { ...state.settings.interface, workspaceLogo };
  emit(EVENTS.settings);
}

test('the sidebar\'s logo, the rail\'s, the one in the window\'s corner and the one over a form have the colours picked, as drawn to begin with', () => {
  assert.equal(logos().length, 4);
  for (const colours of [undefined, ...Object.values(SETTING_VALUES.workspaceLogo).filter(v => typeof v === 'string')]) {
    pick(colours);
    for (const logo of logos()) assert.equal(logo.dataset.workspaceLogo, colours ?? 'original');
  }
});

test('no other logo follows it: every colour rule needs the mark, which the page itself never has', () => {
  pick('accent');
  assert.equal(/** @type {any} */ (globalThis.document).documentElement.dataset.workspaceLogo, undefined);
  assert.equal(/** @type {any} */ (globalThis.document).body.dataset.workspaceLogo, undefined);
  const rules = css('titlebarhover.css').split('\n').filter(line => /\.logo-(square|letters)/.test(line));
  assert.ok(rules.length > 0);
  for (const rule of rules) assert.match(rule, /^(:is\()?\[data-workspace-logo=/);
  assert.match(css('statusbar.css'), /^\.logo-square \{ fill: #111111; \}$/m);
});

test('the toolbar\'s Termilly button has the letters alone, in the colour of the icons beside it', () => {
  const { innerHTML } = appTools.children[0];
  assert.ok(innerHTML.startsWith('<svg class="app-mark"'));
  assert.match(innerHTML, /<g fill="currentColor"/);
  assert.doesNotMatch(innerHTML, /<rect|logo-square/);
});

test('Settings and the Appearance picker offer each look, usable while the toolbar opens from the logo', () => {
  assert.deepEqual(WORKSPACE_LOGO_PICK.options.map((/** @type {string[]} */ [value]) => value), ['original', 'accent', 'text', 'muted', 'raised-accent', 'raised-text']);
  assert.match(LAYOUT_TAB.html, /data-setting="interface.workspaceLogo"/);
  const unmet = (/** @type {Record<string, unknown>} */ set) => needsUnmet(WORKSPACE_LOGO_PICK.needs, (/** @type {string} */ key) => set[key]);
  assert.equal(unmet({ 'interface.hideTitleBar': true, 'interface.toolbarStyle': 'icon' }), false);
  assert.equal(unmet({ 'interface.hideTitleBar': true, 'interface.toolbarStyle': 'full' }), true);
});
