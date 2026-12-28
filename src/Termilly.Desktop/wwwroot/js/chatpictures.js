// @ts-check
// The pictures sent with a chat's prompts (js/compactlines.js draws them): each is asked for from the host once its
// prompt comes into sight (Features/CompactPictures.cs), and kept only small. A click asks for it again, whole.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { chatKind, chatSession } from './chatagent.js';
import { earlierSource } from './chatearlier.js';
import { SHOT, SHOT_WAITS } from './compactlines.js';
import { makeThumbnail } from './thumbnail.js';
import { previewPicture } from './picturepreview.js';

/** Asked for this far before they come into sight. */
const AHEAD = '300px';

/** Each chat's small pictures, by their line and place in it; null for one that can't be had. @type {WeakMap<Tab, Map<string, string | null>>} */
const known = new WeakMap();
/** Those on their way. @type {WeakMap<Tab, Set<string>>} */
const asked = new WeakMap();
/** What sees them come into sight, by feed; a feed moved to another window gets that window's own. @type {WeakMap<HTMLElement, { view: Window, sight: IntersectionObserver }>} */
const sights = new WeakMap();

/** @param {string} key @param {number} index */
const idOf = (key, index) => `${index}:${key}`;

/** @template V @param {WeakMap<Tab, V>} all @param {Tab} tab @param {() => V} make */
function of(all, tab, make) {
  const one = all.get(tab) ?? make();
  all.set(tab, one);
  return one;
}

/**
 * The small picture of a chat's line; null for one that can't be had, undefined until it's here.
 * @param {Tab} tab
 * @returns {(key: string, index: number) => string | null | undefined}
 */
export const chatPictures = tab => (key, index) => known.get(tab)?.get(idOf(key, index));

/**
 * One picture, whole; null when it can't be had.
 * @param {Tab} tab
 * @param {string} key its line's
 * @param {number} index
 * @returns {Promise<Blob | null>}
 */
async function read(tab, key, index) {
  // A paired computer knows its terminal's earlier agents itself.
  const from = (tab.virtual ? null : earlierSource(tab, key)) ?? { agent: chatKind(tab) ?? '', session: chatSession(tab) ?? '', key };
  const { data, mediaType } = await request(PAGE.compactPicture, { id: tab.id, ...from, index });
  return data ? (await fetch(`data:${mediaType};base64,${data}`)).blob() : null;
}

/** @param {Element} el @returns {{ key: string, index: number }} */
function placeOf(el) {
  const { line = '', shot = '' } = /** @type {HTMLElement} */ (el).dataset;
  return { key: line, index: Number(shot) };
}

/** @param {Tab} tab @param {Element} el @param {() => void} drawAgain */
async function bring(tab, el, drawAgain) {
  const { key, index } = placeOf(el);
  const id = idOf(key, index);
  const coming = of(asked, tab, () => new Set());
  if (coming.has(id)) return;
  coming.add(id);
  try {
    of(known, tab, () => new Map()).set(id, await makeThumbnail(await read(tab, key, index)));
  } finally {
    coming.delete(id);
  }
  drawAgain();
}

/**
 * Asks for the pictures a feed doesn't have yet, each as it comes into sight.
 * @param {Tab} tab
 * @param {HTMLElement} feed
 * @param {() => void} drawAgain
 */
export function watchPictures(tab, feed, drawAgain) {
  const waiting = feed.getElementsByClassName(SHOT_WAITS);
  const view = feed.ownerDocument.defaultView;
  if (!waiting.length || !view) return;
  let watch = sights.get(feed);
  if (watch?.view !== view) {
    watch?.sight.disconnect();
    /** @type {IntersectionObserver} */
    const sight = new /** @type {any} */ (view).IntersectionObserver((/** @type {IntersectionObserverEntry[]} */ entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        sight.unobserve(target);
        void bring(tab, target, drawAgain);
      }
    }, { root: feed, rootMargin: AHEAD });
    watch = { view, sight };
    sights.set(feed, watch);
  }
  for (const el of waiting) watch.sight.observe(el);
}

/** A click on a picture in the chat shows it whole. @param {Tab} tab @param {HTMLElement} feed */
export function wireChatPictures(tab, feed) {
  feed.addEventListener('click', e => {
    const shot = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest?.(`.${SHOT}`));
    if (!shot) return;
    const { key, index } = placeOf(shot);
    void previewPicture(read(tab, key, index), shot.title);
  });
}
