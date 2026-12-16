// Tests for the view picker in the agent's message line (js/agentviewmenu.js): the chip names the view that shows, and
// its menu picks the view (Chat or Native), how much Chat shows, and its style.
// Run with: node --test tests/js/agentviewmenu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { viewMenuItems } = await import(`${js}/agentviewmenu.js`);
const { readFileSync } = await import('node:fs');
const source = name => readFileSync(new URL(`${js}/${name}`, import.meta.url), 'utf8');
const { COMPOSER_HTML } = await import(`${js}/compactcomposer.js`);
const { SETTING_VALUES } = await import(`${js}/constants.js`);
const { agentView, agentStyle } = SETTING_VALUES;

test('the view picker is in one place, the title bar: the message line has none', () => {
  assert.doesNotMatch(COMPOSER_HTML, /cv-view/);
  assert.match(source('header.js'), /class="pane-btn view-btn"/);
});

const menuOf = (shown, amount, picked = []) => viewMenuItems({ shown, amount, style: agentStyle.terminals, onView: v => picked.push(v), onStyle: st => picked.push(st) });
const rowsOf = items => items.filter(item => typeof item === 'object' && item.label);

test('the menu: View (Termilly, Native), then Show (Minimal, Full, Custom), then the style, the ones on picked', () => {
  const picked = [];
  const items = menuOf(agentView.custom, agentView.custom, picked);
  assert.deepEqual(rowsOf(items).map(i => i.label), ['View', 'Chat', 'Native', 'Show', 'Minimal', 'Full', 'Custom', 'Style: Small terminals']);
  assert.deepEqual(rowsOf(items).filter(i => i.heading).map(i => i.label), ['View', 'Show']);
  const row = label => items.find(i => i.label === label);
  assert.deepEqual(['Chat', 'Native', 'Minimal', 'Full', 'Custom'].map(l => row(l).picked), [true, false, false, false, true]);
  assert.ok(['Minimal', 'Full', 'Custom'].every(l => !row(l).disabled));
  row('Full').action();
  row('Native').action();
  assert.deepEqual(picked, [agentView.detailed, agentView.full]);
});

test('Margin keeps its picture and the other styles use Draft icons', () => {
  const picked = [];
  const styles = menuOf(agentView.minimal, agentView.minimal, picked).find(i => i.label?.startsWith('Style')).submenu();
  assert.deepEqual(styles.map(s => s.label), ['Margin', 'Thread', 'Chapters', 'Small terminals']);
  assert.match(styles[0].icon, /class="style-pic"><svg viewBox="0 0 96 48"/);
  for (const s of styles.slice(1)) assert.match(s.icon, /class="draft-icon"/);
  for (const s of styles) assert.match(s.pickHint, /class="draft-icon"/);
  assert.equal(styles.find(s => s.label === 'Small terminals').picked, true);
  styles.find(s => s.label === 'Thread').action();
  assert.deepEqual(picked, [agentStyle.thread]);
});

test('on Native: Show is greyed with the amount Termilly comes back in, no Style, and Termilly goes back to that amount', () => {
  const picked = [];
  const items = menuOf(agentView.full, agentView.detailed, picked);
  const row = label => items.find(i => i.label === label);
  assert.deepEqual([row('Chat').picked, row('Native').picked], [false, true]);
  assert.ok(['Minimal', 'Full', 'Custom'].every(l => row(l).disabled));
  assert.equal(row('Full').picked, true);
  assert.equal(items.some(i => i.label?.startsWith('Style')), false);
  assert.notEqual(items.at(-1), 'separator', 'the menu does not end in a line');
  row('Chat').action();
  assert.deepEqual(picked, [agentView.detailed]);
});

test('the title bar button shows wherever an agent runs, whatever the view', () => {
  assert.match(source('compact.js'), /button\.hidden = !hasCompact\(tab\);/);
});
