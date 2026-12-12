// @ts-check
// A chat feed that showed its newest line goes on showing it as its pane changes size. A pane made lower keeps the
// feed's top where it was, so its end goes out of sight; by the time that's seen the feed no longer looks as if it
// followed. So whether it followed is noted before the size changes: after each scroll, and after each change of size.

/**
 * @typedef {{ scrollTop: number, scrollHeight: number, addEventListener: (name: string, f: () => void, options?: object) => void }} Feed
 */

/**
 * Keeps a feed at its end across changes of its size, while it was there.
 * @template {Feed} F
 * @param {F} feed
 * @param {{ isFollowing: (feed: F) => boolean, onResized: () => void, Observer?: typeof ResizeObserver }} parts
 *   isFollowing: whether the feed shows its newest line; onResized: runs after each change of size, before the feed
 *   is looked at again (what's under it may take another height)
 */
export function followOnResize(feed, { isFollowing, onResized, Observer = ResizeObserver }) {
  let followed = isFollowing(feed);
  feed.addEventListener('scroll', () => { followed = isFollowing(feed); }, { passive: true });
  new Observer(() => {
    if (followed) feed.scrollTop = feed.scrollHeight;
    onResized();
    if (followed) feed.scrollTop = feed.scrollHeight;
    followed = isFollowing(feed);
  }).observe(/** @type {any} */ (feed));
}
