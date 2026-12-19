// Tests for "Restore closed sessions on click" (Settings > Notifications): off, a click on a closed terminal's
// notification asks "Restore session?" under its row (js/inboxreplies.js, js/inboxrows.js) before bringing the
// conversation back; on, or while the terminal is open, the click goes there at once as before.
// Run with: node --test tests/js/inboxrestore.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import './domstub.mjs';

const { noteEntry, OPEN_CHAT_DATA } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxrows.js');
const { inboxReplies, REPLY_BUTTONS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxreplies.js');
const { RESTORE_DATA, RESTORE_CANCEL_DATA } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxreply.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');

const CHAT = { agentSession: '0f8e2c1a-5b7d-4e3a-9c1f-2a6b8d4e0c71', agentKind: 'claude', agentFolder: 'D:/repo' };
const NOTE = { key: 'n1', tabId: 't1', status: STATUS.done, detail: 'Done.', reply: null, chat: CHAT, at: Date.now(), seen: false, watched: false, name: 'fix-login' };
const OTHER = { ...NOTE, key: 'n2', tabId: 't2' };

/** A button with one data attribute, as the panel hands it over. */
const buttonWith = (name, value) => ({ getAttribute: a => (a === name ? value : null) });

/** The replies with a fake Open chat that counts its calls, and whether to ask first. */
function setUp(askFirst) {
  const opened = [];
  let redraws = 0;
  const notes = new Map([[NOTE.key, NOTE], [OTHER.key, OTHER]]);
  const replies = inboxReplies({ note: key => notes.get(key), copy: () => {}, openChat: async n => { opened.push(n.key); },
    changed: () => { redraws++; }, askFirst: () => askFirst });
  return { replies, opened, redraws: () => redraws };
}

test('on, a click on a closed terminal\'s row brings it back at once, as before', () => {
  const { replies, opened } = setUp(false);
  assert.equal(replies.click(buttonWith(OPEN_CHAT_DATA, 'n1')), true);
  assert.deepEqual(opened, ['n1']);
  assert.equal(replies.isAsking('n1'), false);
});

test('off, the click asks first and brings nothing back yet', () => {
  const { replies, opened, redraws } = setUp(true);
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n1'));
  assert.deepEqual(opened, []);
  assert.equal(replies.isAsking('n1'), true);
  assert.equal(redraws(), 1);
});

test('Restore brings it back and the question goes', () => {
  const { replies, opened } = setUp(true);
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n1'));
  assert.equal(replies.click(buttonWith(RESTORE_DATA, 'n1')), true);
  assert.deepEqual(opened, ['n1']);
  assert.equal(replies.isAsking('n1'), false);
});

test('Cancel folds the question and brings nothing back', () => {
  const { replies, opened } = setUp(true);
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n1'));
  assert.equal(replies.click(buttonWith(RESTORE_CANCEL_DATA, 'n1')), true);
  assert.deepEqual(opened, []);
  assert.equal(replies.isAsking('n1'), false);
});

test('one question at a time: another closed row takes it', () => {
  const { replies } = setUp(true);
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n1'));
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n2'));
  assert.equal(replies.isAsking('n1'), false);
  assert.equal(replies.isAsking('n2'), true);
});

test('Esc or a click elsewhere folds it; with nothing asked it is not used', () => {
  const { replies } = setUp(true);
  assert.equal(replies.stopAsking(), false);
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n1'));
  assert.equal(replies.stopAsking(), true);
  assert.equal(replies.isAsking('n1'), false);
});

test('the question goes with its row', () => {
  const { replies } = setUp(true);
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n1'));
  replies.keep(new Set(['n2']));
  assert.equal(replies.isAsking('n1'), false);
});

test('the panel passes Restore and Cancel on to the replies', () => {
  assert.match(REPLY_BUTTONS, new RegExp(`\\[${RESTORE_DATA}\\]`));
  assert.match(REPLY_BUTTONS, new RegExp(`\\[${RESTORE_CANCEL_DATA}\\]`));
});

const ctxWith = (asking, tab = null) => ({ draft: () => '', failure: () => undefined, busy: () => false, teamExtra: () => '',
  replyOpen: () => false, tabOf: () => tab, restoreAsking: key => asking && key === 'n1' });

test('a closed row being asked about shows Restore session? with Restore and Cancel under it', () => {
  const row = noteEntry(NOTE, ctxWith(true)).html;
  assert.match(row, /Restore session\?/);
  assert.match(row, /class="inbox-row[^"]* asking"/);
  assert.match(row, new RegExp(`${RESTORE_DATA}="n1"[^>]*>Restore<`));
  assert.match(row, new RegExp(`${RESTORE_CANCEL_DATA}="n1"[^>]*>Cancel<`));
});

test('no question on a row not asked about, nor on one whose terminal is open', () => {
  assert.doesNotMatch(noteEntry(NOTE, ctxWith(false)).html, /Restore session\?/);
  assert.doesNotMatch(noteEntry(NOTE, ctxWith(true, { id: 't1', profile: null })).html, /Restore session\?/);
});

test('going to an open terminal from another row folds the question left open', () => {
  const opened = [];
  const replies = inboxReplies({ note: key => ({ ...NOTE, key }), copy: () => {}, openChat: async n => { opened.push(n.key); },
    changed: () => {}, askFirst: n => n.key === 'n1' });
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n1'));
  replies.click(buttonWith(OPEN_CHAT_DATA, 'n2'));
  assert.equal(replies.isAsking('n1'), false);
  assert.deepEqual(opened, ['n2']);
});
