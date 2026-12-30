// @ts-check
// Tests for the code blocks in a chat's replies: read from the reply (js/codeblocks.js), known again as a new version
// (js/codeversions.js), run (js/coderules.js), their steps (js/codesteps.js) and as HTML (js/codehtml.js).
// Run with: node --test tests/js/codeblocks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
/** @type {any} */ (globalThis).window.hljs = new Function(`${readFileSync(new URL(`${root}lib/highlight.min.js`, import.meta.url), 'utf8')};return hljs;`)();
const js = `${root}js/`;
const { blocksIn, titleOf, codeText } = await import(`${js}codeblocks.js`);
const { versionsIn, changesOf, countsOf } = await import(`${js}codeversions.js`);
const { runPlan, runsFile, runsIn } = await import(`${js}coderules.js`);
const { codeSteps } = await import(`${js}codesteps.js`);
const { codeHtml, besideHtml, withLinks } = await import(`${js}codehtml.js`);
const { replyHtml } = await import(`${js}replytables.js`);
const { languageNamed } = await import(`${js}highlight.js`);
const codeBlockIn = (/** @type {string} */ text) => blocksIn(text)[0];

const LONG = 20;
/** @param {number} count @param {string} [word] */
const lines = (count, word = 'line') => Array.from({ length: count }, (_, i) => `${word} ${i + 1}`);
/** @param {string} info @param {string[]} code */
const fenced = (info, code) => `\`\`\`${info}\n${code.join('\n')}\n\`\`\``;
/** @param {string} text @param {object} [more] */
const view = (text, more = {}) => ({ id: 'r:0', block: codeBlockIn(text), step: 'card', whole: false, before: null, changes: [], added: 0, removed: 0, comparing: false, run: null, runs: false, links: [], linksBefore: [], versions: ['r:0'], ...more });

test('a language is known by the name a code block gives it', () => {
  assert.deepEqual(['powershell', 'python', 'C#', 'sh', 'shell', 'ps1'].map(name => languageNamed(name)?.name), ['PowerShell', 'Python', 'C#', 'Bash', 'Bash', 'PowerShell']);
  assert.deepEqual(['', 'text', 'nonsense'].map(languageNamed), [null, null, null]);
});

test('blocks are read with where they are, their lines and what they are written in', () => {
  const text = 'So:\n```powershell\n# go\nGet-Item a\n```\nand\n~~~\nplain\n~~~';
  const [script, plain] = blocksIn(text);
  assert.equal(text.slice(script.from, script.to), '```powershell\n# go\nGet-Item a\n```');
  assert.deepEqual(script.lines, ['# go', 'Get-Item a']);
  assert.deepEqual(script.at.map((/** @type {number} */ at) => text.slice(at, at + 4)), ['# go', 'Get-']);
  assert.deepEqual([titleOf(script), script.shell, titleOf(plain), plain.shell], ['PowerShell script', 'powershell', 'Text', null]);
});

test('a block in a list loses the list’s indent, one cut short goes to the end, an empty one is none', () => {
  assert.equal(codeText(codeBlockIn('1. Do\n   ```sh\n   if a\n     b\n   ```')), 'if a\n  b');
  assert.deepEqual(codeBlockIn('```js\na\nb').lines, ['a', 'b']);
  assert.deepEqual(blocksIn('```\n\n```\nCode in ```a line``` is none'), []);
});

test('a script written again is a new version of the newest one like it', () => {
  const at = (/** @type {string} */ id, /** @type {string[]} */ code, name = 'Bash') => ({ id, name, lines: code });
  const first = at('a', lines(LONG)), other = at('b', lines(LONG, 'other')), second = at('c', [...lines(LONG - 1), 'new']), python = at('d', lines(LONG), 'Python');
  assert.deepEqual([...versionsIn([first, other, second, python])].map(([id, was]) => [id, was.id]), [['c', 'a']]);
});

test('what changed between two versions keeps both places of a line', () => {
  const changes = changesOf(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e']);
  assert.equal(changes.map((/** @type {any} */ c) => c.sign).join(''), ' -+  +');
  assert.deepEqual(countsOf(changes), { added: 2, removed: 1 });
  assert.deepEqual(changes.at(-1), { sign: '+', before: null, after: 4 });
});

test('a block runs only in a shell that reads it, a longer one from a file', () => {
  const [pwsh, bash, ssh, claude] = ['pwsh', 'bash', 'ssh', 'claude'].map(icon => ({ id: icon, icon }));
  const all = [claude, bash, pwsh], script = codeBlockIn(fenced('powershell', ['a', 'b'])), one = codeBlockIn(fenced('sh', ['ls']));
  const here = { remote: false, folder: null }, there = { remote: true, folder: '/srv' };
  assert.deepEqual(runPlan(script, { own: claude, usual: bash, all }, here), { profile: 'pwsh', file: true, folder: null });
  assert.deepEqual(runPlan(one, { own: claude, usual: pwsh, all }, here), { profile: 'bash', file: false, folder: null });
  assert.equal(runPlan(codeBlockIn(fenced('json', ['{}'])), { own: claude, usual: pwsh, all }, here), null);
  assert.equal(runPlan(one, { own: claude, usual: pwsh, all: [pwsh] }, here), null);
  // An agent on a server: its commands run there, in its folder, and a file written here isn't there.
  assert.deepEqual(runPlan(one, { own: ssh, usual: pwsh, all }, there), { profile: 'ssh', file: false, folder: '/srv' });
  assert.equal(runPlan(one, { own: ssh, usual: pwsh, all }, { remote: true, folder: null }), null);
  assert.equal(runPlan(script, { own: ssh, usual: pwsh, all }, there), null);
  // A shell of this computer that went on to a server by itself: never here instead.
  assert.equal(runPlan(one, { own: bash, usual: pwsh, all }, there), null);
  assert.equal(runPlan(codeBlockIn(fenced('sh', ['ls \u001b[A x'])), { own: bash, usual: pwsh, all }, here), null);
});

test('a command on a server runs in the chat’s folder, or not at all', () => {
  assert.equal(runsIn("/it's", "echo 'a' # b"), "cd -- '/it'\\''s' && eval 'echo '\\''a'\\'' # b'");
});

test('a file’s path is quoted as its shell needs', () => {
  assert.equal(runsFile('posix', "C:\\it's\\a.sh"), "bash 'C:/it'\\''s/a.sh'");
  assert.match(runsFile('powershell', "C:\\it's\\a.ps1"), /'C:\\it''s\\a\.ps1'/);
  assert.equal(runsFile('cmd', 'C:\\a b\\a.cmd'), '"C:\\a b\\a.cmd"');
});

/** @param {string} id @param {number} count */
const placed = (id, count) => ({ id, block: codeBlockIn(fenced('sh', lines(count))) });

test('one block at a time stands beside the chat, and the one before goes back to a card', () => {
  const steps = codeSteps(), blocks = [placed('a', LONG), placed('b', LONG), placed('c', 2)];
  const now = () => blocks.map(b => steps.stepOf(b, blocks, 'bar')).join();
  assert.equal(now(), 'bar,bar,bar');
  steps.go('a', 'beside', blocks, 'bar');
  assert.equal(now(), 'beside,bar,bar');
  steps.go('b', 'beside', blocks, 'bar');
  assert.equal(now(), 'card,beside,bar');
  steps.go('b', 'bar', blocks, 'bar');
  assert.equal(now(), 'card,bar,bar');
  steps.all('card', blocks);
  assert.equal(now(), 'card,card,card');
});

test('started beside the chat, only the newest long one is, until the user moves it', () => {
  const steps = codeSteps(), blocks = [placed('a', LONG), placed('b', LONG), placed('c', 2)];
  const now = (/** @type {any[]} */ of = blocks) => of.map(b => steps.stepOf(b, of, 'beside')).join();
  assert.equal(now(), 'card,beside,card');
  steps.go('b', 'card', blocks, 'beside');
  assert.equal(now(), 'card,card,card');
  assert.equal(now([...blocks, placed('d', LONG)]), 'card,card,card,beside');
});

test('a long card shows its first lines, a collapsed one none, and both keep what was written', () => {
  const text = fenced('sh', lines(LONG));
  const count = (/** @type {string} */ html) => html.split('data-line=').length - 1;
  assert.equal(count(codeHtml(view(text), text)), 10);
  assert.equal(count(codeHtml(view(text, { whole: true }), text)), LONG);
  const shut = codeHtml(view(text, { step: 'bar' }), text);
  assert.equal(count(shut), 0);
  assert.match(shut, /data-written="```sh\nline 1\n/);
  assert.equal(count(besideHtml(view(text, { step: 'beside' }))), LONG);
});

test('a short block has no step beside the chat, and one line has none', () => {
  const steps = (/** @type {string[]} */ code) => codeHtml(view(fenced('sh', code)), '').match(/data-code-do="step:\w+" title="[^"]*" aria-label/g)?.length ?? 0;
  assert.deepEqual([lines(LONG), lines(3), ['ls']].map(steps), [3, 2, 0]);
});

test('Run shows only for what can run, What changed only for a new version', () => {
  const text = fenced('sh', lines(3)), html = codeHtml(view(text), text);
  assert.doesNotMatch(html, /data-code-do="run"|What changed/);
  const now = codeHtml(view(text, { runs: true, before: codeBlockIn(text), added: 2, removed: 1 }), text);
  assert.match(now, /data-code-do="run"/);
  assert.match(now, /What changed/);
  assert.match(now, /\+2<\/i>.*-1<\/i>/);
});

test('a link in coloured code ends inside the colours it began in', () => {
  const link = [{ start: 3, end: 6, open: '<span data-link>' }];
  assert.equal(withLinks('a <span class="k">b&lt;x</span>cd', link),
    'a <span class="k">b</span><span data-link><span class="k">&lt;x</span>c</span>d');
  assert.equal(withLinks('ab cde', link), 'ab <span data-link>cde</span>');
  assert.equal(withLinks('<span class="k">ab cde</span>', link), '<span class="k">ab </span><span data-link><span class="k">cde</span></span><span class="k"></span>');
});

test('a reply’s files stay links in its code, and without a drawer the code stays as written', () => {
  const text = `Run:\n${fenced('sh', ['cp src/a.js b'])}\nDone.`, from = text.indexOf('src/a.js');
  const link = { start: from, end: from + 'src/a.js'.length, text: 'src/a.js', path: '/x/src/a.js' };
  const words = (/** @type {string} */ part) => `[${part}]`;
  assert.equal(replyHtml(text, [], words), `[${text}]`);
  const html = replyHtml(text, [link], words, (/** @type {number} */ i, /** @type {any[]} */ links) => codeHtml(view(text, { links }), 'x'));
  assert.match(html, /^\[Run:\]<div class="cv-code"/);
  assert.match(html, /data-link="src\/a\.js"/);
  assert.match(html, /\[Done\.\]$/);
});

test('a branch in a code block keeps its arrow, inside its link', () => {
  const html = withLinks('git <span class="k">a/b</span> x', [{ start: 4, end: 7, open: '<span class="cv-link">', tail: '<i></i>' }]);
  assert.equal(html, 'git <span class="k"></span><span class="cv-link"><span class="k">a/b</span><i></i></span><span class="k"></span> x');
});
