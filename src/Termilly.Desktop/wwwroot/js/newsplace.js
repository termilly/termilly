// @ts-check
// Where in a Chat (js/compact.js) its news is: the card that waits for the user, else the newest reply. A click on a
// notification scrolls there and flashes it, once the terminal is focused (js/arrived.js).

/**
 * What the news is about, when the terminal alone doesn't say it: the question asked through Termilly (its id), or the
 * child terminal whose done card is in this chat. work: whether a done card in it asks something (js/compact.js says).
 * @typedef {{ question?: string, child?: string, work?: boolean }} NewsAbout
 */

const FLASH_ID = 'news';
const FLASH_MS = 1500;
const RING = Object.freeze({ borderRadius: '8px', boxShadow: '0 0 0 2px var(--accent), 0 0 16px 2px var(--accent-soft)' });
const NO_RING = Object.freeze({ borderRadius: '8px', boxShadow: '0 0 0 0 transparent, 0 0 0 0 transparent' });
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const ASKED = '.cv-card[data-ask]';
const AGENT_CARD = '.cv-card:not([data-ask])';
/** A done card, not one folded by Keep working. */
const DONE_CARD = '.cv-done:not(.resting)';
const REPLY = '.cv-reply';
/** Room left over a reply longer than the feed. */
const GAP_PX = 14;

/** @param {HTMLElement} feed @param {string} selector */
const lastOf = (feed, selector) => /** @type {HTMLElement[]} */ ([...feed.querySelectorAll(selector)]).at(-1);

/**
 * The part of a feed its news is about: the question or the child's done card it names, else whatever waits for the
 * user, else the newest reply.
 * @param {HTMLElement} feed
 * @param {NewsAbout} about
 * @returns {HTMLElement | undefined}
 */
export function newsIn(feed, { question, child, work }) {
  const asked = /** @type {HTMLElement[]} */ ([...feed.querySelectorAll(ASKED)]).find(card => card.dataset.ask === question);
  const childs = /** @type {HTMLElement[]} */ ([...feed.querySelectorAll('[data-done-of]')]).find(box => box.dataset.doneOf === child);
  return asked ?? childs ?? lastOf(feed, AGENT_CARD) ?? lastOf(feed, ASKED) ?? (work ? lastOf(feed, DONE_CARD) : undefined) ?? lastOf(feed, REPLY);
}

/**
 * Scrolls a feed to its news and flashes it. From the feed's end, where the news usually is: a card there sticks to the
 * feed's foot, in sight over older lines, so only the end shows what it is about. News that starts higher up than the
 * end shows is scrolled to its start.
 * @param {HTMLElement} feed
 * @param {NewsAbout} about
 * @param {() => void} letGo the feed no longer follows its end
 * @returns {boolean} false when the feed has none yet
 */
export function showNews(feed, about, letGo) {
  feed.scrollTop = feed.scrollHeight;
  const news = newsIn(feed, about);
  if (!news) return false;
  // Coming from another workspace, the feed is still growing to its size (js/panes.js switchWorkspace): measured scaled.
  const box = feed.getBoundingClientRect(), scale = box.height / feed.offsetHeight || 1;
  const above = (box.top - news.getBoundingClientRect().top) / scale + GAP_PX;
  if (above > GAP_PX) {
    letGo();
    feed.scrollTop -= above;
  }
  flashNews(news);
  return true;
}

/**
 * A ring of the accent colour, twice. An animation of the element's own, not a class: the Chat draws a waiting card
 * again when its menu changes, which would take the class away.
 * @param {HTMLElement} news
 */
function flashNews(news) {
  const calm = !!news.ownerDocument.defaultView?.matchMedia(REDUCED_MOTION).matches;
  for (const running of news.getAnimations()) if (running.id === FLASH_ID) running.cancel();
  news.animate(calm ? [RING, RING, NO_RING] : [NO_RING, RING, NO_RING, RING, NO_RING], { id: FLASH_ID, duration: FLASH_MS });
}
