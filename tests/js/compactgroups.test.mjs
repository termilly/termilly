// @ts-check
// Tests for the Chat view's steps in groups (src/Termilly.Desktop/wwwroot/js/compactgroups.js, compactlines.js): what a
// group says, which steps stand on their own, and what stays open while the agent goes on.
// Run with: node --test tests/js/compactgroups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { linesParts, linesHtml } = await import(`${js}compactlines.js`);
const { sentence, isGrouped, groupKey, setToggle } = await import(`${js}compactgroups.js`);
const { lineCache } = await import(`${js}linecache.js`);
const { SETTING_VALUES, COMPACT_KIND, COMPACT_VERB: V } = await import(`${js}constants.js`);
const { default: AGENTS } = await import(`${js}settings/appearanceagents.js`);
const { CHAT_TAB } = await import(`${js}themepickerchat.js`);
const { stepGroups: GROUPS, agentStyle: STYLE, agentView: VIEW } = SETTING_VALUES;

const step = (/** @type {string} */ key, /** @type {string} */ verb, /** @type {string} */ text, more = {}) => ({ key, kind: COMPACT_KIND.tool, verb, text, detail: '', done: true, failed: false, ...more });
const words = (/** @type {string} */ key, final = false) => ({ key, kind: COMPACT_KIND.reply, text: `words ${key}`, final });
const thinking = (/** @type {string} */ key) => ({ key, kind: COMPACT_KIND.thinking, text: `thinking ${key}` });
const prompt = { key: 'p', kind: COMPACT_KIND.prompt, text: 'Fix it' };
const TURN = [
  prompt, words('w1'), step('r1', V.read, 'src/a.js'), thinking('t1'), step('r2', V.read, 'src/b.js'), step('s1', V.search, '"x" in src'),
  words('w2'), step('e1', V.edit, 'src/a.js', { detail: '+4 -1' }), step('x1', V.test, 'npm test', { failed: true, detail: 'exit 1' }), words('a', true),
];
const drawn = (/** @type {string} */ groups, lines = TURN, how = {}) => linesParts(lines, undefined, { amount: VIEW.full, groups, ...how });
const keys = (/** @type {any[]} */ parts) => parts.map(p => p.key);
const htmlOf = (/** @type {any[]} */ parts, /** @type {string} */ key) => parts.find(p => p.key === key)?.html ?? '';

test('what steps came to reads as a sentence', () => {
  assert.equal(sentence([step('1', V.read, 'a'), step('2', V.read, 'b'), step('3', V.read, 'a'), step('4', V.search, 'x')]), 'Read 2 files and searched once');
  assert.equal(sentence([step('1', V.edit, 'a'), step('2', V.write, 'b'), step('3', V.run, 'x'), step('4', V.list, 'y'), step('5', V.search, 'y')]), 'Changed 2 files, ran 1 command and searched 2 times');
  assert.equal(sentence([step('1', V.mcp, 'termilly: list_tasks')]), 'Used Termilly');
  assert.equal(sentence([step('1', V.mcp, 'termilly: list_tasks'), step('2', V.mcp, 'github: search')]), 'Used 2 MCP servers');
  assert.equal(sentence([step('1', V.plan, 'to do list'), step('2', V.agent, 'Look'), step('3', V.ask, 'Which?')]), 'Updated its plan, started 1 agent and used 1 tool');
});

test('between the words: each run of steps is one row, what the agent says stays, and closed steps aren\'t drawn', () => {
  const parts = drawn(GROUPS.between);
  assert.deepEqual(keys(parts), ['p', 'w1', 'group:r1', 'w2', 'group:e1', 'a']);
  assert.match(htmlOf(parts, 'group:e1'), /aria-expanded="false".*Changed 1 file and ran 1 command.*1 failed.*\+4.*-1/);
});

test('an open group has its steps and the thinking among them after its row', () => {
  const parts = drawn(GROUPS.between, TURN, { toggled: new Map([['group:r1', true]]) });
  assert.deepEqual(keys(parts), ['p', 'w1', 'group:r1', 'r1', 't1', 'r2', 's1', 'w2', 'group:e1', 'a']);
  assert.match(htmlOf(parts, 'r2'), /data-in="group:r1".*cv-act-verb">Read<.*src\/b\.js/);
});

test('a step alone needs no group', () => {
  assert.deepEqual(keys(drawn(GROUPS.between, [prompt, step('r1', V.read, 'a'), words('a', true)])), ['p', 'r1', 'a']);
});

test('the running step stands on its own, and joins its group under the same key', () => {
  const first = [prompt, step('r1', V.read, 'a'), step('r2', V.read, 'b')], running = step('r3', V.read, 'c', { done: false });
  assert.deepEqual(keys(drawn(GROUPS.between, [...first, running], { live: true })), ['p', 'group:r1', 'r3']);
  assert.deepEqual(keys(drawn(GROUPS.between, [...first, { ...running, done: true }], { live: true })), ['p', 'group:r1']);
  assert.deepEqual(keys(drawn(GROUPS.between, [...first, thinking('now')], { live: true })), ['p', 'group:r1', 'now']);
});

test('by kind: a row per kind before the answer, with the names, and the words on the way over them', () => {
  const parts = drawn(GROUPS.kinds);
  assert.deepEqual(keys(parts), ['p', 'w1', 't1', 'w2', 'group:p:read', 'group:p:search', 'group:p:edit', 'group:p:run', 'a']);
  assert.match(htmlOf(parts, 'group:p:read'), /Read 2 files<\/span><span class="cv-group-says">a\.js, b\.js</);
  assert.deepEqual(keys(drawn(GROUPS.kinds, TURN, { toggled: new Map([['group:p:read', true]]) })).slice(4, 7), ['group:p:read', 'r1', 'r2']);
});

test('counts: one row, the steps of the kind picked under it, and the running step on its own', () => {
  const lines = [...TURN.slice(0, -1), step('x2', V.run, 'make', { done: false })];
  const parts = drawn(GROUPS.counts, lines, { live: true, toggled: new Map([['group:p:count:read', true]]) });
  assert.deepEqual(keys(parts), ['p', 'w1', 't1', 'w2', 'group:p', 'r1', 'r2', 'x2']);
  assert.equal(htmlOf(parts, 'group:p').split('class="cv-chip"').length - 1, 4);
  assert.deepEqual(keys(drawn(GROUPS.counts, [prompt, step('x', V.run, 'make', { done: false })], { live: true })), ['p', 'x']);
});

test('rows left open by kind open no counts', () => {
  const toggled = new Map([['group:p:read', true], ['group:p:edit', true]]);
  assert.ok(!drawn(GROUPS.counts, TURN, { toggled }).some((/** @type {any} */ part) => part.html.includes('data-in=')));
});

test('a step without a result is in no group and no total, but on its own under them, live or stopped', () => {
  const lines = [prompt, step('e1', V.edit, 'a.js', { detail: '+3 -1' }), step('r1', V.read, 'c.js'), step('e2', V.edit, 'b.js', { done: false }), words('w')];
  for (const live of [true, false]) {
    for (const [groups, group] of [[GROUPS.between, 'group:e1'], [GROUPS.kinds, 'group:p:edit'], [GROUPS.counts, 'group:p']]) {
      const parts = drawn(groups, lines, { live });
      assert.match(htmlOf(parts, group), /Changed 1 file.*\+3/, `${groups} ${live}`);
      assert.equal(keys(parts).at(-2), 'e2', `${groups} ${live}`);
      assert.match(htmlOf(parts, 'e2'), /cv-act running/);
      assert.ok(!htmlOf(parts, group).includes('b.js'));
    }
  }
});

test('with nothing finished yet there is no row, only the step', () => {
  const lines = [prompt, step('e', V.edit, 'a.js', { done: false })];
  for (const groups of GROUPS.all) assert.deepEqual(keys(drawn(groups, lines, { live: true })), ['p', 'e'], groups);
});

test('one count is open in a turn, also when the other is not drawn; rows and other turns keep theirs', () => {
  const toggled = new Map([['group:p:count:edit', true], ['group:q:count:edit', true], ['group:p:edit', true], ['step:e1', true]]);
  setToggle(toggled, 'group:p:count:read', true);
  assert.deepEqual([...toggled].filter(([, open]) => open).map(([key]) => key), ['group:q:count:edit', 'group:p:edit', 'step:e1', 'group:p:count:read']);
  setToggle(toggled, 'group:p:count:read', false);
  assert.equal(toggled.get('group:p:count:read'), false);
  setToggle(toggled, 'group:p:run', true);
  assert.equal(toggled.get('group:p:edit'), true);
});

test('a file that only failed is not one that was read or changed, and the failure shows', () => {
  const failed = step('e', V.edit, 'a.js', { failed: true });
  assert.equal(sentence([failed, step('r', V.read, 'b.js')]), 'Tried to change 1 file and read 1 file');
  assert.equal(sentence([failed, step('e2', V.edit, 'b.js'), step('e3', V.edit, 'c.js')]), 'Changed 2 files');
  assert.equal(sentence([failed, step('e2', V.edit, 'a.js')]), 'Changed 1 file');
  assert.equal(sentence([step('x', V.run, 'make', { failed: true })]), 'Ran 1 command');
  const lines = [prompt, failed, step('r', V.read, 'b.js')];
  for (const [groups, key] of [[GROUPS.between, 'group:e'], [GROUPS.kinds, 'group:p:edit'], [GROUPS.counts, 'group:p']]) assert.match(htmlOf(drawn(groups, lines), key), /Tried to change 1 file.*1 failed/, groups);
});

test('by kind: a file that only failed is not among the names, unless none worked', () => {
  const failed = step('e', V.edit, 'src/failed.cs', { failed: true });
  const row = (/** @type {any[]} */ ...steps) => htmlOf(drawn(GROUPS.kinds, [prompt, ...steps]), 'group:p:edit');
  const ok = step('e2', V.edit, 'src/ok.cs');
  const mixed = row(failed, ok);
  assert.match(mixed, /title="Changed 1 file: ok\.cs".*cv-group-says">ok\.cs<.*1 failed/);
  assert.doesNotMatch(mixed, /failed\.cs/);
  const open = drawn(GROUPS.kinds, [prompt, failed, ok], { toggled: new Map([['group:p:edit', true]]) });
  assert.match(htmlOf(open, 'e'), /data-in="group:p:edit".*failed\.cs/);
  assert.match(htmlOf(open, 'e2'), /data-in="group:p:edit".*ok\.cs/);
  assert.match(row(failed), /Tried to change 1 file: failed\.cs/);
});

test('what\'s under a step is there once its group is open', () => {
  const lines = [prompt, step('x1', V.run, 'make', { step: { output: 'built' } }), step('x2', V.run, 'make it')];
  for (const [groups, group] of [[GROUPS.between, 'group:x1'], [GROUPS.kinds, 'group:p:run'], [GROUPS.counts, 'group:p:count:run']]) {
    const html = linesHtml(lines, undefined, { amount: VIEW.detailed, groups, toggled: new Map([[group, true], ['step:x1', true]]) });
    assert.match(html, /cv-under.*built/s, groups);
  }
});

test('every style draws the groups, chapters fold themselves, and Workflow numbers a step', () => {
  for (const style of STYLE.all) {
    for (const groups of GROUPS.all) {
      const html = linesHtml(TURN, undefined, { amount: VIEW.full, groups, style, openAll: true });
      assert.equal(html.includes('cv-act'), !(style === STYLE.chapters && groups === GROUPS.between), `${style} ${groups}`);
      for (const text of ['src/b.js', 'npm test', 'words w2']) assert.ok(html.includes(text), `${style} ${groups} ${text}`);
    }
  }
  assert.equal(isGrouped({ style: STYLE.chapters, groups: GROUPS.between }), false);
  assert.match(htmlOf(drawn(GROUPS.between, TURN, { openAll: true, style: STYLE.workflow }), 's1'), /cv-act-icon" data-order="3"/);
});

test('without the setting, and in Minimal, the lines are as they were', () => {
  assert.match(linesHtml(TURN, undefined, { amount: VIEW.full }), /cv-tool/);
  assert.deepEqual(keys(drawn(GROUPS.kinds, TURN, { amount: VIEW.minimal })), ['p', 'a']);
});

test('a line drawn before in another grouping is drawn anew', () => {
  const made = lineCache(), how = { amount: VIEW.full, openAll: true };
  linesParts(TURN, undefined, how, made);
  assert.match(htmlOf(linesParts(TURN, undefined, { ...how, groups: GROUPS.between }, made), 'r1'), /cv-act/);
});

test('a group\'s key is its first step\'s', () => assert.equal(groupKey('r1'), 'group:r1'));

test('Settings and the Appearance picker offer every grouping', () => {
  for (const html of [AGENTS.html(), typeof CHAT_TAB.html === 'function' ? CHAT_TAB.html() : CHAT_TAB.html]) {
    const choice = html.split('data-setting="agents.stepGroups"')[1].split('</button></span>')[0];
    assert.deepEqual([...choice.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...GROUPS.all]);
  }
});
