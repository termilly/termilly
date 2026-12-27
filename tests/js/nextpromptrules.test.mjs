// @ts-check
// Tests for where a chat's next prompt goes (src/Termilly.Desktop/wwwroot/js/nextpromptrules.js): when the box offers a new
// agent, how a sent prompt stands and where its line is, whose lines a new agent's chat shows, and the note on a merge.
// Run with: node --test tests/js/nextpromptrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { nextOffered, knowsOf, KNOWS, AFTER, AFTER_ROWS, awayPlaceholder, copyText, kindsText, fromBranch, sentState, sentText, SENT, placesOf, ownLines, ownChat, withMergedNote, withoutMergedNote } = await import(`${js}nextpromptrules.js`);
const { families, foldOf } = await import(`${js}workerrules.js`);
const { starterOf } = await import(`${js}focusviewrules.js`);
const { agentKind } = await import(`${js}agentkinds.js`);

const CHAT = { agent: 'claude', remote: false, team: false, worker: false, inRepo: true, prompted: true };

test('the choice is there for the whole chat, from the second prompt on', () => {
  assert.equal(nextOffered(CHAT), true);
  for (const change of [{ prompted: false }, { inRepo: false }, { remote: true }, { team: true }, { worker: true }, { agent: null }]) {
    assert.equal(nextOffered({ ...CHAT, ...change }), false, JSON.stringify(change));
  }
});

test('a new agent knows the conversation, unless only the prompt is picked or the agent can’t copy it', () => {
  assert.equal(knowsOf(null, true), KNOWS.conversation);
  assert.equal(knowsOf(KNOWS.prompt, true), KNOWS.prompt);
  assert.equal(knowsOf(KNOWS.conversation, false), KNOWS.prompt);
});

test('Claude Code and Codex can copy a conversation to another folder; the others start fresh', () => {
  assert.equal(agentKind('claude').fork('11112222-aaaa'), 'claude --resume 11112222-aaaa --fork-session');
  assert.equal(agentKind('codex').fork('11112222-aaaa'), 'codex fork -C . 11112222-aaaa');
  assert.equal(agentKind('copilot').fork, null);
  assert.equal(agentKind('opencode').fork, null);
});

test('every way After sending can be set has its row', () => {
  assert.deepEqual(AFTER_ROWS.map((/** @type {any} */ r) => r.value), [AFTER.stay, AFTER.keep, AFTER.go]);
  assert.equal(awayPlaceholder(KNOWS.conversation), 'Message a new agent that knows this chat');
  assert.equal(awayPlaceholder(KNOWS.prompt), 'Message a new agent');
  assert.equal(copyText(1), 'Copy 1 uncommitted file');
  assert.equal(copyText(3), 'Copy 3 uncommitted files');
  assert.equal(kindsText({ changed: 50, untracked: 47, conflicted: 1 }), '2 changed, 47 untracked, 1 in conflict');
  assert.equal(kindsText({ changed: 50, untracked: 50 }), '50 untracked');
  assert.equal(kindsText({ changed: 3, newFolders: 2 }), '1 changed, 2 new folders');
  assert.equal(kindsText({}), '');
  assert.equal(fromBranch(null), 'this commit');
});

test('how a sent prompt stands', () => {
  const at = { open: true, starting: false, failed: false, asks: false, state: 'working', merged: false };
  const is = (/** @type {object} */ change) => sentState({ ...at, ...change });
  assert.equal(is({}), SENT.working);
  assert.equal(is({ starting: true, state: null }), SENT.starting);
  assert.equal(is({ starting: true, state: null, asks: true }), SENT.needs, 'it asks whether the folder is trusted');
  assert.equal(is({ state: 'needs-input' }), SENT.needs);
  assert.equal(is({ state: 'done' }), SENT.done);
  assert.equal(is({ state: 'idle', failed: true }), SENT.failed);
  assert.equal(is({ state: 'done', merged: true }), SENT.merged);
  assert.equal(is({ merged: true }), SENT.working, 'it works on after a merge');
  assert.equal(is({ state: null }), SENT.stopped);
  assert.equal(is({ state: 'error' }), SENT.stopped);
  assert.equal(is({ open: false }), SENT.closed);
  assert.equal(is({ open: false, merged: true }), SENT.merged);
  assert.equal(sentText(SENT.merged, 'main'), 'Merged into main');
  assert.deepEqual([SENT.starting, SENT.working, SENT.needs, SENT.done, SENT.stopped, SENT.failed, SENT.closed].map(s => sentText(s, null)),
    ['Starting', 'Working', 'Needs you', 'Done', 'Stopped', 'Prompt not sent', 'Closed']);
});

test('a sent prompt’s line stands where it was sent, before the next line that shows', () => {
  const lines = [{ key: 'a', at: 10 }, { key: 'b' }, { key: 'c', at: 30 }, { key: 'd', at: 40 }];
  const places = (/** @type {number[]} */ sent, drawn = ['a', 'b', 'c', 'd']) => {
    const { before, end } = placesOf(lines, sent.map(at => ({ at })), (/** @type {string} */ key) => (drawn.includes(key) ? key : undefined));
    return [[...before].map(([key, all]) => [key, all.map((/** @type {any} */ s) => s.at)]), end.map((/** @type {any} */ s) => s.at)];
  };
  assert.deepEqual(places([20]), [[['c', [20]]], []]);
  assert.deepEqual(places([20, 25, 35, 50]), [[['c', [20, 25]], ['d', [35]]], [50]]);
  assert.deepEqual(places([20, 35], ['a', 'd']), [[['d', [20, 35]]], []], 'a line the view leaves out is passed by');
  assert.deepEqual(places([20], ['a']), [[], [20]]);
});

test('a new agent’s chat starts at its own prompt, not with the conversation it was given', () => {
  const lines = [{ key: 'old', at: 10 }, { key: 'old step' }, { key: 'mine', at: 30 }, { key: 'step' }];
  assert.deepEqual(ownLines(lines, 30).map((/** @type {any} */ l) => l.key), ['mine', 'step']);
  assert.deepEqual(ownLines(lines, 31), []);
  const from = { knows: KNOWS.conversation, at: 30 };
  assert.equal(ownChat(from, 's1', lines).length, 2);
  assert.equal(ownChat(from, 's2', lines).length, 4, 'another conversation resumed there shows whole');
  assert.equal(ownChat({ knows: KNOWS.prompt, at: 30 }, 's1', lines).length, 4);
});

test('the agent here is told of a merge, and the chat leaves that out', () => {
  assert.equal(withMergedNote('Go on', []), 'Go on');
  const told = withMergedNote('Go on\nwith it', [{ branch: 'agent/a', base: 'main', commits: 2 }, { branch: 'agent/b', base: 'main', commits: 1 }]);
  assert.match(told, /agent\/a into main \(2 commits\), agent\/b into main \(1 commit\)/);
  assert.equal(withoutMergedNote(told), 'Go on\nwith it');
  assert.equal(withoutMergedNote(`${told}\n\nThe note on tasks`), 'Go on\nwith it\n\nThe note on tasks');
  assert.equal(withoutMergedNote('Go on'), 'Go on');
});

test('a new agent comes under the chat that started it, in the list and in Focus', () => {
  const lead = { id: 'lead' };
  const child = { id: 'child', startedFrom: { parent: 'lead' }, agent: { state: 'needs-input' } };
  assert.deepEqual(families([lead, child], starterOf).map((/** @type {any} */ f) => [f.tab.id, f.workers.length]), [['lead', 1]]);
  assert.deepEqual(families([child], starterOf).map((/** @type {any} */ f) => f.tab.id), ['child'], 'its chat closed: a row of its own');
  assert.equal(starterOf(child), 'lead');
  assert.deepEqual(foldOf([child]), { count: 1, needsYou: true });
});
