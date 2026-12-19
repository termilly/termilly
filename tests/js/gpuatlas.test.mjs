import test from 'node:test';
import assert from 'node:assert/strict';
import { ATLAS_PAGE_PX, ATLAS_PAGES, atlasWatcher } from '../../src/Termilly.Desktop/wwwroot/js/gpuatlas.js';

/** An event as the add-on has them: `on` listens (the result stops that), `fire` tells the listeners. */
function fakeEvent() {
  const listeners = new Set();
  return {
    on(listener) {
      listeners.add(listener);
      return { dispose: () => listeners.delete(listener) };
    },
    fire: value => { for (const listener of [...listeners]) listener(value); },
  };
}

/** An atlas shared by add-ons, as the WebGL add-on's: it starts with one page; `take` gives it to an add-on. */
function fakeAtlas() {
  const pages = [{ width: ATLAS_PAGE_PX }];
  const owners = new Set();
  return {
    take(addon) {
      owners.add(addon);
      addon.changed.fire(pages[0]);
    },
    addPage(width = ATLAS_PAGE_PX) {
      const page = { width };
      pages.push(page);
      for (const addon of owners) addon.added.fire(page);
    },
    fill() { while (pages.length < ATLAS_PAGES) this.addPage(); },
  };
}

function fakeAddon() {
  const changed = fakeEvent(), added = fakeEvent();
  return { changed, added, onChangeTextureAtlas: changed.on, onAddTextureAtlasCanvas: added.on };
}

const afterTask = () => new Promise(resolve => setTimeout(resolve, 0));

/** A watcher counting how often it started an atlas afresh, and an add-on it watches on `atlas`. */
function watching(atlas = fakeAtlas()) {
  const count = { started: 0 };
  const watch = atlasWatcher(() => count.started++);
  const join = () => {
    const addon = fakeAddon();
    const stop = watch(addon);
    atlas.take(addon);
    return { addon, stop };
  };
  return { atlas, count, join };
}

test('an atlas with room for more pages is left alone', async () => {
  const { atlas, count, join } = watching();
  join();
  for (let page = 2; page < ATLAS_PAGES; page++) atlas.addPage();
  await afterTask();
  assert.equal(count.started, 0);
});

test('an atlas with all its pages starts afresh once, after the frame that filled it, however many terminals share it', async () => {
  const { atlas, count, join } = watching();
  join();
  join();
  join();
  atlas.fill();
  assert.equal(count.started, 0, 'not inside the frame being drawn');
  await afterTask();
  assert.equal(count.started, 1);
});

test('a terminal that joined a shared atlas late still sees it fill', async () => {
  const { atlas, count, join } = watching();
  const early = join();
  for (let page = 2; page < ATLAS_PAGES; page++) atlas.addPage();
  join();
  early.stop.dispose(); // hidden since: only the late one is left to tell
  atlas.addPage();
  await afterTask();
  assert.equal(count.started, 1);
});

test('the atlas taken after a fresh start is counted from its own first page', async () => {
  const { atlas, count, join } = watching();
  const { addon } = join();
  atlas.fill();
  await afterTask();
  const next = fakeAtlas();
  next.take(addon);
  next.addPage();
  await afterTask();
  assert.equal(count.started, 1);
  next.fill();
  await afterTask();
  assert.equal(count.started, 2);
});

test('a merged page starts the atlas afresh whatever the count', async () => {
  const { atlas, count, join } = watching();
  join();
  atlas.addPage(2 * ATLAS_PAGE_PX);
  await afterTask();
  assert.equal(count.started, 1);
});

test('an add-on no longer watched starts nothing', async () => {
  const { atlas, count, join } = watching();
  join().stop.dispose();
  atlas.fill();
  await afterTask();
  assert.equal(count.started, 0);
});

test('scrolling defers the reset briefly, but another allocation forces it immediately', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let resets = 0;
  const watch = atlasWatcher(() => resets++, () => true);
  const addon = fakeAddon();
  watch(addon);
  for (const overflow of [true, false]) {
    const atlas = fakeAtlas();
    atlas.take(addon);
    atlas.fill();
    await Promise.resolve();
    assert.equal(resets, 0);
    if (overflow) {
      atlas.addPage();
      await Promise.resolve();
      assert.equal(resets, 1);
    }
    t.mock.timers.tick(200);
    assert.equal(resets, 1);
    resets = 0;
  }
});
