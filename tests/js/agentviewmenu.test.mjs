// Tests for the view picker in the agent's message line (js/agentviewmenu.js): the chip names the view that shows, and
// its menu has the Termilly view's amounts, the agent's own screen, and the styles.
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
  assert.match(viewChipHtml(agentView.detailed), />Detailed</);
});

test('the menu: the three amounts, Native, then Style with the four styles, the ones on picked', () => {
  const picked = [];
  const items = viewMenuItems({ shown: agentView.compact, style: agentStyle.terminals, onView: v => picked.push(v), onStyle: s => picked.push(s) });
  const labels = items.map(i => (typeof i === 'object' ? i.label : i));
  assert.deepEqual(labels.filter(l => typeof l === 'string' && l !== 'separator').slice(0, 5), ['Termilly', 'Minimal', 'Compact', 'Detailed', 'Native']);
  assert.equal(items.find(i => i.label === 'Compact').picked, true);
  assert.equal(items.find(i => i.label === 'Minimal').picked, false);
  const style = items.find(i => i.label === 'Style');
  const styles = style.submenu();
  assert.deepEqual(styles.map(s => s.label), ['Margin', 'Thread', 'Chapters', 'Small terminals']);
  assert.equal(styles.find(s => s.label === 'Small terminals').picked, true);
  items.find(i => i.label === 'Detailed').action();
  styles.find(s => s.label === 'Thread').action();
  assert.deepEqual(picked, [agentView.detailed, agentStyle.thread]);
});

test('the title bar button shows only where the chip can\'t be used: the agent\'s own screen, or its rows under the view', () => {
  assert.equal(titleButtonShows({ agent: true, shown: agentView.full, drawer: false }), true);
  assert.equal(titleButtonShows({ agent: true, shown: agentView.compact, drawer: false }), false);
  assert.equal(titleButtonShows({ agent: true, shown: agentView.minimal, drawer: true }), true);
  assert.equal(titleButtonShows({ agent: false, shown: agentView.full, drawer: false }), false);
});
