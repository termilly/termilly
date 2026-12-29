// What a snippet asks for in the snippets list (js/snippetgaps.js): its command with a gap for each value.
import './domstub.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const JS = '../../src/Termilly.Desktop/wwwroot/js';
const { askHtml, gapsIn } = await import(`${JS}/snippetgaps.js`);
const { commandParts, placeholders } = await import(`${JS}/snippets.js`);
const { state } = await import(`${JS}/store.js`);

const NOTHING_KNOWN = { values: {}, why: {} };
/** @param {string} command @param {object} [more] */
function needs(command, { snippet = {}, ...more } = {}) {
  return { snippet: { id: 's1', name: 'Mine', command, ...snippet }, asked: placeholders(command), options: [], inputs: [], known: NOTHING_KNOWN, ...more };
}
const gaps = html => [...html.matchAll(/<input class="sp-gap" data-var="([^"]+)"[^>]*value="([^"]*)"/g)].map(m => [m[1], m[2]]);

test('a command is cut at its placeholders, each time one is there', () => {
  assert.deepEqual(commandParts('a {{x=1}}\nb {{x}}'), ['a ', { name: 'x', def: '1', raw: '{{x=1}}' }, '\nb ', { name: 'x', def: '', raw: '{{x}}' }]);
  assert.deepEqual(commandParts('git status'), ['git status']);
});

test('each value has one gap, with its default, and is text where it comes again', () => {
  const html = askHtml(needs('scp {{file}} {{host=laptop}}:{{file}}'));
  assert.deepEqual(gaps(html), [['file', ''], ['host', 'laptop']]);
  assert.equal(html.match(/<b data-same="file">/g)?.length, 1);
});

test('a gap starts with the last value, not the default', () => {
  state.settings.data.snippetValues = { s1: { host: 'mini' } };
  assert.deepEqual(gaps(askHtml(needs('ssh {{host=laptop}}'))), [['host', 'mini']]);
  state.settings.data.snippetValues = {};
});

test('a value Termilly knows is text, and one it couldn’t read says why', () => {
  const command = 'git push {{remote}} {{branch}}';
  const known = askHtml(needs(command, { asked: [{ name: 'remote', def: '' }], known: { values: { branch: 'main' }, why: {} } }));
  assert.deepEqual(gaps(known), [['remote', '']]);
  assert.match(known, /<b data-same="branch">/);
  assert.match(askHtml(needs(command, { known: { values: {}, why: { branch: 'Not in a git repository' } } })), /branch: Not in a git repository/);
});

test('a VS Code task’s inputs: a list to pick from, and a password that isn’t shown', () => {
  const inputs = [{ id: 'env', options: ['dev', 'prod'], default: 'prod' }, { id: 'key', password: true, description: 'API key' }];
  const html = askHtml(needs('deploy {{env}} {{key}}', { inputs }));
  assert.match(html, /<select[^>]*data-var="env"[^>]*><option value="dev">dev<\/option><option value="prod" selected>/);
  assert.match(html, /data-var="key"[^>]*placeholder="API key" type="password"/);
});

test('the command and the values are text, never markup', () => {
  const html = askHtml(needs('echo "<b>" {{x="><i>}}'));
  assert.doesNotMatch(html, /<i>|echo "<b>"/);
});

test('the button says what it does, and where to run shows only with a choice', () => {
  assert.match(askHtml(needs('ls {{x}}')), /data-ok>Run</);
  assert.match(askHtml(needs('ls {{x}}', { snippet: { enter: false } })), /data-ok>Type it</);
  assert.doesNotMatch(askHtml(needs('ls {{x}}', { options: [['focused', 'This terminal']] })), /data-where/);
  assert.match(askHtml(needs('ls {{x}}', { options: [['focused', 'This terminal'], ['broadcast', 'The broadcast’s terminals']] })), /data-where/);
});

/** The gaps under a list that notes when it was closed. */
function list() {
  const closed = [];
  const strip = globalThis.document.createElement('div');
  return { closed, strip, gaps: gapsIn(strip, { close: () => closed.push('closed'), changed: () => {} }) };
}

test('a snippet picked while another is being read takes over: the first neither asks nor runs', async () => {
  const { gaps: under, closed } = list();
  const first = under.askerFor({ id: 'a', name: 'A', command: 'a {{x}}' });
  under.askerFor({ id: 'b', name: 'B', command: 'b' });
  assert.equal(await first.ask({ id: 'a', name: 'A', command: 'a {{x}}' }, [{ name: 'x', def: '' }], []), null);
  assert.equal(await first.nothing(), false);
  assert.deepEqual(closed, []);
});

test('a run that ends without asking closes the list, one given up leaves it', () => {
  const { gaps: under, closed } = list();
  under.askerFor({ id: 'a', name: 'A', command: 'a' }).done();
  assert.deepEqual(closed, ['closed']);
  const given = under.askerFor({ id: 'a', name: 'A', command: 'a' });
  under.drop();
  given.done();
  assert.deepEqual(closed, ['closed']);
});
