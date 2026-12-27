// Tests for the compact view's lines (src/Termilly.Desktop/wwwroot/js/compactlines.js): Reads in a row fold into one
// line, a turn's footer sums up the files it changed, and the words are escaped before any formatting.
// Run with: node --test tests/js/compactlines.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { foldLines, turnChanges, wordsHtml, showsAgentChanges, linesHtml: drawLines } = await import('../../src/Termilly.Desktop/wwwroot/js/compactlines.js');
/** The lines without each prompt's buttons to the prompts around it and the span holding them with its time, and
 * without each turn's copy button, which only their own tests look at. */
const linesHtml = (/** @type {Parameters<typeof drawLines>} */ ...args) => drawLines(...args)
  .replace(/<span class="cv-gotos">.*?<\/span>/g, '').replace(/<span class="cv-meta">(.*?)<\/span>/g, '$1')
  .replace(/<div class="cv-reply-tools">.*?<\/div>/g, '');

test('Workflow numbers the visible steps of each turn after folding reads', () => {
  const lines = [
    { key: 'p1', kind: 'prompt', text: 'One' },
    tool('1', 'Read', 'a.cs', '12 lines'), tool('2', 'Read', 'b.cs', '8 lines'),
    tool('3', 'Edit', 'a.cs', '+2 -1'),
    { key: 'p2', kind: 'prompt', text: 'Two' },
    tool('4', 'Run', 'npm test', 'passed'),
  ];
  const html = drawLines(lines, undefined, { amount: 'detailed', style: 'workflow' });
  assert.deepEqual([...html.matchAll(/data-order="(\d+)"/g)].map(m => m[1]), ['1', '2', '1']);
  assert.doesNotMatch(drawLines(lines), /data-order/);
});

test('each turn\'s last reply has a copy button under it, naming that reply', () => {
  const lines = [
    { key: 'p1', kind: 'prompt', text: 'One', failed: false, done: true },
    { key: 'r0', kind: 'reply', text: 'Looking', failed: false, done: true },
    tool('0', 'Read', 'a.cs', '12 lines'),
    { key: 'r1', kind: 'reply', text: 'First', failed: false, done: true },
    { key: 'p2', kind: 'prompt', text: 'Two', failed: false, done: true },
    { key: 'r2', kind: 'reply', text: 'Second', failed: false, done: true },
    tool('1', 'Edit', 'a.cs', '+2 -1'),
  ];
  const html = drawLines(lines);
  assert.deepEqual([...html.matchAll(/data-reply="(\w+)"/g)].map(m => m[1]), ['r1', 'r2']);
  assert.match(html, /cv-reply">First<\/div><div class="cv-reply-tools"><button class="cv-tool-btn cv-copy-reply" data-reply="r1"/);
  assert.match(html, /cv-reply">Second<\/div><div class="cv-reply-tools"><button class="cv-tool-btn cv-copy-reply" data-reply="r2"/);
  assert.doesNotMatch(drawLines(lines.slice(0, 1)), /cv-copy-reply/);
});

test('the copy button goes under the newest reply the view shows, not under one it hides', () => {
  const lines = [
    { key: 'p1', kind: 'prompt', text: 'One', failed: false, done: true },
    { key: 'r1', kind: 'reply', text: 'Answer', failed: false, done: true },
    { key: 'p2', kind: 'prompt', text: 'Two', failed: false, done: true },
    { key: 'r2', kind: 'reply', text: 'Looking', failed: false, done: true },
  ];
  // Minimal shows no words of a turn still being worked on.
  const html = drawLines(lines, undefined, { amount: 'minimal', live: true });
  assert.doesNotMatch(html, /Looking/);
  assert.match(html, /data-reply="r1"/);
});

const tool = (key, verb, text, detail, extra = {}) => ({ key, kind: 'tool', verb, text, detail, failed: false, done: true, ...extra });

test('reads in a row fold into one line with their counts summed; a failed or running read stays apart', () => {
  const lines = foldLines([
    tool('1', 'Read', 'a.cs', '120 lines'),
    tool('2', 'Read', 'b.cs', '40 lines'),
    tool('3', 'Read', 'c.cs', '2 lines'),
    tool('4', 'Edit', 'a.cs', '+1 -1'),
    tool('5', 'Read', 'd.cs', 'File not found', { failed: true }),
    tool('6', 'Read', 'e.cs', null, { done: false }),
  ]);
  assert.deepEqual(lines.map(l => [l.text, l.more ?? 0, l.detail]), [
    ['a.cs', 2, '162 lines'], ['a.cs', 0, '+1 -1'], ['d.cs', 0, 'File not found'], ['e.cs', 0, null],
  ]);
});

test('a turn sums the files it changed and their lines, new files included; failed edits do not count', () => {
  assert.deepEqual(turnChanges([
    tool('1', 'Edit', 'a.cs', '+9 -2'),
    tool('2', 'Edit', 'a.cs', '+1'),
    tool('3', 'Write', 'new.md', 'new · 40 lines'),
    tool('4', 'Edit', 'b.cs', 'old_string not found', { failed: true }),
    tool('5', 'Read', 'c.cs', '12 lines'),
  ]), { files: 2, added: 50, removed: 2 });
});

test('an edit without a result, awaiting an OK or stopped, is in no total', () => {
  const lines = [tool('1', 'Edit', 'a.cs', '+2 -1'), tool('2', 'Edit', 'b.cs', '+9', { done: false }), tool('3', 'Write', 'new.md', null, { done: false })];
  assert.deepEqual(turnChanges(lines), { files: 1, added: 2, removed: 1 });
  assert.match(linesHtml([...lines, { key: 'e', kind: 'end', text: '', detail: '41s' }]), /class="cv-changes"[^>]*>1 file /);
});

test('words are escaped first, then bold and code are drawn', () => {
  assert.equal(wordsHtml('Use **<b>** and `a<b`'), 'Use <b>&lt;b&gt;</b> and <code>a&lt;b</code>');
});

test('a turn shows its prompt, its steps and a footer with its time and changes', () => {
  const html = linesHtml([
    { key: 'p', kind: 'prompt', text: 'Fix it', failed: false, done: true },
    tool('1', 'Edit', 'a.cs', '+2 -1'),
    { key: 'e', kind: 'end', text: '', detail: '41s', failed: false, done: true },
  ]);
  assert.match(html, /cv-prompt">Fix it</);
  assert.match(html, /cv-end">41s<span class="cv-sep">·<\/span><button class="cv-changes" title="[^"]+">1 file <span class="cv-add">\+2<\/span> <span class="cv-del">-1<\/span><\/button>/);
});

test('web addresses in a reply are links, with what a sentence puts after them left out, inside code too', () => {
  const html = wordsHtml('Open http://localhost:5173/. Or `https://a.b/c?x=1&y=2`');
  assert.match(html, /<span class="cv-link" data-link="http:\/\/localhost:5173\/" data-web title="[^"]*Ctrl\+click[^"]*">http:\/\/localhost:5173\/<\/span>\. Or /);
  assert.match(html, /<code><span class="cv-link" data-link="https:\/\/a\.b\/c\?x=1&amp;y=2" data-web/);
});

test('a plain click opens web addresses when the setting says so', () => {
  assert.match(wordsHtml('see https://a.b', [], true), /data-web data-plain title="https:\/\/a\.b\nClick to open/);
});

test('a web address in bold is a bold link without the asterisks (#77)', () => {
  const html = wordsHtml('Open **http://192.168.0.108:8790/mockups/git-github/** now');
  assert.match(html, /^Open <b><span class="cv-link" data-link="http:\/\/192\.168\.0\.108:8790\/mockups\/git-github\/" data-web /);
  assert.match(html, />http:\/\/192\.168\.0\.108:8790\/mockups\/git-github\/<\/span><\/b> now$/);
});

test('paths found in a line are links; a path inside a web address is left to the address', () => {
  const text = 'Wrote src/a.js, see https://x.y/src/a.js';
  const paths = [{ start: 6, end: 14, text: 'src/a.js', title: 'Ctrl+click' }, { start: 32, end: 40, text: 'src/a.js' }];
  const html = linesHtml([{ key: '1', kind: 'reply', text }], { paths: () => paths, plainClick: false });
  assert.equal((html.match(/class="cv-link"/g) ?? []).length, 2);
  assert.match(html, /Wrote <span class="cv-link" data-link="src\/a\.js" title="Ctrl\+click">src\/a\.js<\/span>, see <span class="cv-link" data-link="https:\/\/x\.y\/src\/a\.js" data-web/);
});

test('a tool line links its subject and a prompt its web address', () => {
  const html = linesHtml([
    { key: '1', kind: 'prompt', text: 'check https://e.x/a' },
    tool('2', 'Read', 'src/a <b>.js', '3 lines'),
  ], { paths: l => (l.kind === 'tool' ? [{ start: 0, end: 12, text: l.text }] : []), plainClick: false });
  assert.match(html, /check <span class="cv-link" data-link="https:\/\/e\.x\/a" data-web/);
  assert.match(html, /<span class="cv-subject"><span class="cv-link" data-link="src\/a &lt;b&gt;\.js"[^>]*>src\/a &lt;b&gt;\.js<\/span><\/span>/);
});

const line = (key, kind, text = '', extra = {}) => ({ key, kind, text, failed: false, done: true, ...extra });
const NONE = { paths: () => [], plainClick: false };

test('the minimal view shows each prompt and the final answer after the last tool, with the footer still summing every change', () => {
  const html = linesHtml([
    line('p1', 'prompt', 'Fix it'),
    line('t', 'thinking', 'hmm'),
    line('r1', 'reply', 'Let me look'),
    tool('1', 'Edit', 'a.cs', '+2 -1'),
    line('r2', 'reply', 'Fixed a.cs.'),
    line('r3', 'reply', 'Tests pass.'),
    line('e', 'end', '', { detail: '41s' }),
  ], NONE, { amount: 'minimal' });
  assert.match(html, /cv-prompt">Fix it<\/div><div class="cv-reply">Fixed a\.cs\.<\/div><div class="cv-reply">Tests pass\.<\/div><div class="cv-end">41s/);
  assert.match(html, /1 file <span class="cv-add">\+2<\/span>/);
  assert.doesNotMatch(html, /Let me look|cv-tool|cv-thinking/);
});

test('the minimal view keeps the last reply of a turn that ended on a tool, and nothing but the prompt of the turn still running', () => {
  const html = linesHtml([
    line('p1', 'prompt', 'One'),
    line('r1', 'reply', 'Done, summary'),
    tool('1', 'MCP', 'finish_task', 'ok'),
    line('p2', 'prompt', 'Two'),
    line('r2', 'reply', 'Looking'),
    tool('2', 'Read', 'b.cs', '3 lines'),
    line('r3', 'reply', 'So far so good'),
  ], NONE, { amount: 'minimal', live: true });
  assert.match(html, /cv-prompt">One<\/div><div class="cv-reply">Done, summary<\/div><div class="cv-prompt">Two<\/div>$/);
});

test('the minimal view shows the newest turn once the agent is done with it, even with no footer', () => {
  const lines = [line('p', 'prompt', 'Hi'), line('r1', 'reply', 'Hello')];
  assert.match(linesHtml(lines, NONE, { amount: 'minimal' }), /cv-reply">Hello/);
  assert.doesNotMatch(linesHtml(lines, NONE, { amount: 'minimal', live: true }), /Hello/);
  assert.match(linesHtml([...lines, line('x', 'interrupted')], NONE, { amount: 'minimal', live: true }), /Hello<\/div><div class="cv-note">Stopped/);
});

test('the minimal view takes the agent\'s own marks: only replies marked final, none when all are words on the way', () => {
  const marked = linesHtml([
    line('p', 'prompt', 'Hi'),
    line('r1', 'reply', 'Checking first', { final: false }),
    line('r2', 'reply', 'Still checking', { final: false }),
    line('r3', 'reply', 'The answer', { final: true }),
  ], NONE, { amount: 'minimal' });
  assert.match(marked, /cv-prompt">Hi<\/div><div class="cv-reply">The answer<\/div>$/);
  const stopped = linesHtml([
    line('p', 'prompt', 'Hi'),
    line('r1', 'reply', 'Checking first', { final: false }),
    line('x', 'interrupted'),
  ], NONE, { amount: 'minimal' });
  assert.doesNotMatch(stopped, /Checking/);
});

test('the minimal view shows no words from before the last tool of a stopped turn in a file without marks', () => {
  const html = linesHtml([
    line('p', 'prompt', 'Hi'),
    line('r1', 'reply', 'Let me look'),
    tool('1', 'Read', 'a.cs', '3 lines'),
    line('x', 'interrupted'),
  ], NONE, { amount: 'minimal' });
  assert.match(html, /cv-prompt">Hi<\/div><div class="cv-note">Stopped<\/div>$/);
});

test('words too long to send whole say so, with the way to the terminal; whole ones do not', () => {
  const html = linesHtml([
    { key: 'p', kind: 'prompt', text: 'Review it', failed: false, done: true },
    { key: 'r', kind: 'reply', text: 'The start', failed: false, done: true, cut: true },
  ]);
  assert.equal(html.match(/Only the start is shown/g)?.length, 1);
  assert.ok(html.includes('cv-reply">The start</div><div class="cv-note">Only the start is shown. <button class="link-btn cv-open-terminal">Open terminal</button> for the rest.</div>'));
});

test('prompts and replies show when they were written; their words stay as they were; other lines and old files show none', () => {
  const at = Date.UTC(2026, 11, 9, 13, 2, 14);
  const html = linesHtml([
    { key: 'p', kind: 'prompt', text: 'Fix it', failed: false, done: true, at },
    { key: 't', kind: 'thinking', text: 'Hmm', failed: false, done: true, at },
    { key: 'r', kind: 'reply', text: 'Fixed.', failed: false, done: true, at },
    { key: 'q', kind: 'prompt', text: 'Old file', failed: false, done: true },
  ]);
  const times = [...html.matchAll(/<time class="cv-time" datetime="([^"]+)" data-time="([^"]+)" title="[^"]+"><\/time>/g)];
  assert.deepEqual(times.map(m => m[1]), [new Date(at).toISOString(), new Date(at).toISOString()]);
  assert.ok(times.every(m => /\d/.test(m[2])));
  // The time is drawn from its attribute, so finding, copying and jumping to a prompt see only its words.
  const words = html.replace(/<[^>]+>/g, '');
  assert.equal(words, 'Fix itHmmFixed.Old file');
});

test('each prompt has buttons to the prompt before and after it; the first has none before, the last none after', () => {
  const prompt = (key, text) => ({ key, kind: 'prompt', text, failed: false, done: true });
  const html = drawLines([prompt('a', 'One'), tool('1', 'Read', 'a.cs', '2 lines'), prompt('b', 'Two'), prompt('c', 'Three')]);
  const buttons = [...html.matchAll(/<button class="cv-goto" data-goto="(-1|1)"[^>]*?( disabled)?>/g)].map(m => `${m[1]}${m[2] ? ' off' : ''}`);
  assert.deepEqual(buttons, ['-1 off', '1', '-1', '1', '-1', '1 off']);
});

test('a prompt\'s time and its arrows sit together after its words, so a style can move them out of the prompt\'s box', () => {
  const at = Date.UTC(2026, 11, 10, 0, 23, 14);
  const html = drawLines([{ key: 'p', kind: 'prompt', text: 'Go', failed: false, done: true, at }]);
  assert.match(html, /^<div class="cv-prompt">Go<span class="cv-meta"><time class="cv-time" [^>]*><\/time><span class="cv-gotos">.*<\/span><\/span><\/div>$/);
});

test('a footer\'s changed files are a button to them; a turn that changed nothing has none', () => {
  const end = { key: 'e', kind: 'end', text: '', detail: '9s', failed: false, done: true };
  const prompt = { key: 'p', kind: 'prompt', text: 'Look', failed: false, done: true };
  assert.match(linesHtml([prompt, tool('1', 'Edit', 'a.cs', '+2'), end]), /<button class="cv-changes"[^>]*>1 file /);
  assert.doesNotMatch(linesHtml([prompt, tool('1', 'Read', 'a.cs', '2 lines'), end]), /cv-changes/);
});

/** The Custom view's picks: every kind of line, but for the ones named. */
const picksWithout = (...off) => ({ ...Object.fromEntries(['words', 'thinking', 'read', 'search', 'edit', 'run', 'other', 'time', 'end'].map(p => [p, !off.includes(p)])), under: 'failed' });
const STEP_PICKS = ['read', 'search', 'edit', 'run', 'other'];

test('Custom without steps shows the prompts, the thinking and every reply, the words on the way too', () => {
  const html = linesHtml([
    line('p1', 'prompt', 'Fix it'),
    line('t', 'thinking', 'hmm\nand <more>'),
    line('r1', 'reply', 'Let me look'),
    tool('1', 'Edit', 'a.cs', '+2 -1'),
    line('r2', 'reply', 'Fixed a.cs.'),
    line('e', 'end', '', { detail: '41s' }),
  ], NONE, { amount: 'custom', picks: picksWithout(...STEP_PICKS) });
  // A thought shows whole, every line of it, with no tooltip to repeat it.
  assert.match(html, /cv-prompt">Fix it<\/div><div class="cv-thinking">hmm\nand &lt;more&gt;<\/div><div class="cv-reply">Let me look<\/div><div class="cv-reply">Fixed a\.cs\.<\/div><div class="cv-end">41s/);
  assert.match(html, /1 file <span class="cv-add">\+2<\/span>/);
  assert.doesNotMatch(html, /cv-tool/);
});

test('Custom without steps shows the words of the turn still running as they come', () => {
  const html = linesHtml([line('p', 'prompt', 'Go'), line('r1', 'reply', 'Looking'), tool('1', 'Read', 'b.cs', '3 lines', { done: false })],
    NONE, { amount: 'custom', picks: picksWithout(...STEP_PICKS), live: true });
  assert.match(html, /cv-prompt">Go<\/div><div class="cv-reply">Looking<\/div>$/);
});

const TURN = [
  line('p', 'prompt', 'Fix it', { at: 1765444440000 }),
  line('t', 'thinking', 'hmm'),
  line('r1', 'reply', 'Let me look', { final: false }),
  tool('1', 'Read', 'a.cs', '9 lines'),
  tool('2', 'Search', 'needle', '2 matches'),
  tool('3', 'Edit', 'a.cs', '+2 -1'),
  tool('4', 'Test', 'npm test', 'ok'),
  tool('5', 'MCP', 'termilly finish_task', 'done'),
  line('r2', 'reply', 'Fixed a.cs.', { final: true }),
  line('e', 'end', '', { detail: '41s' }),
];
/** The verbs of the steps drawn, in order. */
const verbs = html => [...html.matchAll(/cv-verb">(\w+)</g)].map(m => m[1]);
const custom = (...off) => linesHtml(TURN, NONE, { amount: 'custom', picks: picksWithout(...off) });

test('Custom shows each kind of step only while it is picked: reads, searches, edits, commands and tests, other tools', () => {
  assert.deepEqual(verbs(custom()), ['Read', 'Search', 'Edit', 'Test', 'MCP']);
  assert.deepEqual(verbs(custom('read')), ['Search', 'Edit', 'Test', 'MCP']);
  assert.deepEqual(verbs(custom('search', 'run')), ['Read', 'Edit', 'MCP']);
  assert.deepEqual(verbs(custom('edit', 'other')), ['Read', 'Search', 'Test']);
});

test('Custom always shows the prompt and the final answer; thinking, the words on the way, times and the footer go by their picks', () => {
  const bare = custom('words', 'thinking', 'time', 'end', ...STEP_PICKS);
  assert.match(bare, /cv-prompt">Fix it<\/div><div class="cv-reply">Fixed a\.cs\.<\/div>$/);
  assert.match(custom('thinking'), /cv-reply">Let me look/);
  assert.doesNotMatch(custom('thinking'), /cv-thinking/);
  assert.doesNotMatch(custom('words'), /Let me look/);
  assert.match(custom(), /<time class="cv-time"/);
  assert.doesNotMatch(custom('time'), /cv-time/);
  assert.match(custom('time'), /cv-end">41s/);
  assert.doesNotMatch(custom('end'), /cv-end/);
});

test('Custom without the words on the way waits for the final answer while the turn runs, and says a turn was stopped', () => {
  const running = [line('p', 'prompt', 'Go'), line('r1', 'reply', 'Looking'), tool('1', 'Read', 'b.cs', '3 lines')];
  const how = { amount: 'custom', picks: picksWithout('words') };
  assert.doesNotMatch(linesHtml(running, NONE, { ...how, live: true }), /Looking/);
  assert.match(linesHtml([...running, line('i', 'interrupted', '')], NONE, how), /cv-note">Stopped/);
});

test('Custom with no picks given shows what Tools did: every line, and only a failed command\'s output', () => {
  assert.deepEqual(verbs(linesHtml(TURN, NONE, { amount: 'custom' })), ['Read', 'Search', 'Edit', 'Test', 'MCP']);
});

test('a footer\'s changed files open the Git window: the agent\'s own when a list is kept, else the repository\'s', () => {
  assert.equal(showsAgentChanges({ kept: true, inRepo: true }), true);
  assert.equal(showsAgentChanges({ kept: false, inRepo: true }), false);
  // Outside a repository the window has the agent's changes alone.
  assert.equal(showsAgentChanges({ kept: false, inRepo: false }), true);
});

test('a prompt naming a To do task shows without the note sent after it, the task a link that opens it', async () => {
  const { withTasksNote } = await import('../../src/Termilly.Desktop/wwwroot/js/todomention.js');
  const html = linesHtml([line('p1', 'prompt', withTasksNote('first this, then To do task kmx1 and the tests'))], NONE);
  assert.doesNotMatch(html, /get_task/);
  assert.match(html, /first this, then <span class="cv-link" data-link="To do task kmx1" data-task="kmx1"[^>]*>To do task kmx1<\/span> and the tests/);
});
