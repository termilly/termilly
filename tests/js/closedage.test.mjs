// @ts-check
// Recently closed Agents say how long ago each was closed, in hours and then days, never as a clock time or a date; the
// exact time is on hover. The list is drawn again every minute while it shows, so the words stay true.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
/** What the page hears when its window is hidden or shown again. @type {(() => void)[]} */
const shownAgain = [];
const listen = globalThis.document.addEventListener;
globalThis.document.addEventListener = /** @type {any} */ ((/** @type {string} */ type, /** @type {any} */ fn, /** @type {any} */ more) => {
  if (type === 'visibilitychange') shownAgain.push(fn);
  else listen?.call(globalThis.document, type, fn, more);
});
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { HOST } = await import(`${js}/protocol.js`);
const { GROUP } = await import(`${js}/sidebargrouprules.js`);
const { groupsHtml } = await import(`${js}/sidebargroups.js`);
const { timeAgo, MINUTE_MS, HOUR_MS, DAY_MS } = await import(`${js}/util.js`);
const { formatWhen } = await import(`${js}/ui.js`);

const show = (/** @type {string[]} */ folded = []) => { state.sidebar.groups = { shown: [GROUP.closed], folded, hideEmpty: false }; };

test('a closed agent’s row says how long ago, and its exact time on hover', () => {
  const ages = [20 * MINUTE_MS, 3 * HOUR_MS, 26 * HOUR_MS, 3 * DAY_MS, 40 * DAY_MS];
  const entries = ages.map((age, i) => ({ id: `c${i}`, name: `task ${i}`, profile: 'pwsh', agentKind: 'claude', agentSession: `session-${i}`, closedAt: Date.now() - age }));
  show();
  groupsHtml(); // asks the host for the list
  hear(JSON.stringify({ type: HOST.history, entries }));
  const ends = [...groupsHtml().matchAll(/<span class="sg-end" title="([^"]+)">([^<]+)<\/span>/g)];
  assert.deepEqual(ends.map(m => m[2]), ['20 min ago', '3 h ago', '1 day ago', '3 days ago', '40 days ago']);
  assert.deepEqual(ends.map(m => m[1]), entries.map(e => formatWhen(e.closedAt)));
});

test('other lists keep "yesterday" and the date', () => {
  assert.equal(timeAgo(Date.now() - 26 * HOUR_MS), 'yesterday');
  assert.doesNotMatch(timeAgo(Date.now() - 40 * DAY_MS), /ago/);
});

test('the list is drawn again every minute, only while it shows', () => {
  let drawn = 0;
  on(EVENTS.sidebar, () => { drawn++; });
  const minutes = (/** @type {() => void} */ set) => { set(); drawn = 0; mock.timers.tick(MINUTE_MS); return drawn; };
  assert.equal(minutes(show), 1);
  assert.equal(minutes(() => show([GROUP.closed])), 0, 'folded');
  assert.equal(minutes(() => { state.sidebar.groups = { shown: [], folded: [], hideEmpty: false }; }), 0, 'not picked');
});

test('a window shown again draws the list at once, not at the next minute', () => {
  show();
  let drawn = 0;
  on(EVENTS.sidebar, () => { drawn++; });
  const page = /** @type {any} */ (globalThis.document);
  page.hidden = true;
  mock.timers.tick(MINUTE_MS);
  assert.equal(drawn, 0, 'nothing is drawn while hidden');
  page.hidden = false;
  for (const heard of shownAgain) heard();
  assert.equal(drawn, 1);
});
