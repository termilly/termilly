// Tests for a To do task's links, its files' names and its history (js/todotext.js, todofilenames.js, todohistory.js).
// Run with: node --test tests/js/todotext.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { taskLinks, linkedHtml } = await import(`${js}todotext.js`);
const { pastedName, isLongPaste, withMentions, withoutMention, titleOfFile, titleOfOutput, isPicture, lineCount } = await import(`${js}todofilenames.js`);
const { statusEvent, historyLines, whenWords, withEvent, MAX_EVENTS } = await import(`${js}todohistory.js`);

const found = (text, known) => taskLinks(text, known).map(l => [l.kind, l.text]);
const span = (text, word) => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length, text: word });

test('addresses, real paths and the task’s own files are links, in the text’s order', () => {
  const text = 'See [a.png] and src/x.js:12,\nthen https://a.b/c.';
  assert.deepEqual(found(text, { names: ['a.png'], paths: [span(text, 'src/x.js:12')] }),
    [['file', 'a.png'], ['path', 'src/x.js:12'], ['web', 'https://a.b/c']]);
});

test('brackets that name no file of the task are only text', () => {
  assert.deepEqual(found('[other.png] and [ ] a step', { names: ['a.png'] }), []);
});

test('a path inside an address or a mention is part of it', () => {
  const text = 'https://a.b/src/x.js [src-x.js]';
  assert.deepEqual(found(text, { names: ['src-x.js'], paths: [span(text, 'src/x.js')] }), [['web', 'https://a.b/src/x.js'], ['file', 'src-x.js']]);
});

test('the text around links is escaped, and so is a link', () => {
  const html = linkedHtml('<b> https://a.b/?x="1&y');
  assert.ok(html.startsWith('&lt;b&gt; <a '));
  assert.doesNotMatch(html, /<b>/);
  assert.equal(linkedHtml('a < b'), 'a &lt; b');
});

test('a copied picture gets a name that says something', () => {
  assert.equal(pastedName('image.png'), 'screenshot.png');
  assert.equal(pastedName('my image.png'), 'my image.png');
});

test('only a paste of more than twenty lines becomes a file', () => {
  assert.equal(isLongPaste(Array(20).fill('x').join('\n')), false);
  assert.equal(isLongPaste(`${Array(20).fill('x').join('\n')}\n`), false, 'the last line’s end isn’t a line');
  assert.equal(isLongPaste(Array(21).fill('x').join('\n')), true);
  assert.equal(lineCount('a\nb\n'), 2);
});

test('a mention goes where the caret is, with a space where words touch it', () => {
  assert.deepEqual(withMentions('see now', 3, 3, ['a.png']), { text: 'see [a.png] now', caret: 11 });
  assert.deepEqual(withMentions('', 0, 0, ['a.png', 'b.txt']), { text: '[a.png] [b.txt]', caret: 15 });
  assert.deepEqual(withMentions('ab', 1, 1, ['x']), { text: 'a [x] b', caret: 6 });
  assert.equal(withMentions('one two', 4, 7, ['x']).text, 'one [x]', 'what was selected is replaced');
});

test('a removed file’s mentions stay as words', () => {
  assert.equal(withoutMention('[a.png] and [a.png], [b.png]', 'a.png'), 'a.png and a.png, [b.png]');
  assert.equal(withoutMention(undefined, 'a.png'), undefined);
});

test('a task made from a file or from output gets its title from it', () => {
  assert.equal(titleOfFile('error.log'), 'error');
  assert.equal(titleOfFile('.env'), '.env');
  assert.equal(titleOfOutput('\n  ----\n✖ saves a narrow window\'s size\n  tests/js/layout.test.mjs:42'), "saves a narrow window's size");
  assert.equal(titleOfOutput('$ npm test'), 'npm test');
  assert.equal(titleOfOutput('/usr/bin/x: not found'), '/usr/bin/x: not found');
  assert.equal(titleOfOutput('x'.repeat(500)).length, 120);
  assert.equal(titleOfOutput(' \n--'), '');
});

test('pictures are told from other files by their names', () => {
  assert.deepEqual(['a.PNG', 'a.jpeg', 'a.svg', 'png'].map(isPicture), [true, true, false, false]);
});

const task = (more = {}) => ({ id: 'a', text: 'T', created: 1, ...more });

test('history tells an agent’s start and finish from a status picked by hand', () => {
  assert.deepEqual(statusEvent(task(), 'progress', { agent: 'Claude Code', at: 5 }), { at: 5, what: 'started', by: 'Claude Code' });
  assert.deepEqual(statusEvent(task({ status: 'progress' }), 'review', { finishedBy: 'claude in t', at: 5 }), { at: 5, what: 'finished', by: 'claude in t' });
  assert.equal(statusEvent(task({ status: 'review' }), 'done', { at: 5 })?.what, 'accepted');
  assert.equal(statusEvent(task(), 'done', { at: 5 })?.what, 'done');
  assert.equal(statusEvent(task(), 'progress', { at: 5 })?.what, 'progress');
});

test('history has nothing for a status that stays, and Undo of Accept isn’t a finish', () => {
  assert.equal(statusEvent(task({ status: 'progress' }), 'progress', { agent: 'Claude Code', at: 5 }), null);
  assert.equal(statusEvent(task({ done: true }), 'review', { finishedBy: 'claude in t', at: 5 })?.what, 'review');
});

test('history reads newest first and ends with how the task came to be', () => {
  const history = [{ at: 2, what: 'attached', name: 'a.png' }, { at: 3, what: 'finished', by: 'claude in t' }];
  assert.deepEqual(historyLines(task({ history })).map(l => l.text), ['claude in t finished', 'You attached a.png', 'Added']);
  assert.deepEqual(historyLines(task({ history: [{ at: 1, what: 'made', name: 'termilly 2' }] })).map(l => l.text), ['Made from output in termilly 2']);
  assert.deepEqual(historyLines(task({ history: [{ at: 1, what: 'from a newer version' }] })).map(l => l.text), ['Added']);
});

test('a task keeps only its newest events', () => {
  let history;
  for (let at = 0; at < MAX_EVENTS + 5; at++) history = withEvent(history, { at, what: 'open' });
  assert.equal(history.length, MAX_EVENTS);
  assert.equal(history.at(-1).at, MAX_EVENTS + 4);
});

test('when something happened: the time today, else the day', () => {
  const now = new Date(2026, 11, 7, 15, 0).getTime();
  assert.equal(whenWords(new Date(2026, 11, 7, 14, 2).getTime(), now), 'Today 14:02');
  assert.equal(whenWords(new Date(2026, 11, 6, 23, 59).getTime(), now), 'Yesterday');
  assert.match(whenWords(new Date(2026, 11, 3).getTime(), now), /3/);
  assert.match(whenWords(new Date(2025, 11, 3).getTime(), now), /2025/);
});
