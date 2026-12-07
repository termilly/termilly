// Tests for Activity's short lines on a run's page (src/Termilly.Desktop/wwwroot/js/teamactivitylines.js): one per
// message the host writes (src/Termilly.App/Teams/TeamEngine*.cs), long ones behind Show.
// Run with: node --test tests/js/teamactivitylines.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { shortActivityHtml, newestActivityHtml, toggleActivityLine, FIRST_LINE_MAX } = await import('../../src/Termilly.Desktop/wwwroot/js/teamactivitylines.js');

const AT = '2026-12-03T11:00:00Z';
const members = [
  { id: 'orc', role: 'orchestrator', name: 'Orchestrator' },
  { id: 'b1', role: 'builder', name: 'Builder 1' },
  { id: 'rev', role: 'reviewer', name: 'Reviewer' },
];
/** @param {string} from @param {string} to @param {string} kind @param {string} text */
const msg = (from, to, kind, text) => ({ from, to, kind, text, at: AT });
/** @param {any[]} messages @param {object} [more] */
const runOf = (messages, more = {}) => /** @type {any} */ ({ id: 'r', members, messages, tasks: [], ...more });
/** What a line reads as, tags and time left out. @param {string} html */
const words = html => html.replace(/<time>.*?<\/time>/g, '').replace(/<[^>]+>/g, '').trim();
/** @param {string} from @param {string} to @param {string} kind @param {string} text */
const read = (from, to, kind, text) => words(shortActivityHtml(runOf([msg(from, to, kind, text)])));

test('each message the host writes reads as one short line', () => {
  /** @type {[string, string, string, string, string][]} */
  const cases = [
    ['you', 'orc', 'task', 'The goal\nwith more', 'You gave the goal Show'],
    ['termilly', 'b1', 'task', '#1 Pin the tests', 'Builder 1 started #1 Pin the tests'],
    ['orc', 'you', 'report', 'Plan: 9 tasks', 'Orchestrator sent the plan: 9 tasks'],
    ['orc', 'you', 'report', 'Plan: 1 tasks', 'Orchestrator sent the plan: 1 task'],
    ['you', 'orc', 'answer', 'Plan approved', 'You approved the plan'],
    ['you', 'orc', 'answer', 'Plan approved. Where? Here', 'You approved the plan: Where? Here'],
    ['you', 'orc', 'note', 'Split task 2', 'You wrote about the plan: Split task 2'],
    ['b1', 'orc', 'report', '#3 done, abc1234', 'Builder 1 reported #3'],
    ['b1', 'orc', 'report', '#3 failed: no network', 'Builder 1 failed #3: no network'],
    ['b1', 'orc', 'question', '#3: Which port?', 'Builder 1 asked about #3: Which port?'],
    ['orc', 'you', 'question', '#3: Which port?', 'Orchestrator passed you a question on #3: Which port?'],
    ['orc', 'b1', 'answer', '#3: 8080', 'Orchestrator answered #3: 8080'],
    ['you', 'b1', 'answer', '#3: The second one', 'You answered #3: The second one'],
    ['b1', 'rev', 'note', 'Look at the css', 'Builder 1 to Reviewer: Look at the css'],
    ['orc', 'you', 'report', 'All is in.', 'Orchestrator summed up the run: All is in.'],
    ['termilly', 'rev', 'review', 'Review #3', 'Reviewer started reviewing #3'],
    ['rev', 'b1', 'review', '#3 approved', 'Reviewer approved #3'],
    ['rev', 'b1', 'sendback', '#3: a slash breaks it', 'Reviewer sent #3 back: a slash breaks it'],
    ['you', 'b1', 'sendback', '#3: wrong colour', 'You sent #3 back: wrong colour'],
    ['termilly', 'b1', 'sendback', '#3: the check failed', 'Termilly sent #3 back: the check failed'],
    ['termilly', 'you', 'sendback', '#3: it conflicts', 'Termilly couldn&#39;t accept #3: it conflicts'],
    ['you', 'b1', 'landed', '#3 accepted', 'You accepted #3'],
    ['termilly', 'b1', 'landed', '#3 accepted by itself', 'Termilly accepted #3 by itself'],
    ['you', 'termilly', 'note', '#3 taken back out of the team branch', 'You took #3 back out of the team branch'],
    ['termilly', 'you', 'note', "D:\\wt\\x is kept: it has files that aren't committed. Remove it once you've looked.", 'Termilly kept a task&#39;s folder with uncommitted files Show'],
  ];
  for (const [from, to, kind, text, line] of cases) assert.equal(read(from, to, kind, text), line, `${kind}: ${text}`);
});

test('a text not recognised shows its first line after who said it', () => {
  assert.equal(read('termilly', 'you', 'note', 'Something new'), 'Termilly: Something new');
  assert.equal(read('b1', 'you', 'unheard', 'First\nSecond'), 'Builder 1: First Show');
});

test('a long message shows its first line and Show; opened, all of it and Hide, kept over redraws', () => {
  const first = 'x'.repeat(FIRST_LINE_MAX + 30);
  const run = runOf([msg('rev', 'b1', 'sendback', `#3: ${first}\n<second>`)], { id: 'long' });
  const closed = shortActivityHtml(run);
  assert.match(closed, />Show<\/button>/);
  assert.ok(closed.includes(`${'x'.repeat(FIRST_LINE_MAX)}…`) && !closed.includes(first) && !closed.includes('second'));

  const key = /data-key="([^"]+)"/.exec(closed)?.[1] ?? '';
  toggleActivityLine('long', key);
  const open = shortActivityHtml(run);
  assert.match(open, />Hide<\/button>/);
  assert.ok(open.includes(`<span class="tm-act-full">${first}\n&lt;second&gt;</span>`));
  assert.equal(shortActivityHtml(run), open);
  assert.doesNotMatch(shortActivityHtml({ ...run, id: 'other' }), /second/);

  toggleActivityLine('long', key);
  assert.equal(shortActivityHtml(run), closed);
});

test('the newest event is one line without buttons', () => {
  assert.equal(newestActivityHtml(runOf([])), '');
  const line = newestActivityHtml(runOf([msg('b1', 'orc', 'report', '#1 done, a'), msg('you', 'orc', 'task', 'The goal')]));
  assert.equal(words(line), 'You gave the goal');
  assert.match(line, /<time>/);
  assert.doesNotMatch(line, /<button/);
});

test('nothing said yet', () => assert.match(shortActivityHtml(runOf([])), /Nothing yet/));

test('a task accepted by itself keeps its changes and Undo', () => {
  const message = { ...msg('termilly', 'b1', 'landed', '#1 accepted by itself'), task: 1 };
  const tasks = [{ number: 1, state: 'landed', acceptedByItself: true, merge: 'abc', after: [], approvedBy: [] }];
  const run = runOf([message], { state: 'running', tasks, accepted: [1], inbox: [] });
  const html = shortActivityHtml(run);
  assert.match(html, /tm-act-links/);
  assert.match(html, />Undo<\/button>/);
  assert.doesNotMatch(newestActivityHtml(run), /<button/);
});

test('every message the run keeps has its line, more than sixty too', () => {
  const messages = Array.from({ length: 200 }, (_, i) => msg('termilly', 'b1', 'task', `#${i + 1} Task`));
  const html = shortActivityHtml(runOf(messages));
  assert.equal(html.match(/class="tm-act"/g)?.length, 200);
  assert.ok(html.includes('#1</span> Task'));
});

test('a long task title is cut with Show, open and in the folded line', () => {
  const title = `${'t'.repeat(FIRST_LINE_MAX + 20)}\nsecond`;
  const run = runOf([msg('termilly', 'b1', 'task', `#1 ${title}`)], { id: 'title' });
  const closed = shortActivityHtml(run);
  assert.equal(words(closed), `Builder 1 started #1 ${'t'.repeat(FIRST_LINE_MAX)}… Show`);
  assert.equal(words(newestActivityHtml(run)), `Builder 1 started #1 ${'t'.repeat(FIRST_LINE_MAX)}…`);
  toggleActivityLine('title', /data-key="([^"]+)"/.exec(closed)?.[1] ?? '');
  const open = shortActivityHtml(run);
  assert.ok(open.includes(`<span class="tm-act-full">${title}</span>`));
  assert.ok(open.includes('>Hide</button>'));
});

test('messages said in the same instant open one at a time, the very same one twice too', () => {
  for (const [id, second] of [['twins', 'b\nmore'], ['same', 'a\nmore']]) {
    const run = runOf([msg('b1', 'rev', 'note', 'a\nmore'), msg('b1', 'rev', 'note', second)], { id });
    const keys = [...shortActivityHtml(run).matchAll(/data-key="([^"]+)"/g)].map(x => x[1]);
    assert.equal(new Set(keys).size, 2);
    toggleActivityLine(id, keys[0]);
    for (const html of [shortActivityHtml(run), shortActivityHtml(run)]) {
      assert.deepEqual([...html.matchAll(/>(Show|Hide)</g)].map(x => x[1]), ['Hide', 'Show']);
    }
  }
});

test("the Orchestrator's summing up stays its own words, whatever they look like", () => {
  for (const text of ['#3 done, abc1234', '#3 failed: no']) {
    assert.equal(read('orc', 'you', 'report', text), `Orchestrator summed up the run: ${text}`);
  }
  assert.equal(read('b1', 'orc', 'report', 'Plan: 3 tasks'), 'Builder 1: Plan: 3 tasks');
});

test('only a note to Termilly takes a task back out; the same words to the Orchestrator are about the plan', () => {
  const text = '#3 taken back out of the team branch';
  assert.equal(read('you', 'termilly', 'note', text), 'You took #3 back out of the team branch');
  assert.equal(read('you', 'orc', 'note', text), `You wrote about the plan: ${text}`);
});

test('an opened message stays open when an identical older one is dropped for a newer event', () => {
  const twin = msg('b1', 'rev', 'note', 'a\nmore');
  const run = runOf([twin, { ...twin }], { id: 'dropped' });
  const keys = [...shortActivityHtml(run).matchAll(/data-key="([^"]+)"/g)].map(x => x[1]);
  toggleActivityLine('dropped', keys[1]);
  const later = { ...run, messages: [{ ...twin }, msg('b1', 'rev', 'note', 'next')] };
  assert.match(shortActivityHtml(later), />Hide</);
});

test('an opened message stays open when a twin, or a text that looks alike to a hash, is added', () => {
  for (const [id, first, added] of [['appended', 'a\nmore', 'a\nmore'], ['collision', 'Aa\nmore', 'BB\nmore']]) {
    const run = runOf([msg('b1', 'rev', 'note', first)], { id });
    toggleActivityLine(id, /data-key="([^"]+)"/.exec(shortActivityHtml(run))?.[1] ?? '');
    const later = { ...run, messages: [msg('b1', 'rev', 'note', first), msg('b1', 'rev', 'note', added)] };
    assert.deepEqual([...shortActivityHtml(later).matchAll(/>(Show|Hide)</g)].map(x => x[1]), ['Hide', 'Show'], id);
  }
});

test('an unknown kind named like an inherited property is still just unknown', () => {
  for (const kind of ['toString', '__proto__', 'constructor']) {
    assert.equal(read('b1', 'you', kind, 'First\nSecond'), 'Builder 1: First Show', kind);
  }
});
