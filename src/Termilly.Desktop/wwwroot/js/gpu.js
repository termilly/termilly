// @ts-check
// Terminals drawn on the GPU (xterm's WebGL add-on): scrolling and fast output stay smooth where the DOM renderer has
// thousands of elements to redo. A browser keeps only so many WebGL contexts (16 in Chromium; past that it drops the
// oldest), and Termilly can have more terminals than that, so a terminal has one while it's on screen and gives it
// back a little after it's hidden. A lost context (a driver reset, sleep) falls back to the DOM renderer, and comes
// back while the terminal shows, a few times at most. Settings › Appearance › GPU rendering turns it all off, and
// see-through terminals (a picture, Theme gradient, the desktop through them) draw on the DOM renderer.
//
// The GPU draws each character in a cell of whole device pixels, rounding the font's width down (Consolas at 14px:
// 7.7 becomes 7, and the letters crowd). A pixel of letter spacing, centred, makes it the nearest whole width instead
// (8); the terminal then fits its columns again. Back on the DOM renderer, which keeps the exact width, it goes.

import { atlasWatcher } from './gpuatlas.js';
import { observeVisibility } from './gpuvisibility.js';
import { state } from './store.js';
import { clearTerminals } from './backgrounds.js';

/** A hidden terminal keeps its context this long (switching back and forth needn't rebuild it). */
const RELEASE_AFTER_MS = 10_000;
/** The most contexts in use at once, well under the browser's own limit. */
const MAX_CONTEXTS = 12;
/** A terminal whose context was lost this many times stays on the DOM renderer. */
const MAX_LOSSES = 3;
/** After a lost context, it tries again this much later (the GPU may be resetting). */
const RETRY_MS = 1000;

/**
 * A terminal's GPU state: its add-on while it has one, whether it's on screen, its release timer, how often its
 * context was lost, and when it last showed (the longest hidden gives its context up first).
 * @typedef {{ term: any, fit: () => void, addon: any, visible: boolean, timer: number, losses: number, shownAt: number, stop: () => void }} Gpu
 */

/** @type {Map<string, Gpu>} */
const gpus = new Map();

/** Whether this page can draw with WebGL 2 at all: asked the first time it matters, so Low memory never wakes the GPU. */
let supported = /** @type {boolean | null} */ (null);
const canDraw = () => {
  if (supported === null) {
    try {
      supported = !!document.createElement('canvas').getContext('webgl2');
    } catch {
      supported = false;
    }
  }
  return supported;
};

/**
 * Low memory as the browser started with it: the browser takes it only at start (BrowserArguments.cs), so turning it
 * off doesn't bring WebGL back before a restart. Without the GPU, WebGL is emulated on the CPU and costs more memory
 * than the DOM renderer (measured: 537 MB against 253 MB for the page with 9 full terminals).
 */
let startedLowMemory = /** @type {boolean | null} */ (null);
const lowMemory = () => (startedLowMemory ??= !!state.settings.terminal.lowMemory);

/**
 * Whether terminals draw on the GPU. Not in Low memory, nor while they're see-through (js/backgrounds.js): the GPU draws
 * each letter on nothing then, and blended over what's behind it comes out thinner and lighter than the page's own text
 * in the same colour (the Compact view beside it); the DOM renderer draws it as the page does.
 */
const wanted = () => state.settings.terminal.gpuRendering !== false && !lowMemory() && !clearTerminals() && canDraw();

/**
 * The letter spacing (whole device pixels) that rounds the GPU's cells to the nearest width rather than down; none
 * on the DOM renderer.
 * @param {Gpu} g
 */
function spacing(g) {
  const width = g.term._core?._charSizeService?.width;
  if (!g.addon || !width) return 0;
  const device = width * devicePixelRatio;
  return Math.round(device) - Math.floor(device);
}

/**
 * Sets the spacing the renderer needs (after a font, its size or the screen's scale changed) and fits the columns to it.
 * @param {Gpu} g
 */
function fitWidth(g) {
  const extra = spacing(g);
  if (g.term.options.letterSpacing === extra) return;
  g.term.options.letterSpacing = extra;
  if (g.visible) g.fit();
}

/**
 * The add-on (0.19.0) never stops its cursor's blink timer when it goes, and the running timer keeps the whole
 * renderer: its WebGL context, the atlas it drew from and the terminal. Stopped here; an add-on without one needs none.
 * @param {any} addon
 */
const stopBlinkTimer = addon => addon._renderer?._cursorBlinkStateManager?.dispose();

/** @param {Gpu} g */
function release(g) {
  clearTimeout(g.timer);
  if (!g.addon) return;
  const addon = g.addon;
  g.addon = null;
  try {
    addon.dispose(); // the DOM renderer takes over
  } catch {
    // a context already lost can throw as it goes; the terminal draws either way
  } finally {
    stopBlinkTimer(addon);
  }
  fitWidth(g); // the DOM renderer keeps the font's own width
  if (g.visible) g.fit(); // its cells are its own size, even where the spacing stayed the same
}

/** The drawing option changed and put back to make the add-on take a new atlas: no frame is drawn in between. */
const ATLAS_OPTION = 'drawBoldTextInBrightColors';

/**
 * Starts the glyph atlas afresh (js/gpuatlas.js). The add-on can't empty its atlas, but takes a new one when a drawing
 * option changes, and the old one goes with the last terminal that drew from it. So the option changes on every
 * terminal on the GPU, then goes back: the atlas they end on is new, and the option as it was. It takes a few
 * milliseconds, where giving each terminal a new add-on (a new WebGL context) took 40 to 110 ms a terminal.
 */
function startAtlasAfresh() {
  const using = [...gpus.values()].filter(g => g.addon);
  const was = new Map(using.map(g => [g, !!g.term.options[ATLAS_OPTION]]));
  for (const g of using) g.term.options[ATLAS_OPTION] = !was.get(g);
  for (const g of using) g.term.options[ATLAS_OPTION] = was.get(g);
}

const INTERACTION_MS = 100;
let lastInteraction = -Infinity;
export function noteGpuInteraction() {
  lastInteraction = performance.now();
}
const watchAtlas = atlasWatcher(startAtlasAfresh, () => performance.now() - lastInteraction < INTERACTION_MS);

// A fast GPU restart never fires the add-on's onContextLoss (it waits three
// seconds). xterm rejoins an atlas still owned by other panes, even if its
// canvas lost the pixels. Rebuild after xterm's own restoration handlers run.
let recovering = false;
function restored() {
  if (recovering) return;
  recovering = true;
  setTimeout(() => {
    recovering = false;
    startAtlasAfresh();
  }, 0);
}

/** Makes room under the cap: the terminal hidden longest gives its context up. */
function makeRoom() {
  const using = [...gpus.values()].filter(g => g.addon);
  if (using.length < MAX_CONTEXTS) return;
  const hidden = using.filter(g => !g.visible).sort((a, b) => a.shownAt - b.shownAt);
  if (hidden[0]) release(hidden[0]);
}

/** @param {Gpu} g */
function attach(g) {
  if (g.addon || !g.visible || !wanted() || g.losses >= MAX_LOSSES) return;
  makeRoom();
  if ([...gpus.values()].filter(other => other.addon).length >= MAX_CONTEXTS) return; // all on screen: the DOM it is
  try {
    const addon = new WebglAddon.WebglAddon();
    addon.onContextLoss(() => {
      if (g.addon !== addon) return;
      g.losses++;
      release(g);
      setTimeout(() => attach(g), RETRY_MS);
    });
    watchAtlas(addon); // it stops with the add-on, whose events go when it does
    g.term.loadAddon(addon);
    g.addon = addon;
    requestAnimationFrame(() => { // the font is measured by then
      fitWidth(g);
      if (g.visible) g.fit(); // its cells are whole device pixels, even where the spacing stayed the same
    });
  } catch {
    g.losses = MAX_LOSSES; // no WebGL for this one: it stays on the DOM renderer
  }
}

/**
 * Follows a terminal on screen: the GPU while it shows, the DOM renderer a little after it's hidden.
 * @param {Tab} tab
 * @param {any} term xterm, open in the tab's view
 * @param {() => void} fit fits its columns and rows to its pane
 */
export function wireGpu(tab, term, fit) {
  if (lowMemory() || !canDraw()) return;
  term.onScroll(() => {
    const buffer = term.buffer.active;
    if (buffer.viewportY < buffer.baseY) noteGpuInteraction();
  });
  const body = /** @type {TabView} */ (tab.view).body;
  /** @type {Gpu} */
  const g = { term, fit, addon: null, visible: false, timer: 0, losses: 0, shownAt: 0, stop: () => {} };
  // Context events don't bubble. The terminal element follows its canvas into detached windows.
  term.element.addEventListener('webglcontextrestored', restored, true);
  watch(g, body);
  gpus.set(tab.id, g);
}

/**
 * Watches whether `body` is on screen, from the window it's in: another window's observer never sees it (a detached
 * terminal would give its context up and, on WebKitGTK, draw nothing; back in the main window it never came back).
 * @param {Gpu} g
 * @param {HTMLElement} body
 */
function watch(g, body) {
  g.stop();
  g.visible = false;
  g.stop = observeVisibility(body, visible => {
    g.visible = visible;
    clearTimeout(g.timer);
    if (visible) {
      g.shownAt = Date.now();
      attach(g);
    } else {
      g.timer = setTimeout(() => release(g), RELEASE_AFTER_MS);
    }
  });
}

/**
 * A terminal moved into another window (its own, or the main one again): it's watched from there, and draws on a
 * context made afresh (one made for another window's page may not draw in this one).
 * @param {Tab} tab
 */
export function followGpu(tab) {
  const g = gpus.get(tab.id);
  if (!g) return;
  release(g);
  g.losses = 0;
  watch(g, /** @type {TabView} */ (tab.view).body);
}

/**
 * A terminal closes: its context goes with it.
 * @param {Tab} tab
 */
export function dropGpu(tab) {
  const g = gpus.get(tab.id);
  if (!g) return;
  g.stop();
  g.visible = false;
  g.term.element?.removeEventListener('webglcontextrestored', restored, true);
  release(g);
  gpus.delete(tab.id);
}

/** The settings changed (this one, or the font): every terminal on screen takes the GPU, or all give it back. */
export function applyGpu() {
  for (const g of gpus.values()) {
    if (wanted()) attach(g);
    else release(g);
  }
  requestAnimationFrame(() => { for (const g of gpus.values()) fitWidth(g); });
}

// Moved to a screen with another scale: the whole pixels are other ones.
matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', function rescaled() {
  for (const g of gpus.values()) fitWidth(g);
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', rescaled, { once: true });
}, { once: true });

/** Whether a terminal draws on the GPU now (tests, and the setting's note). @param {Tab} tab */
export const onGpu = tab => !!gpus.get(tab.id)?.addon;
