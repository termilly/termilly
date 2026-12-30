// The wheel over the room beside a chat in Focus scrolls the chat (js/wheelpass.js): what stands there lies over the
// feed's empty sides, so the wheel never reached the feed.
// Run with: node --test tests/js/wheelpass.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { passWheel, WHEEL_LINE_PX } = await import('../../src/Termilly.Desktop/wwwroot/js/wheelpass.js');

const NOTCH = 100;

/** An element that knows its place in the page and how far it scrolls. */
function element({ parent = null, scrollHeight = 100, clientHeight = 100, scrollTop = 0, overflowY = 'visible' } = {}) {
  const heard = {};
  return {
    parentElement: parent, scrollHeight, clientHeight, scrollTop, heard, asked: [],
    ownerDocument: { defaultView: { getComputedStyle: el => ({ overflowY: el.overflowY }) } }, overflowY,
    addEventListener(type, fn, options) { heard[type] = { fn, options }; },
    scrollTo(to) { this.asked.push(to); },
  };
}

function chat(side = {}) {
  const feed = element({ scrollHeight: 2000, clientHeight: 500, scrollTop: 1000, overflowY: 'auto' });
  const beside = element({ overflowY: 'auto', ...side });
  const other = element({ overflowY: 'auto' });
  passWheel([beside, other], () => feed);
  const turn = (e, target = beside) => beside.heard.wheel.fn({ target, deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, ...e });
  return { feed, beside, other, turn };
}

test('a turn over the empty room scrolls the chat, gliding as the wheel does over it', () => {
  const { feed, turn } = chat();
  turn({ deltaY: NOTCH });
  assert.deepEqual(feed.asked, [{ top: 1100, behavior: 'smooth' }]);
});

test('turns that come before the glide ends add up', () => {
  const { feed, turn } = chat();
  turn({ deltaY: -NOTCH });
  feed.scrollTop = 980;
  turn({ deltaY: -NOTCH });
  assert.equal(feed.asked.at(-1).top, 800);
  feed.scrollTop = 800;
  feed.heard.scrollend.fn();
  feed.scrollTop = 300; // scrolled some other way since
  turn({ deltaY: NOTCH });
  assert.equal(feed.asked.at(-1).top, 400);
});

test('turns over one side and then the other add up too', () => {
  const { feed, other, turn } = chat();
  turn({ deltaY: NOTCH });
  feed.scrollTop = 1020;
  other.heard.wheel.fn({ target: other, deltaY: NOTCH, deltaMode: 0, ctrlKey: false });
  assert.equal(feed.asked.at(-1).top, 1200);
});

test('a turn up from the end leaves it at once: a chat still near its end is put back there by the next new line', () => {
  const { feed, turn } = chat();
  feed.scrollTop = 1500;
  turn({ deltaY: NOTCH }); // nowhere to go
  turn({ deltaY: -NOTCH });
  assert.equal(feed.scrollTop, 1400);
  turn({ deltaY: -NOTCH });
  assert.equal(feed.asked.at(-1).top, 1300);
});

test('it stops at the ends, so a turn back starts at once', () => {
  const { feed, turn } = chat();
  for (let i = 0; i < 9; i++) turn({ deltaY: NOTCH });
  assert.equal(feed.asked.at(-1).top, 1500);
  turn({ deltaY: -NOTCH });
  assert.equal(feed.asked.at(-1).top, 1400);
});

test('a touchpad’s small steps move it at once', () => {
  const { feed, turn } = chat();
  turn({ deltaY: 7 });
  assert.equal(feed.scrollTop, 1007);
  assert.deepEqual(feed.asked, []);
});

test('a wheel that turns by lines', () => {
  const { feed, turn } = chat();
  turn({ deltaY: 3, deltaMode: 1 });
  assert.equal(feed.asked.at(-1)?.top ?? feed.scrollTop, 1000 + 3 * WHEEL_LINE_PX);
});

test('a long list there scrolls itself, and the chat once the list is at its end', () => {
  const { feed, beside, turn } = chat({ scrollHeight: 300 });
  const row = element({ parent: beside });
  turn({ deltaY: NOTCH }, row);
  assert.deepEqual(feed.asked, []);
  beside.scrollTop = 200;
  turn({ deltaY: NOTCH }, row);
  assert.equal(feed.asked.length, 1);
});

test('Ctrl and the wheel, and a sideways turn, are not the chat’s', () => {
  const { feed, turn } = chat();
  turn({ deltaY: NOTCH, ctrlKey: true });
  turn({ deltaX: NOTCH });
  assert.deepEqual(feed.asked, []);
  assert.equal(feed.scrollTop, 1000);
});

test('it never holds a scroll up, and both sides of the chat have it', () => {
  assert.equal(chat().beside.heard.wheel.options.passive, true);
  const source = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/js/focuschat.js', import.meta.url), 'utf8');
  assert.match(source, /passWheel\(\[left, right\], \(\) => find\(beside\.chat, FEED\)\)/);
});

test('moved beside another chat, the room scrolls that one, from where it is', () => {
  const [first, second] = [500, 1200].map(scrollTop => ({ ...element({ scrollHeight: 2000, clientHeight: 500, scrollTop, overflowY: 'auto' }), removeEventListener() {} }));
  const beside = element({ overflowY: 'auto' });
  let shown = first;
  passWheel([beside], () => shown);
  const turn = () => beside.heard.wheel.fn({ target: beside, deltaY: NOTCH, deltaMode: 0, ctrlKey: false });
  turn();
  shown = second;
  turn();
  assert.deepEqual([first.asked.map(to => to.top), second.asked.map(to => to.top)], [[600], [1300]]);
});

test('a turn on past the end starts no glide: its end would never be told', () => {
  const { feed, turn } = chat();
  feed.scrollTop = 1500;
  turn({ deltaY: NOTCH });
  assert.deepEqual([feed.asked, feed.scrollTop, 'scrollend' in feed.heard], [[], 1500, false]);
});
