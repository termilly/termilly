// Tests for clicking a schedule's row in the notification center (src/Termilly.Desktop/wwwroot/js/inbox.js markOpened):
// the click marks the run read, as it does a terminal's row. Run with: node --test tests/js/inboxscheduleread.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A page for inbox.js and what it imports, so it's loaded before them.
import './domstub.mjs';

const { addScheduleNote, markOpened, allNotes } = await import('../../src/Termilly.Desktop/wwwroot/js/inbox.js');

const note = id => ({ id, title: 'Repo stats: done', detail: 'Forks: 97', failed: false, at: Date.now(), ran: true });
const opened = id => allNotes().scheduleNotes.find(n => n.id === id)?.opened === true;

test('a click on a schedule run marks that run read, and only that one', () => {
  addScheduleNote(note('run-a'));
  addScheduleNote(note('run-b'));
  assert.ok(!opened('run-a'));
  markOpened('run-a');
  assert.ok(opened('run-a'));
  assert.ok(!opened('run-b'));
});
