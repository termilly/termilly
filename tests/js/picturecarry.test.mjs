// @ts-check
// Tests for pictures that go along to a new agent (js/picturecopies.js, js/picturecarry.js, js/pictureline.js), with an
// agent's input line made up: it turns a pasted file's path into a picture's mark, as Claude Code and Codex do.
// Run with: node --test tests/js/picturecarry.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { hostAnswers, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { PictureCopies } = await import(`${js}picturecopies.js`);
const { takePictures, typeCarried } = await import(`${js}picturecarry.js`);
const { KEYS, renumbered, removeAllKeys } = await import(`${js}pictureline.js`);

globalThis.FileReader ??= /** @type {any} */ (class {
  async readAsDataURL(/** @type {Blob} */ blob) {
    /** @type {any} */ (this).result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
    /** @type {any} */ (this).onload();
  }
});

const picture = (/** @type {string} */ bytes) => new Blob([bytes], { type: 'image/png' });

/** An agent's line: a pasted path becomes the next picture, a Backspace takes the last step. */
function agentLine(/** @type {number[]} */ pictures = [], next = 1, takes = true) {
  let wrote = () => {};
  /** @type {any} */
  const line = {
    pictures, typed: /** @type {string[]} */ ([]),
    term: () => ({ onWriteParsed: (/** @type {() => void} */ fn) => { wrote = fn; return { dispose() {} }; } }),
    line: () => (line.pictures.length ? line.pictures.map((/** @type {number} */ n) => `[Image #${n}]`).join('') : null),
    row: () => line.line(),
    lineShown: () => true,
    canSend: () => true,
    type(/** @type {string} */ data) {
      line.typed.push(data);
      if (!takes) return;
      if (data.startsWith('\x1b[200~')) line.pictures = [...line.pictures, next++];
      else if (data.includes(KEYS.backspace)) line.pictures = [];
      queueMicrotask(() => wrote());
    },
  };
  return line;
}

const copiesOf = (/** @type {[number, Blob][]} */ list) => {
  const copies = new PictureCopies(() => 5);
  for (const [n, blob] of list) copies.keep(n, blob);
  return copies;
};

beforeEach(() => {
  sentToHost.length = 0;
  hostAnswers({ 'clip:savePicture': m => ({ type: 'clip:pictureSaved', path: `C:\\Temp\\${Buffer.from(m.data, 'base64')}.png` }) });
});

test('a pasted picture is kept under the number it gets, two pasted at once in their order', async () => {
  const copies = new PictureCopies(() => 5);
  const [a, b] = [picture('a'), picture('b')];
  copies.expect(a, []);
  copies.expect(b, []);
  copies.settle([1]);
  copies.settle([1, 2]);
  assert.deepEqual([...(await copies.of([1, 2], 0)).pictures], [[1, a], [2, b]]);
});

test('a picture with no copy, or one older than the last prompt, is missing', async () => {
  const copies = copiesOf([[1, picture('a')]]);
  assert.deepEqual((await copies.of([1, 2], 0)).missing, [2]);
  assert.deepEqual((await copies.of([1], 6)).missing, [1], 'its number may be another picture’s by now');
});

test('one that never came leaves no doubt about the others: they are missing, never mixed up', async () => {
  const copies = new PictureCopies(() => 5);
  const first = copies.expect(picture('a'), []);
  copies.expect(picture('b'), []);
  copies.settle([1]);
  assert.deepEqual((await copies.of([1], 0)).missing, [1]);
  copies.missed(first);
  assert.deepEqual((await copies.of([1], 0)).missing, [1]);
});

test('a removed picture’s copy goes, and Codex’s later ones move down a number', async () => {
  const [a, b, c] = [picture('a'), picture('b'), picture('c')];
  const codex = copiesOf([[1, a], [2, b], [3, c]]);
  codex.removed(1, true);
  assert.deepEqual([...(await codex.of([1, 2], 0)).pictures], [[1, b], [2, c]]);
  const claude = copiesOf([[1, a], [2, b]]);
  claude.removed(1, false);
  assert.deepEqual([...(await claude.of([2], 0)).pictures], [[2, b]]);
});

test('a number used again gets the new picture', async () => {
  const copies = copiesOf([[1, picture('old')]]);
  const now = picture('new');
  copies.expect(now, []);
  copies.settle([1]);
  assert.equal((await copies.of([1], 0)).pictures.get(1), now);
});

test('marks take their pictures’ new numbers, also when these cross', () => {
  assert.equal(renumbered('like [Image #1], not [Image #2] or [Image #9]', new Map([[1, 2], [2, 1]])), 'like [Image #2], not [Image #1] or [Image #9]');
});

test('the keys that remove some pictures leave the words and the others', () => {
  const start = KEYS.left.repeat(6);
  assert.equal(removeAllKeys('[Image #1][Image #2] a', [1, 2]), start + KEYS.right.repeat(2) + KEYS.backspace + start + KEYS.right + KEYS.backspace);
  assert.equal(removeAllKeys('[Image #1]', [2]), null);
  assert.equal(removeAllKeys('[Pasted text #1][Image #1]', [1]), null);
});

test('pictures go to a new agent as files, one after the other, and the prompt names them by their numbers there', async () => {
  const here = agentLine([1, 2]);
  const taken = await takePictures(here, copiesOf([[1, picture('a')], [2, picture('b')]]), { numbers: [1, 2], since: 0, remove: true });
  assert.equal(taken.problem, null);
  assert.deepEqual(here.pictures, [], 'gone from the agent here');
  const there = agentLine([], 4);
  /** @type {string[]} */
  const prompts = [];
  assert.equal(await typeCarried(there, taken, 'Match [Image #2] to [Image #1]', async text => { prompts.push(text); return true; }), true);
  assert.deepEqual(there.typed, ['\x1b[200~C:\\Temp\\a.png\x1b[201~', '\x1b[200~C:\\Temp\\b.png\x1b[201~']);
  assert.deepEqual(prompts, ['Match [Image #5] to [Image #4]']);
});

test('a prompt copied for the user names the files, those without a mark at its end', async () => {
  const taken = await takePictures(agentLine([1, 2]), copiesOf([[1, picture('a')], [2, picture('b')]]), { numbers: [1, 2], since: 0, remove: false });
  assert.equal(taken.withPaths('See [Image #2]'), 'See "C:\\Temp\\b.png"\n"C:\\Temp\\a.png"');
});

test('a prompt that couldn’t go has its pictures back in the agent’s line, with their numbers there, and can go again', async () => {
  const here = agentLine([1], 7);
  const copies = copiesOf([[1, picture('a')]]);
  const taken = await takePictures(here, copies, { numbers: [1], since: 0, remove: true });
  assert.equal(await taken.putBack('Like [Image #1]'), 'Like [Image #7]');
  assert.deepEqual((await copies.of([7], 0)).missing, []);
});

test('pictures left in the agent’s line stay there, and the text as it was', async () => {
  const here = agentLine([1]);
  const taken = await takePictures(here, copiesOf([[1, picture('a')]]), { numbers: [1], since: 0, remove: false });
  assert.equal(await taken.putBack('Like [Image #1]'), 'Like [Image #1]');
  assert.deepEqual(here.typed, []);
});

test('nothing is taken from the line when a picture has no copy, can’t be saved, or its agent has no line to count', async () => {
  const here = agentLine([1, 2]);
  const how = { numbers: [1, 2], since: 0, remove: true };
  const noCopy = await takePictures(here, copiesOf([[1, picture('a')]]), how);
  assert.match(noCopy.problem ?? '', /^Image #2 /);
  hostAnswers({ 'clip:savePicture': () => ({ type: 'clip:pictureSaved', path: null, error: 'The disk is full.' }) });
  const noFile = await takePictures(here, copiesOf([[1, picture('a')], [2, picture('b')]]), how);
  assert.match(noFile.problem ?? '', /The disk is full\.$/);
  assert.deepEqual(here.typed, []);
});

test('an agent that takes no picture in time doesn’t get the prompt without it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const taken = await takePictures(agentLine([1]), copiesOf([[1, picture('a')]]), { numbers: [1], since: 0, remove: false });
  const going = typeCarried(agentLine([], 1, false), taken, 'Look', async () => assert.fail('sent'));
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(60_000);
  assert.equal(await going, false);
});

test('a picture still coming in holds the prompt back, so it isn’t left behind', async () => {
  const copies = new PictureCopies(() => 5);
  copies.expect(picture('a'), []);
  assert.equal(copies.arriving, true);
  const taken = await takePictures(agentLine([]), copies, { numbers: [], since: 0, remove: false });
  assert.match(taken.problem ?? '', /still coming in/);
});

test('pictures that leave the line too late are named by their files in the text, so none is lost', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const taking = takePictures(agentLine([1], 1, false), copiesOf([[1, picture('a')]]), { numbers: [1], since: 0, remove: true });
  for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(60_000);
  const taken = await taking;
  assert.match(taken.problem ?? '', /in time/);
  assert.equal(await taken.putBack(''), '"C:\\Temp\\a.png"');
});

test('of two pasted at once each is awaited, and when only one comes neither copy is trusted', async () => {
  const copies = new PictureCopies(() => 5);
  const a = copies.expect(picture('a'), []);
  const b = copies.expect(picture('b'), []);
  copies.settle([1]);
  assert.deepEqual([copies.came(a), copies.came(b), copies.arriving], [true, false, true]);
  copies.missed(b);
  assert.deepEqual((await copies.of([1], 0)).missing, [1]);
});

test('a picture that comes while an earlier one is removed gets its number', async () => {
  const copies = copiesOf([[1, picture('a')]]);
  const b = picture('b');
  const asked = copies.expect(b, [1]);
  copies.removed(1, true);
  copies.settle([1]);
  assert.equal(copies.came(asked), true);
  assert.equal((await copies.of([1], 0)).pictures.get(1), b);
});

test('after a removal that may still happen no copy is trusted', async () => {
  const copies = copiesOf([[1, picture('a')], [2, picture('b')]]);
  copies.doubt();
  assert.deepEqual((await copies.of([1], 0)).missing, [1]);
});
