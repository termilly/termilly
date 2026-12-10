// Tests for the view picker in the agent's message line (js/agentviewmenu.js): the chip names the view that shows, and
// its menu picks the view (Termilly or Native), how much Termilly shows, and its style.
// Run with: node --test tests/js/agentviewmenu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { viewChipHtml, viewMenuItems, VIEW_CHIP, titleButtonShows } = await import(`${js}/agentviewmenu.js`);
const { COMPOSER_HTML } = await import(`${js}/compactcomposer.js`);
const { SETTING_VALUES } = await import(`${js}/constants.js`);
const { agentView, agentStyle } = SETTING_VALUES;

test('the message line has the view chip, before the hints', () => {
  assert.match(COMPOSER_HTML, new RegExp(`class="${VIEW_CHIP.slice(1)}"[\\s\\S]*class="cv-hints"`));
});

test('the chip shows the view\'s icon and name', () => {
  const html = viewChipHtml(agentView.minimal);
  assert.match(html, /<svg/);
  assert.match(html, />Minimal</);
  assert.match(viewChipHtml(agentView.detailed), />Full</);
});

const menuOf = (shown, amount, picked = []) => viewMenuItems({ shown, amount, style: agentStyle.terminals, onView: v => picked.push(v), onStyle: st => picked.push(st) });
const rowsOf = items => items.filter(item => typeof item === 'object' && item.label);

test('the menu: View (Termilly, Native), then Show (Minimal, Messages, Compact, Full), then the style, the ones on picked', () => {
  const picked = [];
  const items = menuOf(agentView.compact, agentView.compact, picked);
  assert.deepEqual(rowsOf(items).map(i => i.label), ['View', 'Termilly', 'Native', 'Show', 'Minimal', 'Messages', 'Compact', 'Full', 'Style: Small terminals']);
  assert.deepEqual(rowsOf(items).filter(i => i.heading).map(i => i.label), ['View', 'Show']);
  const row = label => items.find(i => i.label === label);
  assert.deepEqual(['Termilly', 'Native', 'Minimal', 'Messages', 'Compact', 'Full'].map(l => row(l).picked), [true, false, false, false, true, false]);
  assert.ok(['Minimal', 'Messages', 'Compact', 'Full'].every(l => !row(l).disabled));
  row('Full').action();
  row('Native').action();
  assert.deepEqual(picked, [agentView.detailed, agentView.full]);
});

test('the styles each show the picture Settings has, the one in use picked', () => {
  const picked = [];
  const styles = menuOf(agentView.minimal, agentView.minimal, picked).find(i => i.label?.startsWith('Style')).submenu();
  assert.deepEqual(styles.map(s => s.label), ['Margin', 'Thread', 'Chapters', 'Small terminals']);
  for (const s of styles) assert.match(s.icon, /class="style-pic"><svg viewBox="0 0 96 48"/);
  assert.equal(styles.find(s => s.label === 'Small terminals').picked, true);
  styles.find(s => s.label === 'Thread').action();
  assert.deepEqual(picked, [agentStyle.thread]);
});

test('on Native: Show is greyed with the amount Termilly comes back in, no Style, and Termilly goes back to that amount', () => {
  const picked = [];
  const items = menuOf(agentView.full, agentView.detailed, picked);
  const row = label => items.find(i => i.label === label);
  assert.deepEqual([row('Termilly').picked, row('Native').picked], [false, true]);
  assert.ok(['Minimal', 'Compact', 'Full'].every(l => row(l).disabled));
  assert.equal(row('Full').picked, true);
  assert.equal(items.some(i => i.label?.startsWith('Style')), false);
  assert.notEqual(items.at(-1), 'separator', 'the menu does not end in a line');
  row('Termilly').action();
  assert.deepEqual(picked, [agentView.detailed]);
});

test('the title bar button shows only where the chip can\'t be used: the agent\'s own screen, or its rows under the view', () => {
  assert.equal(titleButtonShows({ agent: true, shown: agentView.full, drawer: false }), true);
  assert.equal(titleButtonShows({ agent: true, shown: agentView.compact, drawer: false }), false);
  assert.equal(titleButtonShows({ agent: true, shown: agentView.minimal, drawer: true }), true);
  assert.equal(titleButtonShows({ agent: false, shown: agentView.full, drawer: false }), false);
});
