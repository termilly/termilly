// Tests for what a worker told its starter, as the chat draws it (src/Termilly.Desktop/wwwroot/js/workersaid.js): a
// balloon that says who responded, with one line of what it said and the rest on a click.
// Run with: node --test tests/js/workersaid.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const js = '../../src/Termilly.Desktop/wwwroot/js';
const { reportLine, askLine, stoppedLine, routeLine, openNotesLine } = await import(`${js}/workerrules.js`);
const { workersSaid } = await import(`${js}/workersaid.js`);
const { linesHtml } = await import(`${js}/compactlines.js`);

const w = { agentName: 'Codex', job: 'Chat map (mockup), terminal look', pane: 't12' };
const prompt = (/** @type {string} */ text) => ({ key: 'p1', kind: 'prompt', text, failed: false, done: true });
const only = (/** @type {string} */ text) => workersSaid(text)?.[0];

test('a report is read back as who, its job and its words', () => {
  const said = only(reportLine(w, 'Made the page.\nNo commits.'));
  assert.deepEqual({ agent: said?.agent, job: said?.job, how: said?.how, reviewed: said?.reviewed, words: said?.words },
    { agent: 'Codex', job: w.job, how: 'reports', reviewed: '', words: 'Made the page. No commits.' });
});

test('what its review found stands apart, brackets in the notes and all', () => {
  const notes = openNotesLine('Claude', { count: 2, text: 'retry(2): never stops.\nfoo(): unused' });
  const said = only(reportLine(w, 'Fixed (mostly): see retry.js', notes));
  assert.equal(said?.reviewed, notes);
  assert.equal(said?.words, 'Fixed (mostly): see retry.js');
});

test('a question leaves out how the agent answers it, and a stop has no words', () => {
  assert.equal(only(askLine(w, 'Tests too?'))?.words, 'Tests too?');
  assert.equal(only(stoppedLine(w))?.words, '');
});

test('the words start where the line has them, for its links', () => {
  const text = reportLine(w, 'See src/a.js');
  const said = only(text);
  assert.equal(text.slice(said?.at), 'See src/a.js');
});

test('two that came as one prompt are two; with the user’s own words, none', () => {
  const two = `${reportLine(w, 'One')}\n${reportLine({ ...w, agentName: 'Claude' }, 'Two')}`;
  const said = workersSaid(two);
  assert.deepEqual(said?.map(s => [s.agent, s.words]), [['Codex', 'One'], ['Claude', 'Two']]);
  assert.equal(two.slice(said?.[1].at), 'Two');
  assert.equal(workersSaid(`${reportLine(w, 'One')}\nand fix it`), null);
  assert.equal(workersSaid('Your worker Codex reports: x'), null);
  assert.equal(workersSaid(routeLine(w, 'Merge', 'b')), null);
});

test('the chat shows a report as a balloon: closed one line, open all of it', () => {
  const line = prompt(reportLine(w, `Made **the** page. ${'word '.repeat(200)}the end <b>`));
  const closed = linesHtml([line]);
  assert.match(closed, /class="cv-said"/);
  assert.match(closed, /Codex responded/);
  assert.match(closed, /cv-said-line">Made the page\./);
  assert.match(closed, /data-toggle="said:p1" aria-expanded="false"/);
  assert.doesNotMatch(closed, /cv-prompt|cv-said-text/);
  const open = linesHtml([line], undefined, { toggled: new Map([['said:p1', true]]) });
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /cv-said-text">Made <b>the<\/b> page\..*the end &lt;b&gt;/);
  assert.doesNotMatch(open, /cv-said-line/);
});

test('links in an open report are where they are in the whole line', () => {
  const text = reportLine(w, 'See src/a.js');
  const start = text.indexOf('src/a.js');
  const links = { paths: () => [{ start, end: text.length, text: 'src/a.js' }] };
  assert.match(linesHtml([prompt(text)], links, { toggled: new Map([['said:p1', true]]) }), /See <span class="cv-link" data-link="src\/a\.js"[^>]*data-written="src\/a\.js"><span class="cv-link-tie"><svg.*?<\/svg>a\.j<\/span>s<\/span>/);
});

test('links in a review’s notes are kept', () => {
  const text = reportLine(w, 'Done', 'Claude still has 1 note, not fixed: src/a.js');
  const start = text.indexOf('src/a.js');
  const links = { paths: () => [{ start, end: start + 'src/a.js'.length, text: 'src/a.js' }] };
  assert.match(linesHtml([prompt(text)], links, { toggled: new Map([['said:p1', true]]) }), /cv-said-review">Claude still[^<]*<span class="cv-link" data-link="src\/a\.js"/);
});

test('the one line starts with words, not with the address before them', () => {
  assert.match(linesHtml([prompt(reportLine(w, 'http://a.b/c/ Created the page.'))]), /cv-said-line">Created the page\.</);
  assert.match(linesHtml([prompt(reportLine(w, 'http://a.b/c/'))]), /cv-said-line">http:\/\/a\.b\/c\/</);
});

test('a question and a stop say so; a stop has nothing to open', () => {
  assert.match(linesHtml([prompt(askLine(w, 'Tests too?'))]), /Codex asks.*cv-said-line">Tests too\?</);
  const stop = linesHtml([prompt(stoppedLine(w))]);
  assert.match(stop, /Codex stopped without a report/);
  assert.doesNotMatch(stop, /data-toggle/);
});

test('the user’s own prompt is drawn as before', () => {
  assert.match(linesHtml([prompt('Fix it')]), /<div class="cv-prompt">Fix it/);
});
