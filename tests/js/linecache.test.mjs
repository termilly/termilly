// Tests for keeping the Chat lines' HTML between draws (src/Termilly.Desktop/wwwroot/js/linecache.js and
// compactlines.js): drawn with what was kept, the feed is the same as drawn anew, whatever changed in between.
// Run with: node --test tests/js/linecache.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { linesHtml, linesParts } = await import('../../src/Termilly.Desktop/wwwroot/js/compactlines.js');
const { lineCache } = await import('../../src/Termilly.Desktop/wwwroot/js/linecache.js');

const base = { failed: false, done: true };
const tool = (key, verb, text, extra = {}) => ({ ...base, key, kind: 'tool', verb, text, detail: '3 lines', ...extra });
const prompt = (key, text) => ({ ...base, key, kind: 'prompt', text, at: 1000 });
const reply = (key, text, extra = {}) => ({ ...base, key, kind: 'reply', text, at: 2000, ...extra });
const output = Array.from({ length: 9 }, (_, i) => `row ${i}`).join('\n');
const session = [
  prompt('p1', 'fix a.cs'), reply('r1', 'Looking at `a.cs`'), tool('t1', 'Read', 'a.cs'), tool('t2', 'Read', 'b.cs'),
  tool('t3', 'Run', 'npm test', { step: { output, took: '2s' } }), tool('t4', 'Edit', 'a.cs', { detail: '+2 -1' }),
  reply('r2', 'Done', { final: true }), { ...base, key: 'e1', kind: 'end', text: '', detail: '5s' },
  prompt('p2', 'again'), tool('t5', 'Run', 'sleep', { done: false, step: { startedAt: 5 } }),
];
const join = parts => parts.map(p => p.html).join('');

test('a line that stays the same isn\'t made again, also Reads folded into one', () => {
  const cache = lineCache();
  let asked = 0;
  const from = ['x'];
  for (const line of [{ ...session[2], more: 1 }, { ...session[2], more: 1 }]) {
    cache.html(line, from, () => { asked++; return 'html'; });
    cache.drawn();
  }
  assert.equal(asked, 1);
  cache.html({ ...session[2], more: 2 }, from, () => { asked++; return 'html'; });
  cache.drawn();
  assert.equal(asked, 2);
});

test('whatever changes between two draws, the kept lines draw as anew', () => {
  const none = { paths: () => [], plainClick: false };
  const paths = { paths: line => (line.text === 'a.cs' ? [{ start: 0, end: 4, text: 'a.cs' }] : []), plainClick: false };
  const how = { amount: 'detailed', style: 'margin', live: true };
  const withMore = [...session, tool('t6', 'Read', 'c.cs'), prompt('p3', 'more')];
  const changed = session.map(line => (line.key === 't5' ? { ...line, done: true, failed: true, detail: 'exit 1' } : line));
  const toggled = new Map();
  /** @type {[any[], any, any, (() => void)?][]} */
  const draws = [
    [session, none, how], [session, paths, how], [session, { ...paths, plainClick: true }, how],
    [session, paths, { ...how, live: false }], [changed, paths, how], [withMore, paths, how], [withMore.slice(1), paths, how],
    [session, paths, { ...how, toggled }, () => toggled.set('step:t3', false)],
    [session, paths, { ...how, toggled }, () => toggled.set('step:t3', true).set('output:t3', true)],
    ...['minimal', 'compact', 'custom'].map(amount => /** @type {[any[], any, any]} */ ([session, paths, { ...how, amount }])),
    [session, paths, { ...how, amount: 'custom', picks: { under: 'everything', time: false, words: true, thinking: true, end: true } }],
    ...['thread', 'chapters', 'terminals'].map(style => /** @type {[any[], any, any]} */ ([session, paths, { ...how, style }])),
    [session, paths, { ...how, style: 'chapters', toggled }, () => toggled.set('chapter:r1', true)],
  ];
  const cache = lineCache();
  for (const [lines, links, as, before] of draws) {
    before?.();
    assert.equal(join(linesParts(lines, links, as, cache)), linesHtml(lines, links, as), JSON.stringify(as));
  }
});

test('a time follows the computer\'s time zone when it changes, also to one with the same offset then', () => {
  const was = process.env.TZ;
  const cache = lineCache();
  const at = month => [{ ...prompt('z', 'hi'), at: Date.UTC(2026, month, 15, 12) }];
  const none = { paths: () => [], plainClick: false };
  const shown = lines => /data-time="(\d+)/.exec(join(linesParts(lines, none, {}, cache)))?.[1];
  try {
    process.env.TZ = 'America/New_York';
    assert.equal(Number(shown(at(0))), 7);
    const july = at(6);
    assert.equal(Number(shown(july)), 8);
    process.env.TZ = 'America/Lima';
    assert.equal(Number(shown(july)), 7);
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});
