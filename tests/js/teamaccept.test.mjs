// Tests for Ready to accept (src/Termilly.Desktop/wwwroot/js/teamaccept.js, teamacceptact.js): a waiting task's card, what
// your card on the Map says, the Auto accept switch, the line a task accepted by itself leaves, and what a click does.
// Run with: node --test tests/js/teamaccept.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const { acceptCardHtml, acceptedLinesHtml, activityAcceptHtml, autoAcceptHtml, youText, acceptShort, ACCEPT_ACT } = await import('../../src/Termilly.Desktop/wwwroot/js/teamaccept.js');
const { viewChanges, clickAccept, isWritingBack } = await import('../../src/Termilly.Desktop/wwwroot/js/teamacceptact.js');
const { on, EVENTS } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');

const WORK = { from: 'base1', commits: 2, total: { files: 2, added: 134, removed: 2 }, files: [{ path: 'tests/<a>.mjs', added: 128, removed: 0 }, { path: 'js/b.js', added: 6, removed: 2 }] };
const task = (more = {}) => ({ number: 1, title: 'Pin <today>', state: 'approved', member: 'b1', after: [], summary: 'Tests for the start page.', commit: 'c1', builtBy: 'Builder 1', reviewRounds: 1, work: WORK, ...more });
const item = (more = {}) => /** @type {any} */ ({ id: 'i1', kind: 'land', task: 1, from: 'reviewer', forYou: true, answer: null, ...more });
const run = (more = {}) => /** @type {any} */ ({
  id: 'r1', name: 'Start', state: 'running', check: '', teamBranch: 'team/start', landingFolder: 'D:/landing', autoAccept: false, accepted: [], team: { asks: { land: true } },
  members: [{ id: 'b1', role: 'builder', name: 'Builder 1' }, { id: 'reviewer', role: 'reviewer', name: 'Reviewer' }], tasks: [task()], inbox: [item()], messages: [], ...more });
const accepted = (more = {}) => task({ state: 'landed', acceptedByItself: true, work: null, merge: { before: 'b', commit: 'm1' }, changes: { files: 4, added: 239, removed: 2 }, ...more });
/** Its words, without markup. @param {string} html */
const words = html => html.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

test('the card says what you accept, who built and approved it, its files and what Accept does', () => {
  const html = acceptCardHtml(run(), item(), null);
  assert.match(words(html), /^Ready to accept#1Pin &lt;today&gt; Tests for the start page\. Built by Builder 1 in 2 commitsReviewer approved, after one round of notesNo check set2 files · \+134 −2tests\/&lt;a&gt;\.mjs\+128js\/b\.js\+6−2 Accepting merges #1 into team\/start\. Nothing is pushed, and your branch isn't touched until you finish the run\. View changesSend backAccept #1$/);
  assert.doesNotMatch(html, /data-tm-text/);
});

test('the card tells rounds, a set check, no Reviewer, files left out and why Auto accept stopped', () => {
  const said = (/** @type {any} */ r) => words(acceptCardHtml(r, item(), null));
  assert.match(said(run({ tasks: [task({ reviewRounds: 0 })] })), /Reviewer approvedNo/);
  assert.match(said(run({ tasks: [task({ reviewRounds: 3 })] })), /after 3 rounds of notes/);
  assert.match(said(run({ check: 'npm test' })), /npm test runs when you accept/);
  assert.match(said(run({ members: [] })), /No Reviewer in this team/);
  assert.match(said(run({ tasks: [task({ work: { ...WORK, total: { files: 5, added: 1, removed: 1 } } })] })), /and 3 more files/);
  assert.match(said(run({ tasks: [task({ notByItself: "It didn't merge\nmore" })] })), /It didn&#39;t go in: It didn&#39;t merge Built/);
  assert.match(acceptShort(run(), task({ notByItself: 'The check failed\nmore' })), /^It didn't go in: The check failed · Reviewer approved/);
});

test('a run from before this has a card that still works', () => {
  const old = { number: 1, title: 'Old', state: 'approved', member: 'b1', after: [], summary: null, commit: 'c1' };
  const html = acceptCardHtml(run({ tasks: [old] }), item(), null);
  assert.match(words(html), /Built by Builder 1Reviewer approvedNo check set/);
  assert.match(html, /data-tm="land" data-task="1"/);
  assert.doesNotMatch(html, /undefined|null|tm-acc-files/);
});

test('Send back opens a field, needs words, then sends them', () => {
  let drawn = 0;
  const button = /** @type {any} */ ({ dataset: { item: 'i1', task: '1' }, closest: () => null });
  const page = (/** @type {string} */ text) => ({ draftOf: () => text, dropDraft() {}, redraw: () => { drawn++; } });
  assert.ok(clickAccept(run(), button, ACCEPT_ACT.writeBack, page('')));
  assert.ok(isWritingBack('i1') && drawn === 1);
  assert.match(acceptCardHtml(run(), item(), 'Keep "it"'), /data-tm-text="i1" placeholder="What should change" value="Keep &quot;it&quot;"[^]*data-tm="sendBack"/);
  const sent = () => sentToHost.filter(m => m.action === 'sendBack');
  clickAccept(run(), button, 'sendBack', page(' '));
  assert.equal(sent().length, 0);
  clickAccept(run(), button, 'sendBack', page(' Keep it '));
  assert.deepEqual(sent().map(m => [m.run, m.task, m.text]), [['r1', 1, 'Keep it']]);
});

test('your card names what to accept, unless something else needs you too', () => {
  assert.equal(youText(run()), 'Accept #1');
  assert.equal(youText(run({ inbox: [item(), item({ id: 'i2', task: 3 })] })), 'Accept #1, #3');
  assert.equal(youText(run({ inbox: [item(), item({ id: 'i2', kind: 'question' })] })), 'Something needs you');
});

test('the Auto accept switch is there while the run builds and its team asks', () => {
  const html = (/** @type {any} */ r) => autoAcceptHtml(r, { label: 'Auto accept', cls: 'x', act: a => `data-tm="${a}"` });
  assert.match(html(run()), /aria-checked="false" data-tm="autoAccept"/);
  assert.match(html(run({ autoAccept: true, state: 'paused' })), /aria-checked="true" data-tm="noAutoAccept"/);
  for (const not of [{ state: 'planning' }, { state: 'closed' }, { summary: {} }, { team: { asks: { land: false } } }]) assert.equal(html(run(not)), '');
});

test('a task accepted by itself leaves a line, with Undo only on the last one in', () => {
  const tasks = [accepted(), accepted({ number: 2 }), task({ number: 3, state: 'landed' })];
  const html = acceptedLinesHtml(run({ tasks, accepted: [1, 2] }));
  assert.match(words(html), /^#2 accepted by itself · approved by the Reviewer · 4 files, \+239 −2View changesUndo#1 accepted by itself · .*View changes$/);
  assert.doesNotMatch(acceptedLinesHtml(run({ tasks, accepted: [1, 2, 3] })), /Undo/);
  assert.doesNotMatch(acceptedLinesHtml(run({ tasks: [...tasks, task({ number: 4, state: 'landing' })], accepted: [1, 2] })), /Undo/);
  assert.equal(acceptedLinesHtml(run()), '');
});

test('Activity has the same on the last message about it, while it is in', () => {
  const messages = [{ task: 1 }, { task: 1 }, { text: 'else' }];
  const r = run({ tasks: [accepted()], accepted: [1], messages });
  assert.equal(activityAcceptHtml(r, /** @type {any} */ (messages[0])), '');
  assert.match(activityAcceptHtml(r, /** @type {any} */ (messages[1])), /4 files, \+239 −2[^]*View changes[^]*Undo/);
  assert.equal(activityAcceptHtml(r, /** @type {any} */ (messages[2])), '');
  assert.equal(activityAcceptHtml(run({ messages }), /** @type {any} */ (messages[1])), '', 'undone');
});

test('View changes opens the whole branch while it waits, and the merge once it is in', () => {
  /** @type {any[]} */ const opened = [];
  on(EVENTS.openGit, (/** @type {any} */ what) => opened.push(what));
  viewChanges(run(), 1);
  viewChanges(run({ tasks: [accepted()] }), 1);
  viewChanges(run({ tasks: [task({ work: null })] }), 1);
  assert.deepEqual(opened, [
    { folder: 'D:/landing', commit: { hash: 'c1', since: 'base1', title: '#1 Pin <today>' } },
    { folder: 'D:/landing', commit: { hash: 'm1' } },
    { folder: 'D:/landing', commit: { hash: 'c1' } }]);
});

test('the notification center\'s line says who approved it, its size and where it goes', () => {
  assert.equal(acceptShort(run(), /** @type {any} */ (task())), 'Reviewer approved · 2 files, +134 −2 · merges into the team branch');
  assert.equal(acceptShort(run(), /** @type {any} */ (task({ work: null }))), 'Reviewer approved · merges into the team branch');
});
