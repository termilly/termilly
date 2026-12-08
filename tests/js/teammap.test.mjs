// Tests for where the Map puts a run's members and the routes between them (src/Termilly.Desktop/wwwroot/js/teammap.js).
// Run with: node --test tests/js/teammap.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { places, routes, trip, hubOf, PLACE, ROUTE } = await import('../../src/Termilly.Desktop/wwwroot/js/teammap.js');

const YOU = 'you';
const member = (id, role, state = 'waiting', task = null) => ({ id, role, state, task });
const orchestrator = member('o', 'orchestrator');
const team = [orchestrator, member('b1', 'builder', 'working', 3), member('b2', 'builder', 'waiting', 4), member('r', 'reviewer', 'working', 4)];
/** A route is straight: along the row or straight down, never slanted. */
const straight = route => route.from[0] === route.to[0] || route.from[1] === route.to[1];
const kinds = found => found.lines.map(line => line.kind);
/** The run's tasks, as far as the Map looks: who holds each. */
const NONE = [];
const held = (number, by) => ({ number, member: by });

test('you sit beside the Orchestrator on top, everyone else in one row under it', () => {
  const at = places(team);
  assert.deepEqual(at.get('o'), [PLACE.middle, PLACE.top]);
  assert.deepEqual(at.get(YOU), [PLACE.you, PLACE.top]);
  assert.deepEqual(['b1', 'b2', 'r'].map(id => at.get(id)), [[0.25, PLACE.row], [0.5, PLACE.row], [0.75, PLACE.row]]);
  assert.equal(hubOf(team), 'o');
});

test('without an Orchestrator you are on top in the middle, and the routes start from you', () => {
  const builders = [member('b1', 'builder'), member('b2', 'builder')];
  const at = places(builders);
  assert.deepEqual(at.get(YOU), [PLACE.middle, PLACE.top]);
  assert.equal(hubOf(builders), YOU);
  const found = routes(builders, at, false, NONE);
  // The trunk, the bar and a drop each; no line between you and an Orchestrator.
  assert.equal(found.lines.length, 4);
  assert.deepEqual(found.lines[0], { from: [PLACE.middle, PLACE.top], to: [PLACE.middle, PLACE.bar], kind: ROUTE.quiet });
});

test('every route is straight, and the bar reaches from the first member to the last', () => {
  const found = routes(team, places(team), false, [held(4, 'b2')]);
  assert.ok(found.lines.every(straight), JSON.stringify(found.lines.filter(line => !straight(line))));
  const bar = found.lines.find(line => line.kind === ROUTE.quiet && line.from[1] === PLACE.bar && line.to[1] === PLACE.bar);
  assert.deepEqual([bar.from[0], bar.to[0]], [0.25, 0.75]);
});

test('a lone member hangs straight under the hub: the bar has no length', () => {
  const pair = [orchestrator, member('b1', 'builder', 'working', 1)];
  const found = routes(pair, places(pair), false, NONE);
  assert.ok(found.lines.every(line => line.from[0] !== line.to[0] || line.from[1] !== line.to[1]), 'no line without length');
});

test('a working member\'s route is drawn over the quiet ones, an asking one\'s last, and yours turns with it', () => {
  const asking = [orchestrator, member('b1', 'builder', 'working', 1), member('b2', 'builder', 'asking', 2)];
  const found = routes(asking, places(asking), true, NONE);
  const order = kinds(found);
  assert.equal(order[0], ROUTE.asking, 'the line between you and the Orchestrator');
  assert.ok(order.lastIndexOf(ROUTE.quiet) < order.indexOf(ROUTE.working), 'quiet first');
  assert.ok(order.lastIndexOf(ROUTE.working) < order.lastIndexOf(ROUTE.asking), 'asking on top');
  assert.equal(routes(asking, places(asking), false, NONE).lines[0].kind, ROUTE.quiet, 'nothing asked of you: your line is quiet');
});

test('a review joins the Reviewer and the builder of its task, side by side or apart, and is no route', () => {
  const near = routes(team, places(team), false, [held(3, 'b1'), held(4, 'b2')]);
  assert.deepEqual(near.reviews, [{ left: 0.5, right: 0.75, task: 4 }]);
  assert.ok(near.lines.every(line => !(line.from[1] === PLACE.row && line.to[1] === PLACE.row)), 'no line between their cards');
  const apart = [orchestrator, member('b1', 'builder', 'waiting', 4), member('b2', 'builder', 'working', 5), member('r', 'reviewer', 'working', 4)];
  assert.deepEqual(routes(apart, places(apart), false, [held(4, 'b1'), held(5, 'b2')]).reviews, [{ left: 0.25, right: 0.75, task: 4 }]);
  const idle = [orchestrator, member('b1', 'builder', 'waiting', 4), member('r', 'reviewer', 'waiting', 4)];
  assert.deepEqual(routes(idle, places(idle), false, [held(4, 'b1')]).reviews, [], 'a Reviewer not at work reviews nothing');
});

test('a review stays with the task\'s builder when that builder has moved on to other work, and goes when nobody holds the task', () => {
  const movedOn = [orchestrator, member('b1', 'builder', 'working', 7), member('r', 'reviewer', 'working', 4)];
  assert.deepEqual(routes(movedOn, places(movedOn), false, [held(4, 'b1'), held(7, 'b1')]).reviews, [{ left: 1 / 3, right: 2 / 3, task: 4 }]);
  assert.deepEqual(routes(movedOn, places(movedOn), false, [held(4, null)]).reviews, []);
  assert.deepEqual(routes(movedOn, places(movedOn), false, NONE).reviews, []);
});

test('a team with nobody yet, or only an Orchestrator, has no trunk: just you, and your line to the Orchestrator', () => {
  assert.deepEqual(routes([], places([]), false, NONE), { lines: [], reviews: [] });
  assert.deepEqual([...places([]).keys()], [YOU]);
  const alone = [orchestrator];
  assert.deepEqual(routes(alone, places(alone), false, NONE).lines, [{ from: [PLACE.you, PLACE.top], to: [PLACE.middle, PLACE.top], kind: ROUTE.quiet }]);
});

test('a message from someone with no card has no trip', () => {
  assert.deepEqual(trip(places(team), 'o', 'termilly', 'b1'), []);
});

test('a message travels along the routes: down the trunk, along the bar, down the drop', () => {
  const at = places(team);
  assert.deepEqual(trip(at, 'o', 'o', 'b1'), [[0.5, PLACE.top], [0.5, PLACE.bar], [0.25, PLACE.bar], [0.25, PLACE.row]]);
  assert.deepEqual(trip(at, 'o', 'b1', 'o'), [[0.25, PLACE.row], [0.25, PLACE.bar], [0.5, PLACE.bar], [0.5, PLACE.top]]);
  // Straight under the hub: no corner.
  assert.deepEqual(trip(at, 'o', 'o', 'b2'), [[0.5, PLACE.top], [0.5, PLACE.row]]);
  // Between two members: up to the bar and along it, not by way of the hub.
  assert.deepEqual(trip(at, 'o', 'b1', 'r'), [[0.25, PLACE.row], [0.25, PLACE.bar], [0.75, PLACE.bar], [0.75, PLACE.row]]);
  // You and the Orchestrator: the line between them; you and a member: by way of the Orchestrator.
  assert.deepEqual(trip(at, 'o', YOU, 'o'), [[PLACE.you, PLACE.top], [0.5, PLACE.top]]);
  assert.deepEqual(trip(at, 'o', 'r', YOU), [[0.75, PLACE.row], [0.75, PLACE.bar], [0.5, PLACE.bar], [0.5, PLACE.top], [PLACE.you, PLACE.top]]);
  assert.deepEqual(trip(at, 'o', 'b1', 'b1'), [], 'nowhere to go');
  assert.deepEqual(trip(at, 'o', 'b1', 'nobody'), [], 'no such member');
});

// What your card on the Map says (js/teamviews.js).
globalThis.window ??= /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document ??= /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const { drawMap } = await import('../../src/Termilly.Desktop/wwwroot/js/teamviews.js');
const drawn = (/** @type {any} */ run, youAsked = '') => {
  const el = /** @type {any} */ ({ innerHTML: '', querySelector: () => null, querySelectorAll: () => [] });
  drawMap(el, { id: 'r1', name: 'Do it', goal: 'Do it', members: [], tasks: [], messages: [], ...run }, { seen: 0, youAsked });
  return el.innerHTML;
};
const mapOf = (/** @type {string} */ youAsked) => drawn({}, youAsked);

test('your card says whether something needs you', () => {
  assert.match(mapOf('Something needs you'), /you st-asking[^]*Something needs you/);
  assert.match(mapOf('Accept #1'), /you st-asking[^]*Accept #1/);
  assert.match(mapOf(''), /you st-waiting[^]*Nothing needs you/);
});

test('a review is a bracket without words, between neighbours too, and each further one reaches lower', () => {
  const members = [orchestrator, member('b1', 'builder', 'waiting', 1), member('r1', 'reviewer', 'working', 1), member('b2', 'builder', 'waiting', 2),
    member('b3', 'builder'), member('r2', 'reviewer', 'working', 2)];
  const html = drawn({ members, tasks: [held(1, 'b1'), held(2, 'b2')] });
  const heights = [...html.matchAll(/<div class="tm-bracket" style="[^"]*height:(\d+)px"><\/div>/g)].map(found => Number(found[1]));
  assert.equal(heights.length, 2, 'both are brackets with nothing in them');
  assert.ok(heights[0] < heights[1], `the second reaches lower: ${heights}`);
  assert.doesNotMatch(html, /reviewing|<text|r-review/);
  assert.doesNotMatch(html, /tm-legend|tm-mapfoot/, 'no legend');
});

test('only a member at work has the moving bar', () => {
  const members = [member('b1', 'builder', 'working', 1), member('b2', 'builder', 'waiting'), member('b3', 'builder', 'asking', 2), member('b4', 'builder', 'off')];
  const cards = drawn({ members }).split('class="tm-node ').slice(1);
  assert.deepEqual(cards.map(card => card.includes('tm-node-bar')), [true, false, false, false, false]);
});

test('the card of a member with a terminal is the button that shows or hides it, with an eye only while it is shown', () => {
  const members = [{ ...member('b1', 'builder'), name: 'b1', shown: true }, { ...member('b2', 'builder'), name: 'b2', shown: false }, member('b3', 'builder', 'off')];
  const el = /** @type {any} */ ({ innerHTML: '', querySelector: () => null, querySelectorAll: () => [] });
  drawMap(el, /** @type {any} */ ({ id: 'r1', members, tasks: [], messages: [] }), { seen: 0, youAsked: '', hasTerminal: id => id !== 'b3' });
  const buttons = [...el.innerHTML.matchAll(/<button class="tm-node [^>]*data-member="(\w+)"[^>]*data-tm="show" aria-pressed="(\w+)"[^>]*>([^]*?)<\/button>/g)];
  assert.deepEqual(buttons.map(([, id, pressed, inside]) => [id, pressed, /tm-card-does">([^<]+)</.exec(inside)?.[1], inside.includes('tm-card-eye')]),
    [['b1', 'true', 'Hide terminal', true], ['b2', 'false', 'Show terminal', false]]);
  const said = [...el.innerHTML.matchAll(/aria-label="([^"]+)" aria-description="([^"]+)"/g)].map(m => m.slice(1));
  assert.deepEqual(said, [['Terminal of b1', 'Waiting'], ['Terminal of b2', 'Waiting']], 'read out, its name stays the same and what the member does is beside it');
  assert.match(el.innerHTML, /<div class="tm-node [^>]*data-member="b3"[^>]*>/, 'without a terminal the card is no button');
  assert.equal(el.innerHTML.split('data-tm=').length - 1, 2, 'and nothing else on the Map is one');
});

test('drawn again, the Map is patched where it is, not replaced, and its bars run by the clock', () => {
  const bar = { startTime: 5 };
  let replaced = false, patched = 0;
  const map = { childNodes: [], appendChild: () => { patched++; }, ownerDocument: { createElement: () => ({ content: { childNodes: ['drawn'] } }) } };
  const el = /** @type {any} */ ({
    set innerHTML(/** @type {string} */ _) { replaced = true; },
    querySelectorAll: () => [{ getAnimations: () => [bar] }],
    querySelector: (/** @type {string} */ s) => (s === '.tm-map' ? map : null),
  });
  drawMap(el, /** @type {any} */ ({ id: 'r1', members: [member('b1', 'builder', 'working')], tasks: [], messages: [] }), { seen: 0, youAsked: '' });
  assert.deepEqual([replaced, patched, bar.startTime], [false, 1, 0]);
});
