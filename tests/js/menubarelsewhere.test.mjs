// Tests for the menu bar's side of the page where there's none, on Windows and Linux (src/Termilly.Desktop/wwwroot/js/menubar.js).
// Run with: node --test tests/js/menubarelsewhere.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const { PAGE } = await import('../../src/Termilly.Desktop/wwwroot/js/protocol.js');
const { emit, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');
const { initMenuBar } = await import('../../src/Termilly.Desktop/wwwroot/js/menubar.js');

test('the host isn’t told what can be done', () => {
  initMenuBar(() => {}, {});
  mock.timers.tick(1);
  emit(EVENTS.workspaces);
  mock.timers.tick(1);
  assert.deepEqual(sentToHost.filter(m => m.type === PAGE.menuState), []);
});
