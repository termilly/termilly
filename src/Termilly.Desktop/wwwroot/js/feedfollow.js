// @ts-check
// A chat feed that showed its newest line goes on showing it as its pane changes size. A pane made lower keeps the
// feed's top where it was, so its end goes out of sight; by the time that's seen the feed no longer looks as if it
// followed. So whether it followed is noted before the size changes: after each scroll, and after each change of size.
// Its lines change size on their own too: one out of sight has a guessed height until it's first seen (css/agentview.css).

import { BORDER_BOX } from './dom.js';

/**
 * @typedef {{ scrollTop: number, scrollHeight: number, clientHeight: number, clientWidth: number,
 *   addEventListener: (name: string, f: () => void, options?: object) => void }} Feed
 */

/**
 * Keeps a feed at its end across changes of its size, while it was there.
 * @template {Feed} F
 * @param {F} feed
 * @param {{ isFollowing: (feed: F) => boolean, onResized: () => void, Observer?: typeof ResizeObserver }} parts
 *   isFollowing: whether the feed shows its newest line; onResized: runs after each change of size, before the feed
 *   is looked at again (what's under it may take another height)
 * @returns {{ watchLines: (lines: Element | null) => void, letGo: () => void }} watchLines: keeps the feed at its end as
 *   this element in it changes size too; letGo: not until it's scrolled, for a jump that leaves the end
 */
export function followOnResize(feed, { isFollowing, onResized, Observer = ResizeObserver }) {
  let followed = isFollowing(feed);
  let seen = sizeOf(feed);
  // For its lines' own changes it must be right at its end: within the slack, a scroll up that just began would be undone.
  let ended = isAtEnd(feed);
  /** @type {Element | null} */
  let watched = null;
  feed.addEventListener('scroll', () => {
    // At a size not seen yet (a scroll heard a frame late, in a fast drag) its end may be out of sight already.
    if (!sameSize(seen, sizeOf(feed))) return;
    followed = isFollowing(feed);
    ended = isAtEnd(feed);
  }, { passive: true });
  const paneResized = () => {
    seen = sizeOf(feed);
    // Its view hidden: it has no size, and no place to be scrolled to; it's as it was when the view shows again.
    if (!seen.width && !seen.height) return;
    if (followed) feed.scrollTop = feed.scrollHeight;
    onResized();
    if (followed) feed.scrollTop = feed.scrollHeight;
    followed = isFollowing(feed);
    ended = isAtEnd(feed);
  };
  new Observer(paneResized).observe(/** @type {any} */ (feed));
  // An observer tells of the room for lines alone: a feed made longer by as much as its padding grew (a chat in Focus,
  // whose lines go under the prompt box) has another size too.
  new Observer(() => { if (!sameSize(seen, sizeOf(feed))) paneResized(); }).observe(/** @type {any} */ (feed), { box: BORDER_BOX });
  const lines = new Observer(() => {
    if (ended && sameSize(seen, sizeOf(feed))) feed.scrollTop = feed.scrollHeight;
  });
  return {
    watchLines(el) {
      if (el === watched) return; // watched again, it would be told of at once, at every draw
      if (watched) lines.unobserve(watched);
      if (el) lines.observe(el);
      watched = el;
    },
    letGo() { ended = false; },
  };
}

/** Within this many pixels of its end, a feed is at its end (its place may be a fraction of a pixel off). */
const END_SLACK_PX = 2;
/** @param {Feed} feed */
const isAtEnd = feed => feed.scrollHeight - feed.scrollTop - feed.clientHeight <= END_SLACK_PX;

/** @param {Feed} feed */
const sizeOf = feed => ({ width: feed.clientWidth, height: feed.clientHeight });

/**
 * @param {{ width: number, height: number }} a
 * @param {{ width: number, height: number }} b
 */
const sameSize = (a, b) => a.width === b.width && a.height === b.height;
