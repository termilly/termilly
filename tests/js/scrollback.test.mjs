import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';
import { readLines, sharedLines, tailLines, invalidateLines } from '../../src/Termilly.Desktop/wwwroot/js/scrollback.js';

/** @param {string[]} rows */
function terminal(rows) {
  let reads = 0;
  /** @type {() => void} */
  let parsed = () => {};
  const active = {
    length: rows.length,
    getLine(/** @type {number} */ i) {
      reads++;
      const row = rows[i];
      return row === undefined ? undefined : { isWrapped: row.startsWith('+'), translateToString: () => row.replace(/^\+/, '') };
    },
  };
  return { buffer: { active }, reads: () => reads, onWriteParsed(/** @type {()=>void} */ fn) { parsed = fn; }, write: () => parsed() };
}

test('tail reads preserve wraps, embedded spaces and empty lines without scanning older output', () => {
  const term = terminal([...Array(5000).fill('older'), 'split ', '+here  ', '', 'end', '', ' ']);
  assert.deepEqual(tailLines(term, 6000, 3), ['split here', '', 'end']);
  assert.ok(term.reads() < 30);
  assert.deepEqual(tailLines(term, 5, 3), readLines(term, 5).slice(-3));
});

test('unchanged scrollback is reused until output, reset or a different row limit', async () => {
  const rows = ['a', 'b', 'c'];
  const term = terminal(rows);
  const read = () => sharedLines(term, 3, () => false);
  const first = await read();
  assert.equal(await read(), first);
  rows[0] = 'changed';
  term.write();
  assert.equal((await read())[0], 'changed');
  const changed = await read();
  invalidateLines(term);
  assert.notEqual(await read(), changed);
  assert.equal((await sharedLines(term, 1, () => false)).length, 1);
});

test('a write during a sliced read cannot mix revisions', async () => {
  const rows = Array(3000).fill('before');
  const term = terminal(rows);
  const pending = sharedLines(term, rows.length, () => false);
  rows.fill('after');
  term.write();
  mock.timers.tick(1);
  assert.ok((await pending).every(line => line === 'after'));
});
