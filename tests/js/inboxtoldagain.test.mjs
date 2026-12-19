// Tests for a team's news beside Minimal's dots (src/Termilly.Desktop/wwwroot/js/teamalerts.js, inboxalert.js): a
// question told again shows its balloon again, and what a balloon says isn't said in a notice too.
// Run with: node --test tests/js/inboxtoldagain.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
await import(`${js}/inboxalert.js`);
await import(`${js}/teamalerts.js`);
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { teams } = await import(`${js}/teamstate.js`);
const { button } = await import(`${js}/inbox.js`);
const { inboxShown, toggleInbox } = await import(`${js}/inboxpanel.js`);
const { OPEN_SETTING } = await import(`${js}/inboxautoopen.js`);
const { setSetting } = await import(`${js}/preferences.js`);
const { HOST } = await import(`${js}/protocol.js`);
const { TEAM_INBOX, TEAM_TASK_STATE, TEAM_ROLE, RUN_STATE } = await import(`${js}/constants.js`);

/** Longer than a balloon or a notice stays. */
const GONE_MS = 6000;
/** @type {any} */
let peek;
/** @type {any} */
let toasts;
const says = () => (peek.hidden ? '' : peek.innerHTML);
const noticed = () => toasts.children.length;

let ids = 0;
const later = () => new Date(Date.now() + 1).toISOString();
const ask = (kind, text) => ({ id: `${kind}-${++ids}`, kind, task: null, from: 'termilly', text, choices: [], at: later(), forYou: true, answer: null });
function run(item) {
  const id = `r${++ids}`;
  const done = item.kind === TEAM_INBOX.goal;
  return { id, name: `Run ${id}`, state: RUN_STATE.running, team: { asks: { plan: true, land: true, goal: true }, members: [] }, members: [], messages: [], inbox: [item],
    tasks: [{ number: 1, title: 'Task 1', role: TEAM_ROLE.builder, state: done ? TEAM_TASK_STATE.landed : TEAM_TASK_STATE.working, after: [] }] };
}

const tell = (r, again = false) => hear(JSON.stringify({ type: HOST.teamNeedsYou, run: r.id, runName: r.name, again, item: r.inbox[0] }));

/** The host's order: what needs you first, then the run's new state. */
function ask1(kind, text) {
  const r = run(ask(kind, text));
  tell(r);
  teams.runs.push(r);
  emit(EVENTS.teams);
  return r;
}

beforeEach(() => {
  peek ??= made.find(e => e.origin === 'inboxalert.js' && e.key === '.inbox-peek');
  toasts ??= made.find(e => e.origin === 'toasts.js' && e.className === 'toasts');
  state.settings.interface = { ...state.settings.interface, layout: 'minimal' };
  setSetting(OPEN_SETTING, false);
  setSetting('notifications.done', true);
  if (inboxShown()) toggleInbox();
  mock.timers.tick(GONE_MS);
  peek.hidden = true;
  teams.runs = [];
  teams.loaded = true;
  emit(EVENTS.teams);
});

for (const kind of [TEAM_INBOX.question, TEAM_INBOX.noReport]) {
  test(`${kind} told again shows its balloon again, for five seconds`, () => {
    const r = ask1(kind, 'Which format?');
    mock.timers.tick(GONE_MS);
    assert.equal(says(), '');
    tell(r, true);
    assert.match(says(), /Which format\?/);
    mock.timers.tick(GONE_MS);
    assert.equal(says(), '');
  });
}

test('an answered question told again shows none', () => {
  const r = ask1(TEAM_INBOX.question, 'Which format?');
  mock.timers.tick(GONE_MS);
  r.inbox[0] = { ...r.inbox[0], answer: 'CSV' };
  emit(EVENTS.teams);
  tell(r, true);
  assert.equal(says(), '');
});

test('told again replaces a finished balloon', () => {
  const r = ask1(TEAM_INBOX.question, 'Which format?');
  mock.timers.tick(GONE_MS);
  ask1(TEAM_INBOX.goal, 'All done');
  assert.match(says(), /All done/);
  tell(r, true);
  assert.match(says(), /Which format\?/);
});

test('told again in Normal neither flashes the button nor opens the center', () => {
  state.settings.interface.layout = 'normal';
  const r = ask1(TEAM_INBOX.question, 'Which format?');
  setSetting(OPEN_SETTING, true);
  let flashes = 0;
  const append = button.append;
  button.append = () => { flashes++; };
  tell(r, true);
  button.append = append;
  assert.equal(flashes, 0);
  assert.equal(inboxShown(), false);
});

test('in Minimal a balloon comes without a notice', () => {
  for (const [kind, text] of [[TEAM_INBOX.goal, 'All done'], [TEAM_INBOX.question, 'Which format?'], [TEAM_INBOX.failed, 'It broke']]) {
    ask1(kind, text);
    assert.match(says(), new RegExp(text.replace('?', '\\?')));
    assert.equal(noticed(), 0, kind);
  }
});

test('in Normal the notice comes as before', () => {
  state.settings.interface.layout = 'normal';
  ask1(TEAM_INBOX.question, 'Which format?');
  assert.equal(noticed(), 1);
});

test('a finished run that loses to what needs you keeps its notice', () => {
  ask1(TEAM_INBOX.question, 'Which format?');
  ask1(TEAM_INBOX.goal, 'All done');
  assert.match(says(), /Which format\?/);
  assert.equal(noticed(), 1);
});

test('with the Open switch on, a finished run opens the center and keeps its notice, as what needs you does', () => {
  setSetting(OPEN_SETTING, true);
  ask1(TEAM_INBOX.goal, 'All done');
  assert.equal(inboxShown(), true);
  assert.equal(says(), '');
  assert.equal(noticed(), 1);
  toggleInbox();
  ask1(TEAM_INBOX.question, 'Which format?');
  assert.equal(noticed(), 2);
});

test('a question from before the start, passed to you only now, keeps its notice', () => {
  const r = run({ ...ask(TEAM_INBOX.question, 'An old one'), at: new Date(Date.now() - 60_000).toISOString() });
  tell(r);
  assert.equal(noticed(), 1);
});

test('two questions before one run update: one has the balloon, the other keeps its notice', () => {
  const r = run(ask(TEAM_INBOX.question, 'The first one'));
  r.inbox.push({ ...ask(TEAM_INBOX.question, 'The second one'), at: new Date(Date.now() + 2).toISOString() });
  for (const item of r.inbox) hear(JSON.stringify({ type: HOST.teamNeedsYou, run: r.id, runName: r.name, again: false, item }));
  teams.runs.push(r);
  emit(EVENTS.teams);
  assert.equal(noticed(), 1);
  assert.match(toasts.children[0].innerHTML, /The first one/);
  assert.match(says(), /The second one/);
  // The next one, after the update, has its balloon without a notice again.
  mock.timers.tick(GONE_MS);
  ask1(TEAM_INBOX.question, 'A later one');
  assert.equal(noticed(), 0);
});

/** Tells each ask of a run, with a redraw that brings nothing new between them, then the run's new state. */
function tellAll(r) {
  for (const item of r.inbox) {
    hear(JSON.stringify({ type: HOST.teamNeedsYou, run: r.id, runName: r.name, again: false, item }));
    emit(EVENTS.teams);
  }
  teams.runs.push(r);
  emit(EVENTS.teams);
}

test('a redraw between two questions drops neither', () => {
  const r = run(ask(TEAM_INBOX.question, 'The first one'));
  r.inbox.push({ ...ask(TEAM_INBOX.question, 'The second one'), at: new Date(Date.now() + 2).toISOString() });
  tellAll(r);
  assert.match(says(), /The second one/);
  assert.equal(noticed(), 1);
  assert.match(toasts.children[0].innerHTML, /The first one/);
});

for (const kind of [TEAM_INBOX.question, TEAM_INBOX.failed]) {
  test(`a finished run told before a ${kind} keeps its notice, the ${kind} has the balloon alone`, () => {
    const r = run(ask(TEAM_INBOX.goal, 'All done'));
    r.inbox.push(ask(kind, 'Look here'));
    tellAll(r);
    assert.match(says(), /Look here/);
    assert.equal(noticed(), 1);
    assert.match(toasts.children[0].innerHTML, /All done/);
  });
}

test('with the Open switch on, a question that opens the center leaves the finished run its notice', () => {
  setSetting(OPEN_SETTING, true);
  const r = run(ask(TEAM_INBOX.goal, 'All done'));
  r.inbox.push(ask(TEAM_INBOX.question, 'Look here'));
  tellAll(r);
  assert.equal(inboxShown(), true);
  assert.equal(says(), '');
  assert.equal(noticed(), 2);
});
