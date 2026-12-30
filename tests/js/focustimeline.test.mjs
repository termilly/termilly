// @ts-check
// Tests for the time line beside a chat (js/timelinejobs.js, js/focustimeline.js): each start joined to its stop, how long
// that took, the three ways it's drawn, and what its menu leaves out.
// Run with: node --test tests/js/focustimeline.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { SETTING_VALUES } = await import(`${js}constants.js`);
const { jobsOf, newestJobs, timeOf, toScale, DOING } = await import(`${js}timelinejobs.js`);
const { itemHtml } = await import(`${js}focussideitems.js`);
const { sideItemEntries } = await import(`${js}focussidesmenu.js`);
const { chatSides, setChatSides } = await import(`${js}focussidelayout.js`);
const { sidesFrom, withPlaced, withForm, withPart } = await import(`${js}focussiderules.js`);
const { clickMore } = await import(`${js}focussidesmore.js`);

const MINUTE = 60_000, NOW = new Date(2026, 11, 30, 10, 0).getTime();
/** News this many minutes ago. @param {string} tab @param {string} kind @param {number} ago @param {string} [text] */
const news = (tab, kind, ago, text) => ({ tab, chat: 'chat', kind, at: NOW - ago * MINUTE, profile: 'claude', ...(text ? { text } : {}) });
const nothing = () => null;
/** @param {any[]} list @param {(tab: string) => string | null} [doing] */
const told = (list, doing = nothing) => jobsOf(list, 'chat', doing).map((/** @type {any} */ j) =>
  `${j.tab} ${j.known ? (NOW - j.from) / MINUTE : '?'}-${j.to === null ? 'now' : (NOW - j.to) / MINUTE} ${j.stands} ${timeOf(j, DOING.work, NOW) / MINUTE}+${timeOf(j, DOING.wait, NOW) / MINUTE}`);

test('a prompt goes until its answer, an agent until it is closed', () => {
  assert.deepEqual(told([news('chat', 'prompt', 30), news('a', 'start', 28), news('chat', 'done', 25), news('a', 'done', 20), news('a', 'merged', 11), news('a', 'closed', 10)]),
    ['chat 30-25 done 5+0', 'a 28-20 merged 8+0']);
});

test('those that go on come first, then the last to stop', () => {
  const jobs = jobsOf([news('a', 'start', 50), news('b', 'start', 40), news('b', 'done', 30), news('c', 'start', 35), news('c', 'done', 20)], 'chat', (/** @type {string} */ id) => (id === 'a' ? DOING.work : null));
  assert.deepEqual(newestJobs(jobs).map((/** @type {any} */ j) => j.tab), ['a', 'c', 'b']);
});

test('what it waited for the user is told apart from what it worked', () => {
  assert.deepEqual(told([news('a', 'start', 30), news('a', 'ask', 25), news('a', 'answer', 15), news('a', 'done', 12)]), ['a 30-12 done 8+10']);
  assert.deepEqual(told([news('a', 'start', 30), news('a', 'ask', 25)], () => DOING.wait), ['a 30-now ask 5+25']);
});

test('the rounds of an agent are one job, without the rests between them', () => {
  assert.deepEqual(told([news('a', 'start', 90), news('a', 'done', 80), news('a', 'again', 20), news('a', 'done', 15)]), ['a 90-15 done 15+0']);
});

test('one the user stopped, or that stopped without a word, is over', () => {
  assert.deepEqual(told([news('chat', 'prompt', 30), news('chat', 'stopped', 28)]), ['chat 30-28 stopped 2+0']);
  assert.deepEqual(told([news('a', 'start', 30), news('a', 'commit', 26)]), ['a 30-26 commit 4+0']);
  assert.deepEqual(told([news('a', 'start', 30), news('a', 'commit', 26)], () => DOING.work), ['a 30-now working 30+0']);
});

test('prompts whose ends are not kept are each their own, with no end made up', () => {
  const jobs = jobsOf([news('chat', 'prompt', 300), news('chat', 'prompt', 200), news('chat', 'prompt', 30), news('chat', 'done', 25)], 'chat', nothing);
  assert.deepEqual(jobs.map((/** @type {any} */ j) => [(NOW - j.from) / MINUTE, j.ended, timeOf(j, DOING.work, NOW) / MINUTE]), [[300, false, 0], [200, false, 0], [30, true, 5]]);
});

test('a prompt sent while the agent works is part of what it does, one after Termilly was closed is not', () => {
  const first = [news('chat', 'prompt', 60), news('chat', 'again', 60)];
  assert.deepEqual(told([...first, news('chat', 'prompt', 58), news('chat', 'done', 50)]), ['chat 60-50 done 10+0']);
  assert.deepEqual(told([...first, news('chat', 'prompt', 20), news('chat', 'again', 19), news('chat', 'done', 15)]), ['chat 60-60 prompt 0+0', 'chat 20-15 done 5+0']);
  assert.deepEqual(told([...first, news('chat', 'again', 20), news('chat', 'prompt', 19), news('chat', 'done', 15)]), ['chat 60-60 prompt 0+0', 'chat 20-15 done 5+0']);
  assert.deepEqual(told([...first, news('chat', 'ask', 58), news('chat', 'prompt', 20), news('chat', 'again', 19), news('chat', 'done', 15)]), ['chat 60-58 ask 2+0', 'chat 20-15 done 5+0']);
  assert.deepEqual(told([...first, news('chat', 'prompt', 58), news('chat', 'prompt', 20), news('chat', 'again', 19), news('chat', 'done', 15)]), ['chat 60-58 prompt 2+0', 'chat 20-15 done 5+0']);
  assert.deepEqual(told([news('a', 'start', 60), news('a', 'commit', 55), news('a', 'again', 20), news('a', 'done', 15)]), ['a 60-15 done 10+0']);
});

test('a stopped turn that also says it’s done is one job', () => {
  assert.deepEqual(told([news('chat', 'prompt', 30), news('chat', 'stopped', 28), news('chat', 'done', 28)]), ['chat 30-28 stopped 2+0']);
  assert.deepEqual(told([news('chat', 'prompt', 30), news('chat', 'stopped', 28), news('chat', 'commit', 28), news('chat', 'done', 28)]), ['chat 30-28 stopped 2+0']);
  assert.deepEqual(told([news('a', 'start', 30), news('a', 'prompt', 30), news('a', 'stopped', 28), news('a', 'done', 28)]), ['a 30-28 stopped 2+0']);
});

test('a start that isn’t kept is not made up, and a late merge is no job of its own', () => {
  assert.deepEqual(told([news('a', 'closed', 10)]), ['a ?-10 closed 0+0']);
  assert.deepEqual(told([news('chat', 'prompt', 30), news('chat', 'done', 25), news('chat', 'merged', 20)]), ['chat 30-25 merged 5+0']);
});

test('to scale, what ran at once is beside each other and a long rest is cut out', () => {
  const scale = { perMinute: 4, least: 28, rest: 6, gap: 26 };
  const jobs = jobsOf([news('a', 'start', 300), news('a', 'done', 280), news('a', 'closed', 100), news('b', 'start', 60), news('chat', 'prompt', 50), news('chat', 'done', 40), news('b', 'done', 30)], 'chat', nothing);
  const { blocks, cuts, height } = toScale(jobs, NOW, scale);
  assert.deepEqual(blocks.map((/** @type {any} */ b) => [b.job.tab, b.top, b.height, `${b.column + 1}/${b.columns}`]), [['chat', 40, 40, '2/2'], ['b', 0, 120, '1/2'], ['a', 146, 80, '1/1']]);
  assert.deepEqual(cuts.map((/** @type {any} */ c) => c.took / MINUTE), [220]);
  assert.equal(height, 226);
  const night = toScale(jobsOf([news('a', 'start', 600), news('a', 'done', 0)], 'chat', nothing), NOW, scale);
  assert.equal(night.height, 240, 'a night’s work is no taller than an hour’s');
  const short = toScale(jobsOf([news('chat', 'prompt', 5), news('chat', 'done', 5)], 'chat', nothing), NOW, scale);
  assert.equal(short.height, 28);
});

// ---- Beside the chat ----

/** @type {any} */ let ws;
const chat = (more = {}) => ({ tab: state.tabs.get('chat'), ws, family: [], prompts: [], at: -1, parts: [], turn: () => [], redraw: () => {}, ...more });
const says = (/** @type {Set<string>} */ open = new Set()) => itemHtml('timeline', chatSides(), chat(), open);
const names = (/** @type {string} */ html) => [...html.matchAll(/class="beside-name">([^<]*)</g)].map(m => m[1]);
const icons = (/** @type {string} */ html) => [...html.matchAll(/class="tl-icon (\w+)"/g)].map(m => m[1]);

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: NOW });
  const tab = (/** @type {string} */ id, more = {}) => ({ id, wsId: 'w', name: id, profile: 'claude', cwd: '/r', tags: [], startedAt: 1000, view: null, ...more });
  state.tabs.clear();
  for (const t of [tab('chat'), tab('Fix <it>', { openedBy: 'chat', agent: { kind: 'claude', state: 'working' } })]) state.tabs.set(t.id, /** @type {any} */ (t));
  ws = { id: 'w', name: 'shop', cwd: null, focusId: 'chat', root: { kind: 'split', dir: 'row', ratio: 0.5, a: { kind: 'leaf', tabId: 'chat' }, b: { kind: 'leaf', tabId: 'Fix <it>' } },
    news: [news('chat', 'prompt', 30, 'Look here'), news('chat', 'done', 25), news('Fix <it>', 'start', 20), news('gone', 'start', 90), news('gone', 'closed', 70)] };
  state.workspaces = [ws];
  state.activeId = 'w';
  state.profiles = /** @type {any} */ ([{ id: 'claude', name: 'Claude', icon: 'claude', startCommand: 'claude' }]);
  state.chatSides = {};
  state.settings.interface = { ...state.settings.interface, focusChatSides: SETTING_VALUES.focusChatSides.contents };
  setChatSides(withPlaced(chatSides(), 'activity', 'right'));
});

test('a row for each: how it stands, its name and how long it took, and its steps once open', () => {
  const html = says();
  assert.deepEqual(names(html), ['Fix &lt;it&gt;', 'Look here', 'Claude']);
  assert.deepEqual(icons(html), ['working', 'answered', 'closed']);
  assert.deepEqual([...html.matchAll(/<small>([^<]*)<\/small><\/button>/g)].map(m => m[1]), ['20m', '5m', '20m']);
  const key = /data-beside-all="(timeline:chat:\d+)"/.exec(html)?.[1] ?? '';
  assert.deepEqual(names(says(new Set([key]))), ['Fix &lt;it&gt;', 'Look here', 'Answered you', 'You asked', 'Claude']);
});

test('every event with a line from start to stop', () => {
  setChatSides(withForm(chatSides(), 'timeline', 'lines'));
  const html = says();
  assert.deepEqual(names(html), ['Fix &lt;it&gt;', 'Answered you', 'Look here', 'Claude', 'Started']);
  assert.deepEqual(icons(html), ['start', 'answered', 'prompt', 'closed', 'start']);
  // The one that goes on comes from the top and has no stop; the others are capped at both ends.
  const rows = html.split('<button').slice(1).map((/** @type {string} */ row) => [...row.matchAll(/<path class="(\w+)"/g)].map(m => m[1]).filter(c => ['rest', 'work', 'wait', 'cap', 'lost'].includes(c)));
  assert.deepEqual(rows, [['work', 'cap'], ['work', 'cap'], ['work', 'cap'], ['work', 'cap'], ['work', 'cap']]);
});

test('an agent whose terminal is closed is greyed and says so in each look; the others are as before', () => {
  for (const form of ['jobs', 'lines', 'scale']) {
    setChatSides(withForm(chatSides(), 'timeline', form));
    const rows = says().split('<button').slice(1), closed = rows.filter((/** @type {string} */ row) => row.includes('tl-closed'));
    assert.ok(closed.length > 0 && closed.every((/** @type {string} */ row) => row.includes('Claude')), form);
    const saying = rows.filter((/** @type {string} */ row) => /<small>Closed\b/.test(row));
    assert.deepEqual(saying, closed.slice(0, 1), form);
  }
  setChatSides(withPart(withForm(chatSides(), 'timeline', 'jobs'), 'timeline', 'times'));
  assert.match(says(), /<small>Closed<\/small>/, 'without the times too');
});

test('a new round after a rest has a row, so the rest is not drawn as work', () => {
  ws.news = [news('gone', 'start', 90), news('gone', 'done', 80), news('gone', 'again', 20), news('gone', 'done', 15)];
  setChatSides(withForm(chatSides(), 'timeline', 'lines'));
  const html = says();
  assert.deepEqual(names(html).slice(0, 3), ['Claude', 'Working again', 'Done']);
  assert.match(html.split('<button')[2], /class="work" d="M4 0V13"\/><path class="rest" d="M4 13V26"/);
});

test('it is made again only when something changed', () => {
  const before = says();
  ws.news = [];
  assert.equal(says(), before, 'the chat drawn while its agent works');
  emit(EVENTS.sidebar);
  assert.notEqual(says(), before);
});

test('a prompt sent meanwhile has a row with its own words', () => {
  ws.news = [news('chat', 'prompt', 30, 'First one'), news('chat', 'again', 30), news('chat', 'prompt', 28, 'And this'), news('chat', 'done', 25)];
  setChatSides(withForm(chatSides(), 'timeline', 'lines'));
  assert.deepEqual(names(says()), ['Answered you', 'And this', 'First one']);
});

test('drawn to scale, each is a block that goes to its terminal', () => {
  setChatSides(withForm(chatSides(), 'timeline', 'scale'));
  const html = says();
  assert.deepEqual([...html.matchAll(/class="tl-block ([\w -]+)" data-beside-news="([^"]*)"[^>]*?(disabled)?>/g)].map(m => [m[1], m[2]]), [['working', 'Fix &lt;it&gt;'], ['done', 'chat'], ['closed tl-closed', 'gone']]);
  assert.match(html, /40m with nothing/);
});

test('the menu changes how it shows and what it leaves out, and that is kept', () => {
  const entry = (/** @type {string} */ label) => /** @type {any} */ (sideItemEntries('timeline', () => true).find((/** @type {any} */ e) => e.label === label));
  assert.deepEqual(['One row for each', 'Line from start to stop', 'Drawn to scale'].map(l => entry(l).picked), [true, false, false]);
  assert.match(says(), /class="tl coloured".*tl-agent.*10:00|class="tl coloured".*tl-agent/s);
  for (const label of ['Coloured icons', 'Agent icons', 'Start and stop times']) {
    assert.equal(entry(label).checked, true);
    entry(label).action();
    assert.equal(entry(label).checked, false);
  }
  assert.doesNotMatch(says(), /coloured|tl-agent| - now<\/small>/);
  assert.deepEqual(sidesFrom(JSON.parse(JSON.stringify(chatSides())), 'contents').off, { timeline: ['colours', 'agents', 'times'] });
  entry('Agent icons').action();
  assert.match(says(), /tl-agent/);
});

test('what an item leaves out is only what it has', () => {
  assert.deepEqual(sidesFrom({ left: [], right: [], off: { timeline: ['times', 'x'], plan: ['times'], todo: 7 } }, 'contents').off, { timeline: ['times'] });
  assert.equal(withPart(withPart({ left: [], right: [], forms: {} }, 'timeline', 'times'), 'timeline', 'times').off, undefined);
});

test('a click goes to whose it is, and another computer’s workspace has no time line', () => {
  const at = (/** @type {string} */ id) => /** @type {any} */ ({ hasAttribute: (/** @type {string} */ a) => a === 'data-beside-news', getAttribute: () => id, dataset: { at: String(NOW) } });
  assert.equal(clickMore(/** @type {any} */ (state.tabs.get('chat')), at('Fix <it>')), true);
  assert.equal(ws.focusId, 'Fix <it>');
  ws.remote = 'pc';
  assert.equal(says(), '');
});
