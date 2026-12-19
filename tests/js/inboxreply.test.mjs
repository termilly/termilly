// Tests for an agent's whole reply in the notification center: its row opens to the whole last reply
// (src/Termilly.Desktop/wwwroot/js/inboxrows.js), Open chat goes to its terminal or brings it back (js/inboxchat.js), the
// reply is kept with the history (js/inboxhistory.js), and schedule runs show on Done and Errors too (js/inboxgroups.js).
// Run with: node --test tests/js/inboxreply.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A page for inboxrows.js and what it imports, so it's loaded before them.
import './domstub.mjs';

const { noteEntry, REPLY_DATA, OPEN_CHAT_DATA, COPY_REPLY_DATA } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxrows.js');
const { chatOpener, chatTabOf } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxchat.js');
const { savedRows, withRepliesKept, STATUS, REPLY_MAX } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');
const { schedulesOn } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxgroups.js');
const { tabCountsOf } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxtabs.js');

const NOW = Date.UTC(2026, 11, 14, 12);
const SESSION = '0f8e2c1a-5b7d-4e3a-9c1f-2a6b8d4e0c71';
const CHAT = { agentSession: SESSION, agentKind: 'claude', agentFolder: 'D:/repo' };
const REPLY = 'Done. The fix is merged.\n\nWhat changed:\n- Sign-in keeps the session.\n- A **new** test.';
const NOTE = { key: 'n1', tabId: 't1', status: STATUS.done, detail: 'Done. The fix is merged. What changed: Sign-in keeps the…', reply: REPLY,
  chat: CHAT, at: NOW, seen: false, watched: false, name: 'fix-login' };
const ctxWith = (open = false, tab = null) => ({ draft: () => '', failure: () => undefined, busy: () => false, teamExtra: () => '',
  replyOpen: () => open, tabOf: () => tab });
const html = (note, ctx = ctxWith()) => noteEntry({ ...NOTE, ...note }, ctx).html;

test('a long reply gets the chevron that opens it; a short one none', () => {
  assert.match(html({}), new RegExp(`${REPLY_DATA}="n1"`));
  assert.doesNotMatch(html({ reply: null, detail: 'Changelog rebuilt.' }), new RegExp(REPLY_DATA));
});

test('a reply cut only by the two lines opens too', () => {
  assert.match(html({ reply: null, detail: 'x '.repeat(80) }), new RegExp(`${REPLY_DATA}="n1"`));
});

test('open, the whole reply shows with its lists, Open chat and Copy, in place of the two lines', () => {
  const row = html({}, ctxWith(true));
  assert.match(row, /<li>Sign-in keeps the session\.<\/li>/);
  assert.match(row, /<strong>new<\/strong>/);
  assert.match(row, new RegExp(`${OPEN_CHAT_DATA}="n1"[^>]*>Open chat<`));
  assert.match(row, new RegExp(`${COPY_REPLY_DATA}="n1"`));
  assert.doesNotMatch(row, /class="inbox-detail"/);
});

test('folded, the reply is not drawn', () => {
  assert.doesNotMatch(html({}), /Open chat|<li>/);
});

test('a closed terminal says so, and a click on its row opens the chat', () => {
  const row = html({});
  assert.match(row, /class="inbox-closed">closed</);
  assert.match(row, new RegExp(`class="inbox-item[^"]*"[^>]*${OPEN_CHAT_DATA}="n1"`));
  const open = html({}, ctxWith(false, { id: 't1', title: 'fix-login', wsId: null }));
  assert.doesNotMatch(open, /inbox-closed/);
  assert.match(open, /data-tab="t1"/);
});

test('a closed terminal without a kept conversation has nothing to open', () => {
  const row = html({ chat: null }, ctxWith(true));
  assert.doesNotMatch(row, new RegExp(OPEN_CHAT_DATA));
  assert.match(row, /<li>Sign-in keeps the session\.<\/li>/);
});

test('team rows and Needs you rows are as before', () => {
  assert.doesNotMatch(html({ team: { run: 'r', runName: 'Run', who: 'Lead' } }), new RegExp(`${REPLY_DATA}|inbox-closed`));
  assert.doesNotMatch(html({ status: STATUS.needs }), new RegExp(`${REPLY_DATA}|inbox-closed`));
});

// ---------- Open chat ----------

const opener = ({ tabs = [], closed = [] } = {}) => {
  const did = [];
  const open = chatOpener({
    tabs: () => tabs,
    closed: async () => closed,
    reopen: entry => { did.push(['reopen', entry.id]); return { id: 'new' }; },
    resume: (saved, where) => {
      did.push(['resume', saved.session, saved.folder, where.name]);
      return where.profile === 'gone-server' ? null : { id: 'new' };
    },
    arrive: tab => did.push(['arrive', tab.id]),
  });
  return { open, did };
};
const withSession = (id, session) => ({ id, agent: { state: 'done', session } });

test('Open chat goes to the terminal when it is open', async () => {
  const { open, did } = opener({ tabs: [withSession('t1', SESSION)] });
  await open(NOTE);
  assert.deepEqual(did, [['arrive', 't1']]);
});

test('Open chat goes to the terminal reopened already, not a second copy', async () => {
  const { open, did } = opener({ tabs: [withSession('t9', SESSION)], closed: [{ id: 'h1', agentSession: SESSION }] });
  await open(NOTE);
  assert.deepEqual(did, [['arrive', 't9']]);
});

test('Open chat reopens the closed terminal that kept the conversation', async () => {
  const { open, did } = opener({ closed: [{ id: 'h0', agentSession: 'other-session-0000' }, { id: 'h1', agentSession: SESSION }] });
  await open(NOTE);
  assert.deepEqual(did, [['reopen', 'h1'], ['arrive', 'new']]);
});

test('Open chat resumes the conversation in a new terminal when the closed one is gone from the list', async () => {
  const { open, did } = opener();
  await open(NOTE);
  assert.deepEqual(did, [['resume', SESSION, 'D:/repo', 'fix-login'], ['arrive', 'new']]);
});

test('Open chat goes to a terminal still resuming the conversation, before its first report', async () => {
  const { open, did } = opener({ tabs: [{ id: 't9', resuming: { session: SESSION, kind: 'claude' } }] });
  await open(NOTE);
  assert.deepEqual(did, [['arrive', 't9']]);
});

test('a second click while the chat comes back brings it back once', async () => {
  const { open, did } = opener();
  await Promise.all([open(NOTE), open(NOTE)]);
  assert.equal(did.filter(d => d[0] === 'resume').length, 1);
});

test('a server\'s conversation whose profile is gone is not resumed here', async () => {
  const { open, did } = opener();
  await open({ ...NOTE, profile: 'gone-server' });
  assert.deepEqual(did, [['resume', SESSION, 'D:/repo', 'fix-login']]);
});

test('an agent that ran on a server comes back only in its own terminal, never resumed here', async () => {
  const gone = opener();
  await gone.open({ ...NOTE, remote: true });
  assert.deepEqual(gone.did, []);
  const kept = opener({ closed: [{ id: 'h1', agentSession: SESSION }] });
  await kept.open({ ...NOTE, remote: true });
  assert.deepEqual(kept.did, [['reopen', 'h1'], ['arrive', 'new']]);
});

test('Open chat does nothing without a terminal or a kept conversation', async () => {
  const { open, did } = opener();
  await open({ ...NOTE, chat: null });
  assert.deepEqual(did, []);
});

test('the terminal a note belongs to: its own, or the one holding its conversation now', () => {
  const tabs = [withSession('t9', SESSION)];
  assert.equal(chatTabOf({ ...NOTE, tabId: 't9' }, tabs)?.id, 't9');
  assert.equal(chatTabOf(NOTE, tabs)?.id, 't9');
  assert.equal(chatTabOf({ ...NOTE, chat: null }, tabs), null);
  assert.equal(chatTabOf({ ...NOTE, tabId: null, team: { run: 'r', runName: 'R', who: '' } }, tabs), null);
});

test('a team member\'s note keeps its own terminal, so what it asks can be answered', () => {
  const member = { id: 'm1', agent: { state: 'needs-input' } };
  const n = { ...NOTE, tabId: 'm1', status: STATUS.needs, team: { run: 'r', runName: 'R', who: 'Dev' } };
  assert.equal(chatTabOf(n, [member]), member);
});

// ---------- Kept with the history ----------

test('the reply and the conversation are kept; a reply too long is cut, a broken one dropped', () => {
  const [row] = savedRows([{ ...NOTE }]);
  assert.equal(row.reply, REPLY);
  assert.deepEqual(row.chat, CHAT);
  assert.equal(savedRows([{ ...NOTE, reply: 'x'.repeat(REPLY_MAX * 2) }])[0].reply?.length, REPLY_MAX);
  assert.equal(savedRows([{ ...NOTE, reply: `${'x'.repeat(REPLY_MAX - 1)}…` }])[0].reply?.at(-1), '…');
  const [bad] = savedRows([{ ...NOTE, reply: 42, chat: 'nope' }]);
  assert.equal(bad.reply, null);
  assert.equal(bad.chat, null);
});

test('only the newest rows keep their whole reply in the saved history', () => {
  const rows = [{ key: 'a', reply: 'A' }, { key: 'b', reply: null }, { key: 'c', reply: 'C' }, { key: 'd', reply: 'D' }];
  assert.deepEqual(withRepliesKept(rows, 2).map(r => r.reply), ['A', null, 'C', null]);
});

// ---------- Schedule runs on Done and Errors ----------

const entry = (status, dot, key) => ({ at: NOW, html: '', key, status, tabId: null, dot, unread: true, waiting: false });

test('a schedule run that worked shows on Done, a failed one on Errors', () => {
  const all = [entry(STATUS.done, 'done', 'a'), entry(STATUS.schedule, 'sched', 'ok'), entry(STATUS.schedule, 'err', 'bad')];
  assert.deepEqual(schedulesOn(all, STATUS.done).map(e => e.key), ['ok']);
  assert.deepEqual(schedulesOn(all, STATUS.error).map(e => e.key), ['bad']);
  assert.deepEqual(schedulesOn(all, STATUS.needs), []);
});

test('Done and Errors count the schedule runs they show', () => {
  const rows = [{ status: STATUS.done }, { status: STATUS.schedule, dot: 'sched' }, { status: STATUS.schedule, dot: 'err' }];
  assert.deepEqual(tabCountsOf(rows), { needs: 0, done: 2, errors: 1 });
});
