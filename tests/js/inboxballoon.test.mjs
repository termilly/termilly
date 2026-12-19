// Tests for Minimal's balloons beside the dots (src/Termilly.Desktop/wwwroot/js/inboxalert.js, inboxballoon.js): a
// finished run and a task the team accepted on its own show one, as what needs you or failed does.
// Run with: node --test tests/js/inboxballoon.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
await import(`${js}/inboxalert.js`);
const { state, emit, agentChanged, EVENTS } = await import(`${js}/store.js`);
const { teams } = await import(`${js}/teamstate.js`);
const { button } = await import(`${js}/inbox.js`);
const { inboxShown, toggleInbox } = await import(`${js}/inboxpanel.js`);
const { OPEN_SETTING } = await import(`${js}/inboxautoopen.js`);
const { setWindowState } = await import(`${js}/windowshown.js`);
const { setSetting } = await import(`${js}/preferences.js`);
const { TEAM_INBOX, TEAM_TASK_STATE, TEAM_ROLE, TEAM_MESSAGE, RUN_STATE, AGENT_STATE } = await import(`${js}/constants.js`);

/** Longer than a balloon stays. */
const GONE_MS = 6000;
const element = key => made.find(e => e.origin === 'inboxalert.js' && e.key === key);
/** @type {any} */
let peek;
const says = () => (peek.hidden ? '' : peek.innerHTML);

let runs = 0;
const later = () => new Date(Date.now() + 1).toISOString();
const before = () => new Date(Date.now() - 60_000).toISOString();

/** A run with one task still to do, so an accepted one has its own row. @param {object} [over] */
function run(over = {}) {
  const id = `r${++runs}`;
  return { id, name: `Run ${id}`, state: RUN_STATE.running, team: { asks: { plan: true, land: true, goal: true }, members: [] },
    members: [], inbox: [], messages: [], tasks: [task(9, { state: TEAM_TASK_STATE.working })], ...over };
}
const task = (number, over = {}) => ({ number, title: `Task ${number}`, role: TEAM_ROLE.builder, state: TEAM_TASK_STATE.landed, after: [], ...over });
const landedAt = (number, at = later()) => ({ from: 'you', to: 'b1', kind: TEAM_MESSAGE.landed, text: `#${number} accepted`, at });
/** A run whose task #1 is in. @param {object} [over] the task's @param {object} [more] the run's */
const accepted = (over = { acceptedByItself: true }, more = {}) => {
  const r = run(more);
  r.tasks.unshift(task(1, over));
  r.messages.push(landedAt(1));
  return r;
};
const ask = (kind, text, over = {}) => ({ id: `${kind}-${++runs}`, kind, task: null, from: 'termilly', text, choices: [], at: later(), forYou: true, answer: null, ...over });
const finished = (text = 'The goal looks met', over = {}) => run({ tasks: [task(1)], inbox: [ask(TEAM_INBOX.goal, text, over)] });

function arrive(...more) {
  teams.runs.push(...more);
  emit(EVENTS.teams);
}

beforeEach(() => {
  peek ??= element('.inbox-peek');
  state.settings.interface = { ...state.settings.interface, layout: 'minimal' };
  setSetting(OPEN_SETTING, false);
  if (inboxShown()) toggleInbox();
  mock.timers.tick(GONE_MS);
  peek.hidden = true;
  teams.runs = [];
  teams.loaded = true;
});

test('a finished run shows a balloon, for five seconds', () => {
  arrive(finished('Export is done'));
  assert.match(says(), /Export is done/);
  emit(EVENTS.settings);
  assert.match(says(), /Export is done/, 'a redraw keeps it');
  mock.timers.tick(GONE_MS);
  assert.equal(says(), '');
});

test('a task Auto accept took shows a balloon, also with its accept card closed', () => {
  const r = accepted();
  r.inbox.push(ask(TEAM_INBOX.land, 'Accept #1?', { task: 1, answer: 'Land' }));
  arrive(r);
  assert.match(says(), /Accepted: #1 Task 1/);
});

test('a task a team that does not ask took shows a balloon', () => {
  arrive(accepted({}, { team: { asks: { land: false }, members: [] } }));
  assert.match(says(), /Accepted: #1/);
});

test('a task you accepted shows none', () => {
  arrive(accepted({}));
  assert.equal(says(), '');
});

test('nor one you accepted from a card of a team that does not ask', () => {
  const r = accepted({}, { team: { asks: { land: false }, members: [] } });
  r.inbox.push(ask(TEAM_INBOX.land, 'It did not go in', { task: 1, answer: 'Land' }));
  arrive(r);
  assert.equal(says(), '');
});

test('nor a mock-up or a review row', () => {
  arrive(accepted({ acceptedByItself: true, role: TEAM_ROLE.designer }), accepted({ acceptedByItself: true, role: TEAM_ROLE.reviewer }));
  assert.equal(says(), '');
});

test('nothing from before the start, and no finish already answered', () => {
  const old = accepted();
  old.messages = [landedAt(1, before())];
  arrive(old, finished('Long done', { at: before() }), finished('Answered', { answer: 'Close' }));
  assert.equal(says(), '');
});

test('what needs you wins over a finished one that is newer, and keeps its place', () => {
  const asks = run({ inbox: [ask(TEAM_INBOX.question, 'Which format?')] });
  arrive(asks, finished('Done as well', { at: new Date(Date.now() + 1000).toISOString() }));
  assert.match(says(), /Which format\?/);
  arrive(finished('Another one done'));
  assert.match(says(), /Which format\?/);
});

test('a failed task replaces a finished one', () => {
  arrive(finished('All good'));
  arrive(run({ inbox: [ask(TEAM_INBOX.failed, 'The build broke')] }));
  assert.match(says(), /The build broke/);
});

test('in Normal a finished run neither flashes the button nor opens the center', () => {
  state.settings.interface.layout = 'normal';
  let flashes = 0;
  const append = button.append;
  button.append = () => { flashes++; };
  arrive(finished(), accepted());
  button.append = append;
  assert.equal(flashes, 0);
  assert.equal(inboxShown(), false);
});

for (const layout of ['normal', 'minimal']) {
  test(`with the Open switch on, a finished run opens the center in ${layout}, with no balloon`, () => {
    state.settings.interface.layout = layout;
    setSetting(OPEN_SETTING, true);
    arrive(finished('Done, so it shows'));
    assert.equal(inboxShown(), true);
    assert.equal(says(), '');
  });

  test(`with the Open switch on, a task the team accepted itself opens the center in ${layout}`, () => {
    state.settings.interface.layout = layout;
    setSetting(OPEN_SETTING, true);
    arrive(accepted());
    assert.equal(inboxShown(), true);
  });

  test(`with the Open switch on, a task you accepted, or one from before the start, does not open it in ${layout}`, () => {
    state.settings.interface.layout = layout;
    setSetting(OPEN_SETTING, true);
    const old = accepted();
    old.messages = [landedAt(1, before())];
    arrive(accepted({}), old);
    assert.equal(inboxShown(), false);
  });

  test(`with the Open switch on, an agent that finished opens the center in ${layout}`, () => {
    state.settings.interface.layout = layout;
    setSetting(OPEN_SETTING, true);
    const tab = /** @type {any} */ ({ id: `done-${layout}`, wsId: 'w1', name: 'claude', tags: [] });
    state.tabs.set(tab.id, tab);
    tab.agent = { state: AGENT_STATE.done, at: Date.now() + 1, unread: true };
    agentChanged(tab);
    emit(EVENTS.tab, tab); // what the next frame does (store.js activityChanged); the stub page has no frames
    assert.equal(inboxShown(), true);
  });

  test(`with the Open switch on, an agent that finished in front of you opens the center too in ${layout}`, () => {
    state.settings.interface.layout = layout;
    setSetting(OPEN_SETTING, true);
    // In the workspace on screen, the window in front: in view, so its Done lands in the center already seen.
    setWindowState({ minimized: false, active: true });
    state.activeId = 'w-shown';
    const tab = /** @type {any} */ ({ id: `seen-${layout}`, wsId: 'w-shown', name: 'claude', tags: [] });
    state.tabs.set(tab.id, tab);
    tab.agent = { state: AGENT_STATE.done, at: Date.now() + 1 };
    agentChanged(tab);
    emit(EVENTS.tab, tab);
    assert.equal(tab.agent.unread, false);
    assert.equal(inboxShown(), true);
  });
}

test('a click on it opens the center at its row, from another tab and a folded group', () => {
  state.inbox.tab = 'errors';
  state.inbox.folded = ['done'];
  arrive(finished('Click me'));
  peek.click();
  assert.equal(inboxShown(), true);
  assert.equal(state.inbox.tab, 'all');
  assert.deepEqual(state.inbox.folded, []);
});
