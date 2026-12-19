// Tests for a schedule's row in the notification center (src/Termilly.Desktop/wwwroot/js/inboxschedule.js): its last
// line with a button for the whole output, or its last lines with Show all; and the outputs it reads
// (js/scheduleoutputs.js). Run with: node --test tests/js/inboxschedule.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A page for inboxschedule.js and what it imports, so it's loaded before them.
import './domstub.mjs';

const { scheduleEntry, lastLines, OUTPUT_DATA, COPY_OUTPUT_DATA } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxschedule.js');
const { scheduleOutputs } = await import('../../src/Termilly.Desktop/wwwroot/js/scheduleoutputs.js');
const { SETTING_VALUES } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { lastLine, lastLines: LAST_LINES } = SETTING_VALUES.scheduleOutput;

const NOTE = { id: 'r1', title: 'Repo stats: done', detail: 'Forks: 97', failed: false, at: Date.now(), ran: true };
const OUTPUT = '$ node stats.mjs\nReading\nDownloads: 18,402\n\nGitHub stars: 1,284\nForks: 97\n';
const html = (view, note = NOTE) => scheduleEntry(note, { open: false, output: undefined, ...view }).html;

test('the last lines are the ones with something on them, in order', () => {
  assert.deepEqual(lastLines(OUTPUT), ['Downloads: 18,402', 'GitHub stars: 1,284', 'Forks: 97']);
  assert.deepEqual(lastLines('one\n\n'), ['one']);
  assert.deepEqual(lastLines(''), []);
});

test('last line: the row says its last line and has a button for the whole output', () => {
  const row = html({ style: lastLine });
  assert.match(row, /Forks: 97/);
  assert.match(row, new RegExp(`${OUTPUT_DATA}="r1"`));
  assert.doesNotMatch(row, /<pre/);
});

test('a run that never ran (missed, skipped) has no output to show', () => {
  for (const style of [lastLine, LAST_LINES]) assert.doesNotMatch(html({ style, output: OUTPUT }, { ...NOTE, ran: false }), new RegExp(OUTPUT_DATA));
});

test('open, the whole output shows in place of the last line, with Copy and Open run', () => {
  const row = html({ style: lastLine, open: true, output: OUTPUT });
  assert.match(row, /<pre[^>]*>\$ node stats\.mjs\nReading\nDownloads: 18,402\n\nGitHub stars: 1,284\nForks: 97<\/pre>/);
  assert.match(row, new RegExp(`${COPY_OUTPUT_DATA}="r1"`));
  assert.match(row, /Open run/);
});

test('open while the output is read, or when none was kept, says so', () => {
  assert.match(html({ style: lastLine, open: true, output: undefined }), /Loading…/);
  assert.match(html({ style: lastLine, open: true, output: null }), /No output was kept\./);
  assert.doesNotMatch(html({ style: lastLine, open: true, output: null }), new RegExp(COPY_OUTPUT_DATA));
});

test('last lines: the row shows the last three, and Show all with the count when there are more', () => {
  const row = html({ style: LAST_LINES, output: OUTPUT });
  assert.match(row, /<pre[^>]*>Downloads: 18,402\nGitHub stars: 1,284\nForks: 97<\/pre>/);
  assert.match(row, /Show all 6 lines/);
  assert.doesNotMatch(row, /inbox-detail/);
});

test('last lines: three or fewer need no Show all', () => {
  assert.doesNotMatch(html({ style: LAST_LINES, output: 'a\nb\nc' }), new RegExp(OUTPUT_DATA));
});

test('last lines: blank lines left out of the row still get Show all', () => {
  assert.match(html({ style: LAST_LINES, output: 'a\n\nb\nc' }), /Show all 4 lines/);
});

test('last lines: until the output is read, or when none was kept, the row says its last line', () => {
  for (const output of [undefined, null]) assert.match(html({ style: LAST_LINES, output }), /inbox-detail">Forks: 97/);
});

test('the output is shown as text, never as markup', () => {
  const row = html({ style: lastLine, open: true, output: '<img src=x onerror=alert(1)>' });
  assert.match(row, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('an output is read once, and the panel is told when it is here', async () => {
  let reads = 0;
  let told = 0;
  const outputs = scheduleOutputs(async () => { reads++; return 'done'; }, () => { told++; });
  assert.equal(outputs.get('r1'), undefined);
  assert.equal(outputs.get('r1'), undefined);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(outputs.get('r1'), 'done');
  assert.equal(reads, 1);
  assert.equal(told, 1);
});

test('outputs of rows that are gone are forgotten', async () => {
  let reads = 0;
  const outputs = scheduleOutputs(async () => { reads++; return null; }, () => {});
  outputs.get('r1');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(outputs.get('r1'), null);
  outputs.keep(new Set(['r2']));
  outputs.get('r1');
  assert.equal(reads, 2);
});

const bold = row => row.includes('inbox-item unread');

test('a new run is bold, and a click marks it opened', () => {
  const row = html({ style: lastLine });
  assert.ok(bold(row));
  assert.match(row, /data-opened="r1"/);
  assert.equal(scheduleEntry(NOTE, { style: lastLine, open: false, output: undefined }).unread, true);
});

test('an opened run is read: not bold', () => {
  const opened = { ...NOTE, opened: true };
  assert.ok(!bold(html({ style: lastLine }, opened)));
  assert.equal(scheduleEntry(opened, { style: lastLine, open: false, output: undefined }).unread, false);
});
