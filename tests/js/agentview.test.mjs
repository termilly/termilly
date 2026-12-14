// Tests for the Chat view: how much of an agent shows and which view a new terminal opens in (js/agentview.js), what's
// under a step (js/compactsteps.js) and the chapters style (js/compactchapters.js), as js/compactlines.js draws them.
// Run with: node --test tests/js/agentview.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { pickedView, savedView, openingView, styleNow, showsSteps, showsStep, picksOf, VIEWS } = await import(`${js}/agentview.js`);
const { PRESETS } = await import(`${js}/customview.js`);
const { diffLines, elapsedText, underShown } = await import(`${js}/compactsteps.js`);
const { linesHtml } = await import(`${js}/compactlines.js`);
const { state } = await import(`${js}/store.js`);

const tool = (key, verb, text, detail, extra = {}) => ({ key, kind: 'tool', verb, text, detail, failed: false, done: true, ...extra });
const said = (key, kind, text = '') => ({ key, kind, text, failed: false, done: true });
const draw = (lines, how) => linesHtml(lines, undefined, how);
/** The Custom view's picks as it starts, with some changed. */
const picks = (changed = {}) => ({ ...PRESETS.find(p => p.id === 'tools').picks, ...changed });
const NO_STEPS = { read: false, search: false, edit: false, run: false, other: false };
const output = n => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n');

test('a terminal keeps its view: what was saved before reads the same, and every view comes back as picked', () => {
  assert.equal(pickedView({}), 'full');
  assert.equal(pickedView({ compactView: 'minimal' }), 'minimal');
  // Tools and Messages are gone: a terminal that was in one shows Custom.
  assert.equal(pickedView({ compactView: true }), 'custom');
  assert.equal(pickedView({ compactView: 'messages' }), 'custom');
  assert.deepEqual(VIEWS.map(v => v.label), ['Minimal', 'Full', 'Custom', 'Native']);
  for (const { view } of VIEWS) assert.equal(pickedView({ compactView: savedView(view) }), view);
});

test('a new terminal opens in the view Settings says; a team member\'s, another computer\'s and a server\'s in Full', () => {
  state.settings.agents.openIn = 'detailed';
  assert.equal(openingView({}), 'detailed');
  assert.equal(openingView({ team: { run: 'r' } }), undefined);
  assert.equal(openingView({ virtual: { kind: 'pc' } }), undefined);
  assert.equal(openingView({ remoteCwd: '/home/me' }), undefined);
  state.settings.agents.openIn = 'full';
  assert.equal(openingView({}), undefined);
});

test('a style that isn\'t one is Margin', () => {
  state.settings.agents.viewStyle = 'neon';
  assert.equal(styleNow(), 'margin');
});

test('Custom, as it starts, keeps a command to its line until it\'s clicked, but shows why one failed', () => {
  const ok = tool('1', 'Run', 'make', '2 lines', { step: { output: 'a\nb', took: '2.4s' } });
  const closed = draw([ok], { amount: 'custom' });
  assert.match(closed, /data-toggle="step:1" aria-expanded="false"/);
  assert.match(closed, /2 lines <span class="cv-took">2\.4s/);
  assert.doesNotMatch(closed, /cv-out/);
  assert.match(draw([ok], { amount: 'custom', toggled: new Map([['step:1', true]]) }), /cv-out">a\nb</);
  assert.match(draw([{ ...ok, failed: true, detail: 'exit 1' }], { amount: 'custom' }), /exit 1 .*cv-out">a\nb</);
});

test('Detailed shows the end of an output, the rest at a click, and escapes it', () => {
  const run = tool('1', 'Run', 'make', '9 lines', { step: { output: `${output(8)}\n<b>` } });
  const html = draw([run], { amount: 'detailed' });
  assert.match(html, /data-toggle="output:1" aria-expanded="false">5 earlier lines</);
  assert.match(html, /cv-out">line 6\nline 7\nline 8\n&lt;b&gt;</);
  const all = draw([run], { amount: 'detailed', toggled: new Map([['output:1', true]]) });
  assert.match(all, />Show less<.*cv-out">line 1\n/);
  assert.doesNotMatch(draw([tool('1', 'Run', 'make', '', { step: { output: output(5) } })], { amount: 'detailed' }), /earlier/);
});

test('an output not sent whole says so once all that was sent shows', () => {
  const run = tool('1', 'Run', 'make', '', { step: { output: output(9), short: true } });
  assert.doesNotMatch(draw([run], { amount: 'detailed' }), /Only the end/);
  assert.match(draw([run], { amount: 'detailed', toggled: new Map([['output:1', true]]) }), /Only the end is shown/);
});

test('an edit\'s lines have their numbers, a removed one\'s from before; hunks without numbers have none', () => {
  assert.deepEqual(diffLines('@@ -87,3 +88,4 @@\n a\n-b\n+c\n+d\n\\ No newline at end of file').map(l => [l.sign, l.number, l.text]),
    [[' ', '88', 'a'], ['-', '88', 'b'], ['+', '89', 'c'], ['+', '90', 'd']]);
  assert.deepEqual(diffLines('@@\n-x\n@@\n+y').map(l => [l.sign, l.number]), [['-', ''], ['', ''], ['+', '']]);
});

test('a running step counts from when it started, only while the agent works on it', () => {
  const run = tool('1', 'Run', 'make', null, { done: false, step: { startedAt: 5 } });
  assert.match(draw([run], { amount: 'custom', live: true }), /data-since="5"/);
  assert.doesNotMatch(draw([run], { amount: 'custom' }), /data-since/);
  assert.deepEqual([elapsedText(5400), elapsedText(134_000), elapsedText(-5)], ['5s', '2m 14s', '0s']);
});

const TURNS = [said('p', 'prompt', 'Fix it'), tool('0', 'Read', 'a', '1 line'), said('w1', 'reply', 'Looking'), tool('1', 'Run', 'x', '', { failed: true }),
  said('w2', 'reply', 'Found it'), tool('2', 'Edit', 'a', '+1'), said('w3', 'reply', 'Done')];

test('chapters fold the steps beside the words they followed, all but the newest', () => {
  const html = draw(TURNS, { amount: 'custom', style: 'chapters' });
  assert.deepEqual([...html.matchAll(/data-toggle="chapter:(\w+)" aria-expanded="(\w+)"/g)].map(m => [m[1], m[2]]), [['0', 'false'], ['w1', 'false'], ['w2', 'true']]);
  assert.match(html, /cv-mark failed"><\/i><span>1 step</);
  assert.equal([...html.matchAll(/cv-chapter-steps" hidden/g)].length, 2);
  assert.match(html, /<div class="cv-reply">Done<\/div><div class="cv-reply-tools">.*<\/div>$/); // words with no steps stay as they are
  assert.match(draw(TURNS, { amount: 'custom', style: 'chapters', toggled: new Map([['chapter:w1', true]]) }), /chapter:w1" aria-expanded="true"/);
});

test('Minimal has no steps to fold, in any style', () => {
  assert.doesNotMatch(draw(TURNS, { amount: 'minimal', style: 'chapters' }), /cv-chapter|cv-step/);
});

test('Custom with no steps picked has none to fold, in any style', () => {
  assert.doesNotMatch(draw(TURNS, { amount: 'custom', picks: picks(NO_STEPS), style: 'chapters' }), /cv-chapter|cv-step/);
});

test('Custom shows under a step what its picks say: nothing, why a command failed, or everything', () => {
  const ok = tool('1', 'Run', 'make', '2 lines', { step: { output: 'a\nb' } });
  const failed = { ...ok, key: '2', failed: true };
  const under = how => [ok, failed].map(line => /cv-out/.test(draw([line], { amount: 'custom', picks: picks({ under: how }) })));
  assert.deepEqual([under('none'), under('failed'), under('all')], [[false, false], [false, true], [true, true]]);
  assert.match(draw([ok], { amount: 'custom', picks: picks({ under: 'none' }), toggled: new Map([['step:1', true]]) }), /cv-out/, 'a click still opens it');
});

test('a view shows steps when it is Full, or Custom with a kind of step picked', () => {
  assert.deepEqual([showsSteps({ amount: 'minimal' }), showsSteps({ amount: 'detailed' }), showsSteps({ amount: 'custom', picks: picks() }),
    showsSteps({ amount: 'custom', picks: picks(NO_STEPS) }), showsSteps({ amount: 'custom', picks: picks({ ...NO_STEPS, edit: true }) })],
  [false, true, true, false, true]);
});

test('a view shows a step when it is Full, or Custom with that step\'s kind picked', () => {
  const run = tool('1', 'Run', 'make', null, { done: false });
  const read = tool('2', 'Read', 'a', null, { done: false });
  const noCommands = { amount: 'custom', picks: picks({ run: false }) };
  assert.deepEqual([showsStep({ amount: 'minimal' }, run), showsStep({ amount: 'detailed' }, run), showsStep(noCommands, run), showsStep(noCommands, read)],
    [false, true, false, true]);
});

test('what a view shows under its steps: Full everything, Custom what its picks say, as it starts why a command failed', () => {
  assert.deepEqual([underShown({ amount: 'detailed' }), underShown({ amount: 'custom', picks: picks({ under: 'all' }) }), underShown({ amount: 'custom', picks: picks({ under: 'none' }) }),
    underShown({ amount: 'custom' })], ['all', 'all', 'none', 'failed']);
});

test('a terminal\'s Custom view shows its agent\'s own picks when it is set apart, else the ones for all agents', () => {
  const all = picks();
  const codex = picks({ thinking: false });
  state.settings.agents.customView = { all, agents: { codex } };
  const running = kind => ({ agent: { kind, source: 'hooks', state: 'working' } });
  assert.equal(picksOf(running('codex')), codex);
  assert.equal(picksOf(running('claude')), all);
  assert.equal(picksOf({}), all);
});
