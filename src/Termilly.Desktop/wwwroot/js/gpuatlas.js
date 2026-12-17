// @ts-check
// The WebGL add-on keeps every glyph it has drawn (a character in its colours) in its atlas and never lets one go:
// when it has all the pages it may have, it merges four into a larger one, up to the GPU's largest texture (16384px:
// 1 GB a page), and every terminal's context holds its own copy of them. Text in ever-new colours (an agent's animated
// line) so fills memory without end: measured, 31 GB in the browser's GPU process after a night. A full set of
// first-size pages holds some 70,000 glyphs, far more than a screen shows, and is the cue to start the atlas afresh
// (js/gpu.js): what's on screen is drawn into a new one.

/** The width the add-on makes its atlas pages; a wider one is four full pages merged. */
export const ATLAS_PAGE_PX = 512;
/** The pages an atlas may fill here. The add-on merges at a page a texture unit (32 at most), and WebGL 2 has 16 at least. */
export const ATLAS_PAGES = 16;
/** Give the last scroll or resize a chance to paint. A second page allocation forces an immediate reset. */
const RESET_PAUSE_MS = 100;

/** A page of an atlas, as far as it matters here. @typedef {{ width: number }} AtlasPage */
/** @typedef {{ dispose(): void }} Watching */
/**
 * An add-on as far as its atlas goes: told the first page of an atlas it takes, and every page added while it has it.
 * @typedef {{
 *   onChangeTextureAtlas: (listener: (first: AtlasPage) => void) => Watching,
 *   onAddTextureAtlasCanvas: (listener: (page: AtlasPage) => void) => Watching,
 * }} AtlasOwner
 */

/**
 * Watches add-ons' atlases, and calls `startAfresh` when one is full: it has all its pages, or (should the add-on
 * merge sooner than expected) a merged one. Once however many terminals share the atlas (each reports the same page),
 * and after the frame that added the page, never inside it.
 * @param {() => void} startAfresh
 * @param {() => boolean} interacting
 * @returns {(addon: AtlasOwner) => Watching} watches an add-on; the result stops that
 */
export function atlasWatcher(startAfresh, interacting = () => false) {
  // An atlas's pages, under its first one: a terminal that joins a shared atlas late is told of the first page only.
  /** @type {WeakMap<AtlasPage, Set<AtlasPage>>} */
  const pagesOf = new WeakMap();
  let due = false;
  let timer = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
  let urgent = false;
  const reset = () => {
    clearTimeout(timer);
    timer = undefined;
    urgent = false;
    startAfresh();
  };
  /** @param {boolean} overflow */
  const full = overflow => {
    urgent ||= overflow;
    if (due) return;
    due = true;
    queueMicrotask(() => {
      due = false;
      if (urgent || !interacting()) reset();
      else timer ??= setTimeout(reset, RESET_PAUSE_MS);
    });
  };
  return addon => {
    /** @type {Set<AtlasPage> | undefined} */
    let pages;
    const changed = addon.onChangeTextureAtlas(first => {
      pages = pagesOf.get(first) ?? new Set([first]);
      pagesOf.set(first, pages);
    });
    const added = addon.onAddTextureAtlasCanvas(page => {
      pages?.add(page);
      const count = pages?.size ?? 0;
      if (page.width > ATLAS_PAGE_PX || count > ATLAS_PAGES) full(true);
      else if (count === ATLAS_PAGES) full(false);
    });
    return { dispose: () => { changed.dispose(); added.dispose(); } };
  };
}
