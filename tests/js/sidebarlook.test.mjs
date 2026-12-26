// The settings that change how the sidebar looks (js/settings/sidebarlook.js): Settings › Layout and › Agents still show
// each one, and the Workspaces bar's panel (js/sidebarlookpanel.js) has them all.
// Run with: node --test tests/js/sidebarlook.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { LOOK_SWITCH, LOOK_PICK, AGENT_LINE_SETTING } = await import(`${js}/settings/sidebarlook.js`);
const { default: LAYOUT } = await import(`${js}/settings/appearancelayout.js`);
const read = file => readFileSync(new URL(`${js}/${file}`, import.meta.url), 'utf8');

const keyOf = html => html.match(/data-setting="([^"]+)"/)[1];

test('Settings › Layout keeps every sidebar switch and pick, under their names', () => {
  const html = LAYOUT.html();
  for (const [key, label] of Object.values(LOOK_SWITCH)) {
    assert.ok(html.includes(`data-setting="${key}"`), key);
    assert.ok(html.includes(`>${label}<`), label);
  }
  for (const pick of [LOOK_PICK.sidebarMark, LOOK_PICK.workspaceMark, LOOK_PICK.pulls, LOOK_PICK.closed]) assert.ok(html.includes(`data-setting="${keyOf(pick.control())}"`), pick.label);
});

test('the pick-one settings are bound to theirs, with pictures for the two highlights', () => {
  assert.equal(keyOf(LOOK_PICK.sidebarMark.control()), 'interface.sidebarMark');
  assert.equal(keyOf(LOOK_PICK.workspaceMark.control()), 'interface.workspaceMark');
  assert.equal(keyOf(LOOK_PICK.cost.control()), 'agents.costDisplay');
  assert.equal(keyOf(LOOK_PICK.pulls.control()), 'interface.sidebarPulls');
  assert.equal(keyOf(LOOK_PICK.closed.control()), 'interface.recentlyClosedRows');
  assert.match(LOOK_PICK.sidebarMark.control(), /seg pictures/);
  assert.match(LOOK_PICK.workspaceMark.control(), /seg pictures/);
});

test('the panel lists every switch, the activity line and every pick, and the bar has its button', () => {
  const panel = read('sidebarlookpanel.js');
  for (const part of ['Object.values(LOOK_SWITCH)', 'Object.values(LOOK_PICK)', 'AGENT_LINE_LABEL', 'All layout settings']) assert.ok(panel.includes(part), part);
  assert.ok(!panel.includes('New workspace'), 'New workspace is the bar’s + right next to it, not in the panel');
  assert.equal(AGENT_LINE_SETTING, 'agents.line');
  assert.match(read('../index.html'), /id="ws-look" title="How the list looks"/);
});

test('Settings › Layout lists the sidebar flash and the workspace highlight under Animations', () => {
  const animations = LAYOUT.html().split('<h4>Animations</h4>')[1].split('</section>')[0];
  for (const key of ['interface.sidebarFlash', 'interface.workspaceMark']) assert.ok(animations.includes(`data-setting="${key}"`), key);
});
