// @ts-check
// A commit's (or a pull request's) files under its list of them, all in the page's one scroll: from a file's diff straight into the
// next one's, the list marking the file at the top; a click on one goes to it. Only the files near what's in view are
// asked for and drawn, and the ones far from it are let go of, so a commit with hundreds of files scrolls as well as
// a small one. What's in view stays where it is while the files over it load.

import { PAGE } from './protocol.js';
import { on, EVENTS } from './store.js';
import { targetOf } from './dom.js';
import { els, SIDE, isOpen, detailScroller } from './gitwindowparts.js';
import { gw, ask, repoNow } from './gitwindowstate.js';
import { searching } from './gitsearch.js';
import { fileBarHtml, barClicked, foldBar, FOLD } from './gitfilebar.js';
import { drawDiff } from './gitdiffview.js';

/** @typedef {import('./gitwindowstate.js').CommitDetail} CommitDetail */
/** @typedef {import('./gitwindowstate.js').CommitFile} CommitFile */
/** @typedef {import('./gitwindowstate.js').DiffState} DiffState */
/** A file's place in the view: from the view's top. @typedef {{ top: number, bottom: number }} Place */

/** What scrolls: a commit's page (its message, its files, their diffs); and the part of it with the diffs. */
export const COMMIT_PAGE = '.gw-commit-page';
export const FILE_DIFFS = '.gw-commit-diff';
/** A file is loaded this many views before it's reached, and let go of this many away. */
const LOAD_VIEWS = 1;
const KEEP_VIEWS = 4;
/** Files asked for at a time: each is git at work. */
const ASK_AT_ONCE = 3;
/** The height a file is taken to have until it's drawn: its head, its rows with a few around them, up to a limit. */
const GUESS_HEAD_PX = 44;
const GUESS_ROW_PX = 20;
const GUESS_AROUND_ROWS = 8;
const GUESS_MAX_ROWS = 400;
/** How far off a place may be and still count as there: places are fractions of a pixel. */
const NEAR_PX = 1;

/**
 * A file's place, its diff while it's drawn, how tall it was last, whether it's folded, and the folds opened in it.
 * @typedef {{ el: HTMLElement, file: CommitFile, state: DiffState | null, asked: boolean, tall: number, folded: boolean,
 *   expanded: Set<string> }} FileDiff
 */
/**
 * What's shown; `picked` is the file clicked, `aim` what is kept in place for it until the user scrolls, `scrolledTo`
 * where it was scrolled from here (null once the user scrolls), `down` which way the user went, and `over` how much of
 * the page (whose scroll it is) stands over the files.
 * @type {{ slot: HTMLElement, page: HTMLElement, over: number, list: HTMLElement, commit: CommitDetail, files: FileDiff[], picked: number,
 *   aim: (() => void) | null, scrolledTo: number | null, down: boolean, last: number, asking: number, queued: boolean } | null}
 */
let shown = null;

/** @param {Pick<CommitFile, 'added' | 'removed'>} file */
export const guessHeight = file => GUESS_HEAD_PX
  + GUESS_ROW_PX * Math.min(GUESS_MAX_ROWS, (file.added ?? 0) + (file.removed ?? 0) + GUESS_AROUND_ROWS);

/**
 * The file at the view's top; at the end the last one, which may be too short to get there. -1 with no files.
 * @param {Place[]} places
 * @param {number} height the view's
 */
export function fileInView(places, height) {
  if (!places.length) return -1;
  const last = places.length - 1;
  if (places[last].bottom <= height + NEAR_PX && places[0].top < -NEAR_PX) return last;
  return Math.max(0, places.findLastIndex(p => p.top <= NEAR_PX));
}

/**
 * The file that stays where it is while file `i` gets its lines: the first one that starts in view, but file `i` itself
 * when it was being read on into, or its first lines would go by unseen.
 * @param {Place[]} all
 * @param {number} height the view's
 * @param {number} i
 * @param {boolean} down whether the user was scrolling down
 */
export function fileToHold(all, height, i, down) {
  if (down && all[i].top < 0 && all[i].bottom > 0) return i;
  const starts = all.findIndex(p => p.top >= 0 && p.top < height);
  return starts < 0 ? fileInView(all, height) : starts;
}

/**
 * How much taller the files wholly over the view became.
 * @param {number} top the first file's, from the view's top
 * @param {{ was: number, is: number }[]} heights every file's
 */
export function grownAbove(top, heights) {
  let bottom = top, grown = 0;
  for (const { was, is } of heights) {
    bottom += was;
    if (bottom > 0) break;
    grown += is - was;
  }
  return grown;
}

/** Whether it's on the screen: folded away in a column, or left for something else, it has no places. */
const isShown = () => !!shown?.files.length && shown.slot.isConnected && shown.slot.getClientRects().length > 0;
const scroller = () => detailScroller(/** @type {NonNullable<typeof shown>} */ (shown).page);
/** How much of the page stands over the files: the commit's message, its checks once they're in, the list. */
function heightOver() {
  const { page, slot } = /** @type {NonNullable<typeof shown>} */ (shown);
  return slot.getBoundingClientRect().top - /** @type {Element} */ (page.firstElementChild).getBoundingClientRect().top;
}

/** @returns {Place[]} */
function places() {
  const { files } = /** @type {NonNullable<typeof shown>} */ (shown);
  const { top } = scroller().getBoundingClientRect();
  return files.map(({ el }) => {
    const r = el.getBoundingClientRect();
    return { top: r.top - top, bottom: r.bottom - top };
  });
}

/** Marks a file in the list over the diffs. @param {number} i */
function markFile(i) {
  const { list } = /** @type {NonNullable<typeof shown>} */ (shown);
  for (const row of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll('[data-commit-file]'))) {
    row.classList.toggle('selected', Number(row.dataset.commitFile) === i);
  }
}

/** Marks the file at the view's top. */
const markInView = () => markFile(fileInView(places(), scroller().clientHeight));

/** Changes the scroll from here, so it isn't taken for the user's. @param {() => void} scroll */
function scrollHere(scroll) {
  scroll();
  if (shown) shown.scrolledTo = scroller().scrollTop;
}

/** Scrolls so a file's head is at the top. @param {number} i */
const toFile = i => scrollHere(() => { scroller().scrollTop += places()[i].top; });

/**
 * Runs `change`, which changes files' heights, with the file `anchor` staying where it is: its top, or its end when
 * it's over the view.
 * @param {number} anchor
 * @param {() => void} change
 * @param {number} [over] where the view starts, for that
 */
function inPlace(anchor, change, over = 0) {
  const before = places()[anchor], edge = before.bottom <= over ? 'bottom' : 'top';
  change();
  scrollHere(() => { scroller().scrollTop += places()[anchor][edge] - before[edge]; });
}

/** @param {FileDiff} f */
const heightOf = f => f.el.getBoundingClientRect().height;

/** Draws a file, and what a search found in it marked: the first mark. @param {FileDiff} f @returns {Element | null} */
function draw(f) {
  f.el.style.height = '';
  const { activeElement } = f.el.ownerDocument;
  const hadKeys = !!activeElement?.matches(FOLD) && f.el.contains(activeElement);
  const mark = drawDiff(/** @type {DiffState} */ (f.state));
  // Folded with the keyboard while its lines were on their way: the button drawn again is still the one in use.
  if (hadKeys) /** @type {HTMLElement | null} */ (f.el.querySelector(FOLD))?.focus({ preventScroll: true });
  f.tall = heightOf(f);
  return mark;
}

/** A file not drawn, its diff let go of: its bar, and unless it's folded as tall as it was or is likely to be. @param {FileDiff} f @param {number} height */
function putAway(f, height) {
  f.state = null;
  f.asked = false;
  f.el.innerHTML = fileBarHtml({ ...f.file, folded: f.folded });
  holdHeight(f, height);
}

/** @param {FileDiff} f @param {number} height while it's open and not drawn */
function holdHeight(f, height) {
  const held = !f.folded && !f.state;
  f.el.style.height = held ? `${height}px` : '';
  // Measured only where it isn't known: a commit's hundreds of files are put in at once.
  f.tall = held ? height : heightOf(f);
}

/**
 * Folds a file under its bar, or opens it; one whose bar stood at the top over its lines starts there then.
 * @param {number} i
 * @param {Element} bar
 */
function fold(i, bar) {
  const now = /** @type {NonNullable<typeof shown>} */ (shown), f = now.files[i], { top } = places()[i];
  f.folded = !f.folded;
  if (f.state) f.state.folded = f.folded;
  foldBar(bar, f.folded);
  holdHeight(f, guessHeight(f.file));
  now.aim = null;
  scrollHere(() => { scroller().scrollTop += places()[i].top - Math.max(top, 0); });
  fillSoon();
}

/** A file's diff is in: drawn with what's in view staying there, or the file picked staying at the top. @param {number} i */
function drawLoaded(i) {
  const now = /** @type {NonNullable<typeof shown>} */ (shown);
  const f = now.files[i];
  if (now.aim) {
    const mark = draw(f);
    if (mark && i === now.picked) now.aim = () => mark.scrollIntoView({ block: 'center' });
    scrollHere(now.aim);
    return;
  }
  const all = places(), { clientHeight } = scroller(), hold = fileToHold(all, clientHeight, i, now.down);
  // Past the last file, in a column, are the commits after this one: with them in view, its end stays.
  const past = hold === all.length - 1 && all[hold].top < 0 && all[hold].bottom < clientHeight - NEAR_PX;
  inPlace(hold, () => draw(f), past ? clientHeight : 0);
  markInView();
}

/** @param {number} i */
async function load(i) {
  const now = /** @type {NonNullable<typeof shown>} */ (shown);
  const { files, commit } = now, f = files[i];
  f.asked = true;
  now.asking++;
  const request = { root: repoNow().root, path: f.file.path, oldPath: f.file.oldPath ?? null, side: SIDE.commit, hash: commit.hash, since: commit.since };
  /** @type {import('./gitwindowstate.js').GitDiff} */
  let data;
  try {
    data = await ask(PAGE.gitviewDiff, request);
  } catch (e) {
    data = { path: f.file.path, error: /** @type {Error} */ (e).message };
  }
  now.asking--;
  if (shown !== now || !now.slot.isConnected) return;
  f.state = { request, data, expanded: f.expanded, target: f.el, label: null, folded: f.folded, find: searching() ? { line: 0, wholeFile: false } : null };
  drawLoaded(i);
  fillSoon();
}

/** Loads the files near the view, the nearest first, and lets go of the ones far from it. */
function fill() {
  if (!shown || !isShown()) return; // its size changes when it is
  const height = scroller().clientHeight;
  const { files } = shown;
  const away = places().map((p, i) => ({ i, tall: p.bottom - p.top, by: Math.max(p.top - height, -p.bottom, 0) }));
  for (const { i, tall, by } of away) if (files[i].state && by > KEEP_VIEWS * height) putAway(files[i], tall);
  for (const { i } of away.filter(a => a.by <= LOAD_VIEWS * height).sort((a, b) => a.by - b.by)) {
    if (!files[i].asked && shown.asking < ASK_AT_ONCE) void load(i);
  }
}

/** Once a frame at most, on the clock of the window it's in: another window's may stand still. */
function fillSoon() {
  const now = shown;
  if (!now || now.queued) return;
  now.queued = true;
  (now.slot.ownerDocument.defaultView ?? window).requestAnimationFrame(() => {
    now.queued = false;
    if (shown === now) fill();
  });
}

/** @param {Event} e */
function scrolled(e) {
  if (!shown || !isShown() || e.target !== scroller()) return;
  const { scrollTop } = scroller();
  if (shown.scrolledTo === null || Math.abs(scrollTop - shown.scrolledTo) > NEAR_PX) {
    shown.aim = null;
    shown.scrolledTo = null;
    shown.down = scrollTop >= shown.last;
    markInView();
  }
  shown.last = scrollTop;
  fillSoon();
}

/** What's in view stays there from here on, not the file gone to: the page over the files is about to change. */
export function stayHere() {
  if (shown) shown.aim = null;
}

/** Goes to a file in the list, or to what a search found in it. @param {number} i */
export function goToFile(i) {
  if (!shown?.files[i]) return;
  const { state, el, folded } = shown.files[i];
  const bar = folded && el.firstElementChild;
  if (bar) fold(i, bar);
  shown.picked = i;
  shown.aim = () => toFile(i);
  markFile(i);
  const mark = state?.find ? el.querySelector('mark') : null;
  if (mark) shown.aim = () => mark.scrollIntoView({ block: 'center' });
  scrollHere(shown.aim);
  fillSoon();
}

/**
 * Files change size on their own too (a picture is in, a narrower window wraps more), and with the place more of them is
 * in view: what's read stays, and the files now near it load.
 */
const resized = new ResizeObserver(() => {
  if (shown && !els.rightEl.contains(shown.slot)) { // something else is shown there: nothing of it is kept
    resized.disconnect();
    shown = null;
  }
  if (!shown || !isShown()) return;
  const heights = shown.files.map(f => ({ was: f.tall, is: heightOf(f) }));
  const { top } = places()[0], over = heightOver();
  // Of the page over the files too, once it's scrolled past: a commit's checks come in later.
  const grown = grownAbove(top, heights) + (top < 0 ? over - shown.over : 0);
  shown.over = over;
  shown.files.forEach((f, i) => { f.tall = heights[i].is; });
  if (shown.aim) scrollHere(shown.aim);
  else if (grown) scrollHere(() => { scroller().scrollTop += grown; });
  fillSoon();
});

/**
 * Shows a commit's files in `slot`, under `list`, from the one with `path` (or the first).
 * @param {HTMLElement} slot
 * @param {HTMLElement} list
 * @param {CommitDetail} commit
 * @param {string | null} path
 */
export function showFileDiffs(slot, list, commit, path) {
  gw.diffState = null; // the one file of Changes, whose lines can be staged
  const page = /** @type {HTMLElement} */ (slot.closest(COMMIT_PAGE));
  slot.innerHTML = commit.files.map((_, i) => `<section class="gw-file-diff" data-file-diff="${i}"></section>`).join('');
  const files = /** @type {HTMLElement[]} */ ([...slot.children]).map((el, i) => ({ el, file: commit.files[i], state: null, asked: false, tall: 0, folded: false, expanded: new Set() }));
  for (const f of files) putAway(f, guessHeight(f.file));
  shown = { slot, page, list, commit, files, over: 0, picked: 0, aim: null, scrolledTo: detailScroller(page).scrollTop, down: true, last: 0, asking: 0, queued: false };
  shown.over = heightOver();
  resized.disconnect();
  for (const el of [...page.children, ...files.map(f => f.el)]) resized.observe(el);
  slot.addEventListener('click', clicked);
  const at = commit.files.findIndex(f => f.path === path);
  // Opened for one of its files; else at its top, where its message is (and what a search found in it).
  if (at >= 0) goToFile(at);
  else markFile(0);
  fillSoon();
}

/** A click on a file's bar folds it or opens it; one on a folded run of unchanged lines opens that. @param {MouseEvent} e */
function clicked(e) {
  const i = Number(/** @type {HTMLElement | null} */ (targetOf(e).closest('[data-file-diff]'))?.dataset.fileDiff ?? -1);
  const f = shown?.files[i], bar = barClicked(e);
  if (!f || !shown) return;
  if (bar) return void fold(i, bar);
  const lines = /** @type {HTMLElement | null} */ (targetOf(e).closest('.pv-fold, .pv-delmark'));
  if (!lines || !f.state) return;
  f.state.expanded.add(/** @type {string} */ (lines.dataset.key));
  shown.aim = null;
  inPlace(i, () => draw(f));
  fillSoon();
}

// A setting the diffs follow (their layout, Wrap): the ones drawn are drawn again, the file at the top staying there.
on(EVENTS.settings, () => {
  if (!isOpen() || !shown || !isShown()) return;
  const { files } = shown;
  shown.aim = null;
  inPlace(Math.max(0, fileInView(places(), scroller().clientHeight)), () => { for (const f of files) if (f.state) draw(f); });
  fillSoon();
});

// Of whatever scrolls them, on the way down to it: scroll events don't bubble.
els.box.addEventListener('scroll', scrolled, true);
