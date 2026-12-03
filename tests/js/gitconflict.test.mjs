// Tests for the merge conflict model (src/Termilly.Desktop/wwwroot/js/gitconflict.js, #113): what each conflict is
// settled to (a side, both, single lines, or text typed), and the file written from that, with git's markers kept for
// what's left. Run with: node --test tests/js/gitconflict.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newChoices, isSettled, allSettled, take, keepSide, toggleLine, edit, chosenLines, fileText, conflictsOf, sideNames, SIDE_TAKE,
} from '../../src/Termilly.Desktop/wwwroot/js/gitconflict.js';

/** teams.css, cut down: a line both agree on, the conflict, two more lines. */
const file = () => ({
  path: 'a.css', oursLabel: 'HEAD', theirsLabel: 'release/1.11.0.local', version: 'v1',
  parts: [
    { same: ['one'] },
    { ours: ['/* you */', '.you { r: 8px }'], theirs: ['/* squares */', '.sq { r: 4px }', '.you { bg }'] },
    { same: ['three', 'four'] },
  ],
});

test('a new file has one choice per conflict, none settled', () => {
  const choices = newChoices(file());
  assert.equal(choices.length, 1);
  assert.equal(isSettled(choices[0]), false);
  assert.equal(allSettled(choices), false);
  assert.deepEqual(conflictsOf(file()).map(c => c.index), [1]);
});

test('an unsettled conflict is written back with git\'s own markers and labels', () => {
  assert.equal(fileText(file(), newChoices(file())),
    'one\n<<<<<<< HEAD\n/* you */\n.you { r: 8px }\n=======\n/* squares */\n.sq { r: 4px }\n.you { bg }\n>>>>>>> release/1.11.0.local\nthree\nfour\n');
});

test('taking a side, or both (the HEAD side first), settles it', () => {
  const f = file();
  const [choice] = newChoices(f);
  take(choice, f.parts[1], SIDE_TAKE.theirs);
  assert.deepEqual(chosenLines(f.parts[1], choice), ['/* squares */', '.sq { r: 4px }', '.you { bg }']);
  take(choice, f.parts[1], SIDE_TAKE.both);
  assert.deepEqual(chosenLines(f.parts[1], choice), ['/* you */', '.you { r: 8px }', '/* squares */', '.sq { r: 4px }', '.you { bg }']);
  assert.equal(fileText(f, [choice]), 'one\n/* you */\n.you { r: 8px }\n/* squares */\n.sq { r: 4px }\n.you { bg }\nthree\nfour\n');
  assert.equal(allSettled([choice]), true);
});

test('Keep these lines adds a side, and takes it away again when it was all kept', () => {
  const f = file();
  const [choice] = newChoices(f);
  keepSide(choice, f.parts[1], SIDE_TAKE.ours);
  keepSide(choice, f.parts[1], SIDE_TAKE.theirs);
  assert.equal(chosenLines(f.parts[1], choice).length, 5);
  keepSide(choice, f.parts[1], SIDE_TAKE.ours);
  assert.deepEqual(chosenLines(f.parts[1], choice), ['/* squares */', '.sq { r: 4px }', '.you { bg }']);
  keepSide(choice, f.parts[1], SIDE_TAKE.theirs);
  assert.equal(isSettled(choice), false);
});

test('single lines picked by their numbers keep the file\'s order: the HEAD side\'s, then the other\'s', () => {
  const f = file();
  const [choice] = newChoices(f);
  toggleLine(choice, SIDE_TAKE.theirs, 2);
  toggleLine(choice, SIDE_TAKE.ours, 0);
  assert.deepEqual(chosenLines(f.parts[1], choice), ['/* you */', '.you { bg }']);
  toggleLine(choice, SIDE_TAKE.ours, 0);
  assert.deepEqual(chosenLines(f.parts[1], choice), ['.you { bg }']);
});

test('text typed in the result wins over what was picked, till a side is taken again', () => {
  const f = file();
  const [choice] = newChoices(f);
  take(choice, f.parts[1], SIDE_TAKE.ours);
  edit(choice, '/* you */\n.you { r: calc(8px * var(--corners)) }');
  assert.deepEqual(chosenLines(f.parts[1], choice), ['/* you */', '.you { r: calc(8px * var(--corners)) }']);
  take(choice, f.parts[1], SIDE_TAKE.theirs);
  assert.equal(chosenLines(f.parts[1], choice).length, 3);
});

test('typing the result empty settles it to nothing: both sides\' lines go', () => {
  const f = file();
  const [choice] = newChoices(f);
  edit(choice, '');
  assert.equal(isSettled(choice), true);
  assert.equal(fileText(f, [choice]), 'one\nthree\nfour\n');
});

test('the sides are named for a team run\'s folder (the team\'s branch is checked out there) and for your own', () => {
  assert.deepEqual(sideNames(true), { ours: 'The team\'s', theirs: 'Yours' });
  assert.deepEqual(sideNames(false), { ours: 'Yours', theirs: 'Incoming' });
});

test('an agent\'s answer reads as its reason, then the lines after the --- line, without code fences', async () => {
  const { readSuggestion } = await import('../../src/Termilly.Desktop/wwwroot/js/gitconflict.js');
  assert.deepEqual(readSuggestion('Keep both: the squares need the old rule.\n---\n```css\n.you { r: 8px }\n.sq { r: 4px }\n```\n'),
    { why: 'Keep both: the squares need the old rule.', lines: ['.you { r: 8px }', '.sq { r: 4px }'] });
  assert.deepEqual(readSuggestion('.only { lines }'), { why: '', lines: ['.only { lines }'] });
});
