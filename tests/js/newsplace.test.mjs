// A clicked notification takes the user to what it is about in the terminal's Chat (src/Termilly.Desktop/wwwroot/js/
// newsplace.js): the card that waits, else the newest reply, scrolled to and flashed.
// Run with: node --test tests/js/newsplace.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { newsIn, showNews } = await import(`${js}/newsplace.js`);
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { arriveAt } = await import(`${js}/arrived.js`);

const FEED_PX = 300;
/** What a part of the feed is, by the selectors that find it. */
const IS = Object.freeze({
  reply: ['.cv-reply'], permission: ['.cv-card:not([data-ask])'], question: ['.cv-card[data-ask]'],
  done: ['.cv-done:not(.resting)'], childDone: ['[data-done-of]', '.cv-done:not(.resting)'],
});

/** A part of a feed. @param {keyof typeof IS} kind @param {string} [id] @param {{ top?: number, height?: number }} [at] */
function part(kind, id = '', { top = 0, height = 50 } = {}) {
  /** @type {any[]} */
  const flashes = [];
  return /** @type {any} */ ({ kind, dataset: { ask: id, doneOf: id }, top, height, flashes, ownerDocument: {}, getAnimations: () => flashes,
    animate: (/** @type {any} */ _, /** @type {any} */ how) => flashes.push({ id: how.id, cancel() { flashes.splice(flashes.indexOf(this), 1); } }) });
}

/** A feed with these parts, scrolled to its start. @param {any[]} parts @param {number} [scrollHeight] @param {number} [scale] how far its workspace has grown */
function feedOf(parts, scrollHeight = 1000, scale = 1) {
  let top = 0;
  const feed = /** @type {any} */ ({
    scrollHeight,
    get scrollTop() { return top; },
    set scrollTop(v) { top = Math.min(v, scrollHeight - FEED_PX); },
    offsetHeight: FEED_PX,
    getBoundingClientRect: () => ({ top: 0, height: FEED_PX * scale }),
    querySelectorAll: (/** @type {string} */ sel) => parts.filter(p => IS[/** @type {keyof typeof IS} */ (p.kind)].includes(sel)),
  });
  for (const p of parts) p.getBoundingClientRect = () => ({ top: (p.top - top) * scale });
  return feed;
}

test('the news is the card that waits, before the newest reply', () => {
  const reply = part('reply'), permission = part('permission'), question = part('question', 'q1'), done = part('done');
  assert.equal(newsIn(feedOf([reply, done, question, permission]), {}), permission);
  assert.equal(newsIn(feedOf([reply, done, question]), {}), question);
  assert.equal(newsIn(feedOf([reply, done]), { work: true }), done);
  // One at work, or merged, asks nothing.
  assert.equal(newsIn(feedOf([reply, done]), {}), reply);
  assert.equal(newsIn(feedOf([part('reply'), reply]), {}), reply);
  assert.equal(newsIn(feedOf([]), {}), undefined);
});

test('of several, the question or the child the notification names; one that is gone gives the usual', () => {
  const first = part('question', 'q1'), second = part('question', 'q2'), one = part('childDone', 'c1'), two = part('childDone', 'c2');
  const feed = feedOf([one, two, first, second]);
  assert.equal(newsIn(feed, { question: 'q1' }), first);
  assert.equal(newsIn(feed, { child: 'c1' }), one);
  assert.equal(newsIn(feed, { question: 'answered' }), second);
});

test('the feed goes to its end, and the card flashes, once at a time', () => {
  const card = part('permission', '', { top: 900 });
  const feed = feedOf([card]);
  const shown = () => showNews(feed, {}, () => assert.fail('it still follows its end'));
  assert.equal(shown(), true);
  assert.equal(shown(), true);
  assert.equal(feed.scrollTop, 700);
  assert.equal(card.flashes.length, 1);
});

test('a feed whose lines are still coming has no news to show yet', () => {
  assert.equal(showNews(feedOf([]), {}, () => {}), false);
});

test('a reply longer than the feed is shown from its start, and the feed lets go of its end', () => {
  const feed = feedOf([part('reply', '', { top: 400, height: 600 })]);
  let letGo = 0;
  showNews(feed, {}, () => { letGo++; });
  assert.equal(feed.scrollTop, 386);
  assert.equal(letGo, 1);
});

test('while its workspace still grows into view, it is scrolled as far', () => {
  const feed = feedOf([part('reply', '', { top: 400, height: 600 })], 1000, 0.9);
  showNews(feed, {}, () => {});
  assert.equal(Math.round(feed.scrollTop), 386);
});

test('going to a terminal from its news says so, with what it is about', () => {
  const tab = /** @type {any} */ ({ id: 't1', wsId: null, tags: [] });
  state.tabs = new Map([[tab.id, tab]]);
  /** @type {any[]} */
  const came = [];
  on(EVENTS.arrived, (/** @type {any} */ a) => came.push(a));
  arriveAt(tab, { question: 'q1' });
  arriveAt(tab);
  assert.deepEqual(came, [{ tab, about: { question: 'q1' } }, { tab, about: {} }]);
});
