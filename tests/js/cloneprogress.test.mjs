// git clone's progress (js/cloneprogress.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { parseProgress, overallPercent, cloningInto, clonedName, CLONE_STEP } = await import('../../src/Termilly.Desktop/wwwroot/js/cloneprogress.js');

test('a progress line says its step, how far, and for Receiving how much came and how fast', () => {
  assert.deepEqual(parseProgress('Receiving objects:  41% (19845/48211), 212.00 MiB | 8.20 MiB/s'),
    { step: CLONE_STEP.receiving, percent: 41, amount: '212.00 MiB', speed: '8.20 MiB/s' });
  assert.deepEqual(parseProgress('remote: Counting objects: 100% (912/912), done.'), { step: CLONE_STEP.counting, percent: 100, amount: null, speed: null });
  assert.deepEqual(parseProgress('remote: Enumerating objects: 48211, done.'), { step: CLONE_STEP.counting, percent: 0, amount: null, speed: null });
  assert.equal(parseProgress('Resolving deltas:  12% (100/833)')?.step, CLONE_STEP.resolving);
  assert.equal(parseProgress('Updating files:  50% (10/20)')?.step, CLONE_STEP.checkingOut);
});

test('other lines are no progress', () => {
  assert.equal(parseProgress("Cloning into 'shop'..."), null);
  assert.equal(parseProgress('fatal: repository not found'), null);
  assert.equal(parseProgress(''), null);
});

test('the whole clone counts the steps before as done', () => {
  assert.equal(overallPercent(null), 0);
  assert.equal(overallPercent({ step: CLONE_STEP.counting, percent: 100, amount: null, speed: null }), 5);
  assert.equal(overallPercent({ step: CLONE_STEP.receiving, percent: 50, amount: null, speed: null }), 45);
  assert.equal(overallPercent({ step: CLONE_STEP.checkingOut, percent: 100, amount: null, speed: null }), 100);
});

test('git’s first line names the folder', () => {
  assert.equal(cloningInto("Cloning into 'ui-kit'..."), 'ui-kit');
  assert.equal(cloningInto("Cloning into 'D:\\Development\\shop'..."), 'shop');
  assert.equal(cloningInto('Receiving objects: 1%'), null);
});

test('a command line that clones names the repository: its folder, else its address', () => {
  assert.equal(clonedName('git clone https://github.com/acme/ui-kit.git'), 'ui-kit');
  assert.equal(clonedName('git clone --depth 1 -b main git@github.com:acme/shop.git my-shop'), 'my-shop');
  assert.equal(clonedName('cd ~/src && git clone https://github.com/acme/ui-kit.git && cd ui-kit'), 'ui-kit');
  assert.equal(clonedName('git clone -- "https://x/y/z.git"'), 'z');
});

test('other commands clone nothing', () => {
  assert.equal(clonedName('git status'), null);
  assert.equal(clonedName('echo git clone'), null);
  assert.equal(clonedName('git clone'), null);
  assert.equal(clonedName('mygit clone x'), null);
});
