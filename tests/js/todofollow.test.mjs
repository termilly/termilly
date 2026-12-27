import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceFollower } from '../../src/Termilly.Desktop/wwwroot/js/todofollow.js';

function setup() {
  const world = { on: true, source: 'w1/t1', front: 'list1', shown: [] };
  const follower = sourceFollower({
    enabled: () => world.on,
    source: () => world.source,
    front: () => world.front,
    show: ref => world.shown.push(ref),
  });
  return { world, follower };
}

test('another terminal or workspace selected switches the list', () => {
  const { world, follower } = setup();
  follower.changed();
  Object.assign(world, { source: 'w1/t2', front: 'list2' });
  follower.changed();
  assert.deepEqual(world.shown, ['list1', 'list2']);
});

test('the same selection leaves a list picked by hand alone', () => {
  const { world, follower } = setup();
  follower.changed();
  follower.changed();
  assert.deepEqual(world.shown, ['list1']);
});

test('off, nothing switches; turned on, it goes to the selected one at once', () => {
  const { world, follower } = setup();
  world.on = false;
  follower.changed();
  assert.deepEqual(world.shown, []);
  world.on = true;
  follower.changed();
  assert.deepEqual(world.shown, [], 'nothing was selected since');
  follower.now();
  assert.deepEqual(world.shown, ['list1']);
});

test('nothing selected leaves the list as it is', () => {
  const { world, follower } = setup();
  world.front = null;
  follower.changed();
  assert.deepEqual(world.shown, []);
});
