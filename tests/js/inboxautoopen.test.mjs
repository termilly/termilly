// Tests for the notification center's switch to open itself (src/Termilly.Desktop/wwwroot/js/inboxautoopen.js).
// Run with: node --test tests/js/inboxautoopen.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { autoOpenButtonHtml, AUTO_OPEN_ACTION, OPEN_SETTING } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxautoopen.js');

test('the switch keeps the setting it had in Settings', () => {
  assert.equal(OPEN_SETTING, 'notifications.openCenter');
});

test('the switch says what it does and shows whether it is on', () => {
  assert.match(autoOpenButtonHtml(true, ''), /aria-pressed="true"/);
  assert.match(autoOpenButtonHtml(false, ''), /aria-pressed="false"/);
  assert.match(autoOpenButtonHtml(false, ''), /title="Show this window automatically when something lands here"/);
  assert.match(autoOpenButtonHtml(false, ''), new RegExp(`data-inbox="${AUTO_OPEN_ACTION}"`));
});
