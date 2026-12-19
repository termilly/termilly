// Tests for snippetswindowparts.js and snippetfields.js (src/Termilly.Desktop/wwwroot/js): the Snippets window's place
// bar and rows, its editor's buttons, and the line on the values a snippet uses.
// Run with: node --test tests/js/snippetswindowparts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { ACTION, PLACE, placeOf, isFromFile, placesHtml, rowHtml, formHtml, fileEntryHtml, whereLine } =
  await import('../../src/Termilly.Desktop/wwwroot/js/snippetswindowparts.js');
const { usedLine, knownFor, ASKED_NAME } = await import('../../src/Termilly.Desktop/wwwroot/js/snippetfields.js');
const { SNIPPET_SCOPE, IN_REPO } = await import('../../src/Termilly.Desktop/wwwroot/js/snippets.js');

const REPO = { root: 'D:/r/termilly', name: 'termilly', onlyMe: false };
const IN_THE_REPO = `${IN_REPO}${REPO.root}`;

test('each place a snippet can be kept in has its button', () => {
  assert.equal(placeOf(SNIPPET_SCOPE.global), PLACE.computer);
  assert.equal(placeOf(SNIPPET_SCOPE.task), PLACE.tasks);
  assert.equal(placeOf(SNIPPET_SCOPE.shared), PLACE.repo);
  assert.equal(placeOf(IN_THE_REPO), PLACE.repo);
  assert.ok(isFromFile(SNIPPET_SCOPE.task) && isFromFile(SNIPPET_SCOPE.shared));
  assert.ok(!isFromFile(SNIPPET_SCOPE.global) && !isFromFile(IN_THE_REPO));
});

test('the bar shows All and the places that hold something, the repository by its name, tasks as VS Code tasks', () => {
  const html = placesHtml([IN_THE_REPO, SNIPPET_SCOPE.global, SNIPPET_SCOPE.task], PLACE.all, 3, REPO);
  assert.deepEqual([...html.matchAll(/data-place="(\w+)"[^>]*>([^<]+)</g)].map(m => [m[1], m[2]]),
    [['all', 'All'], ['repo', 'termilly'], ['computer', 'This computer'], ['tasks', 'VS Code tasks']]);
  assert.match(html, /class="on" data-place="all"/);
  assert.match(html, /gw-issue-count">3</);
});

test('with one place the bar has only the count', () => {
  const html = placesHtml([SNIPPET_SCOPE.global, SNIPPET_SCOPE.global], PLACE.all, 2, null);
  assert.doesNotMatch(html, /data-place/);
  assert.match(html, /gw-issue-count">2</);
});

test('a row says where it is kept, with a lock on what is changed in its file', () => {
  const row = where => rowHtml({ s: { id: 'x', name: 'Build', command: 'dotnet build\nmore' }, where }, false, REPO);
  assert.match(row(SNIPPET_SCOPE.task), /sn-where"><svg[^]*<\/svg>VS Code</);
  assert.match(row(SNIPPET_SCOPE.global), /sn-where">This computer</);
  assert.match(row(IN_THE_REPO), /sn-where">termilly</);
  assert.match(row(IN_THE_REPO), /sn-cmd">dotnet build</, 'only the first line of the command');
});

test('a saved snippet shows Duplicate and Delete; Cancel and Save wait for a change', () => {
  const html = formHtml({ s: { name: 'Logs', command: 'kubectl logs' }, where: IN_THE_REPO }, REPO);
  const shown = action => !new RegExp(`data-sw="${action}"[^>]* hidden`).test(html);
  assert.ok(shown(ACTION.duplicate) && shown(ACTION.delete));
  assert.ok(!shown(ACTION.cancel) && !shown(ACTION.save));
  assert.match(html, /Only for me/);
});

test('a new snippet shows Discard and Save, and says it is not saved yet', () => {
  const html = formHtml({ s: { name: '', command: '' }, where: SNIPPET_SCOPE.global, isDraft: true }, null);
  assert.match(html, /data-sw="delete"[^>]*>Discard</);
  assert.doesNotMatch(html, /data-sw="save"[^>]* hidden/);
  assert.match(html, /New, not saved yet/);
  assert.doesNotMatch(html, /Only for me/, 'no repository, nothing to keep out of git');
});

test('a task shows its file, what runs first, and no editing', () => {
  const s = { name: 'test', command: 'dotnet test', task: { dependsOn: ['build'], cwd: '' } };
  const html = fileEntryHtml(s, true, '.vscode/tasks.json');
  assert.match(html, /VS Code task · <code>\.vscode\/tasks\.json<\/code>/);
  assert.match(html, /Runs <code>build<\/code> first/);
  assert.match(html, /data-sw="copy"/);
  assert.doesNotMatch(html, /data-sw="(save|delete|duplicate)"/);
});

test('where a snippet is kept, said under its name', () => {
  assert.equal(whereLine(IN_THE_REPO, REPO), 'termilly · <code>.termilly/snippets.yml</code>');
  assert.equal(whereLine(SNIPPET_SCOPE.global, REPO), 'This computer, in every folder');
});

test('the values line names each value, its default, and what Termilly fills in', () => {
  const line = usedLine([{ name: 'pod', def: '' }, { name: 'namespace', def: 'default' }, { name: 'branch', def: '' }], { fills: true, prompt: false });
  assert.match(line, /^Uses <code class="sn-var">pod<\/code>, <code class="sn-var">namespace<\/code> \(default if left empty\), <code class="sn-var known">branch<\/code>\./);
  assert.match(line, /Termilly fills in branch\.$/);
  assert.equal(usedLine([], { fills: true, prompt: false }), '');
});

test('Add value offers a command only the values safe in one; a prompt every value', () => {
  const command = knownFor(false).map(k => k.name), prompt = knownFor(true).map(k => k.name);
  assert.ok(command.includes('branch') && !command.includes('selection'));
  assert.ok(prompt.includes('selection') && prompt.length > command.length);
  assert.equal(ASKED_NAME, 'value');
});
