// The notification center as a sidebar (js/inboxpanel.js): the title bar's button docks it on the right and takes it
// away again; tabs All, Needs you, Done and Errors, All showing the groups by status (Needs you, Errors, Done,
// Schedules); Done keeps a finish after its agent goes on, seen or not; a group folds away and clears on its own; a
// permission is answered with Allow, a question with a reply, a bell only looked at with Acknowledge; the bell counts
// what needs you; one column at any width, and its grip survives a redraw.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/inbox*.js css/inbox*.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

let app;
let failed = false;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** The room the sidebar takes on the right of the terminals, in pixels. */
const room = () => app.eval(t => parseFloat(t.$('#workspace').style.getPropertyValue('--inbox-dock')) || 0);

/** The groups' names and their rows' names, top to bottom. */
const feed = () => app.eval(t => ({
  groups: [...t.$$('.inbox-group-fold .name')].map(n => n.textContent),
  names: [...t.$$('.inbox-feed .inbox-item .name')].map(n => n.textContent),
}));

/**
 * Says what a terminal's agent does now, as its hooks would: three terminals, by name.
 * @param {string} name
 * @param {object} agent
 */
const agentSays = (name, agent) => app.eval(async (t, name, agent) => {
  const { state, emit, EVENTS } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(tab => tab.name === name);
  tab.agent = { at: Date.now(), ...agent };
  emit(EVENTS.agent, tab);
  emit(EVENTS.tab, tab);
}, name, agent);

/** A row of the feed by its terminal's name, as a selector: the first, the newest of its group. @param {string} name */
const rowOf = name => app.eval(async (t, name) => {
  const { state } = await t.import('store.js');
  return `.inbox-feed .inbox-row[data-pane="${[...state.tabs.values()].find(x => x.name === name).id}"]`;
}, name);

/** The tabs' counts, by tab, and the bell's. */
const counts = () => app.eval(t => ({
  tabs: Object.fromEntries([...t.$$('.inbox-tabs [data-inbox-tab]')].map(b => [b.dataset.inboxTab, b.querySelector('span')?.textContent ?? ''])),
  bell: t.$('#inbox-button .tool-count').hidden ? '' : t.$('#inbox-button .tool-count').textContent,
}));

/** @param {string} tab */
const pickTab = tab => app.click(`[data-inbox-tab="${tab}"]`);

before(async () => {
  app = await startApp({ name: 'inbox-sidebar' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { newTab } = await t.import('panes.js');
    [...state.tabs.values()][0].name = 'asks';
    newTab({ name: 'fails' });
    newTab({ name: 'ends' });
  });
});

after(async () => { await app?.stop({ failed }); });

step('the button docks the notification center on the right, and no dropdown opens', async () => {
  assert.equal(await room(), 0);
  await app.click('#inbox-button');
  await app.waitFor('#inbox.inbox-panel .inbox-empty', { text: 'No notifications.' });
  await until(async () => (await room()) > 0, 'the terminals make room for it');
  assert.equal(await app.eval(t => !!t.$('.popover.inbox:not([hidden])')), false);
  assert.equal(await app.eval(async t => (await t.import('store.js')).state.inbox.open), true);
});

step('one thing looks selected at a time: the notification center in focus, the terminal\'s ring goes; back in the terminal, it returns', async () => {
  /** The ring of the terminal in use, and whether the notification center shows its own. */
  const rings = () => app.eval(t => ({
    terminal: globalThis.getComputedStyle(t.$('.pane.focused')).boxShadow !== 'none',
    panel: globalThis.getComputedStyle(t.$('.inbox-panel')).boxShadow !== 'none',
  }));
  await app.eval(t => t.$('.inbox-panel').focus());
  await until(async () => !(await rings()).terminal, 'the terminal steps back');
  assert.deepEqual(await rings(), { terminal: false, panel: true });
  await app.eval(t => t.$('.pane.focused .xterm-helper-textarea').focus());
  await until(async () => (await rings()).terminal, 'the terminal is selected again');
  assert.deepEqual(await rings(), { terminal: true, panel: false });
});

step('each note is in its status\'s group: Needs you, Errors, Done, then Schedules', async () => {
  await agentSays('asks', { state: 'needs-input', tool: 'Bash', target: 'npm test' });
  await agentSays('fails', { state: 'error', reason: 'Connection refused', unread: true });
  await agentSays('ends', { state: 'done', message: 'All done', unread: true });
  await app.eval(async t => (await t.import('inbox.js')).addScheduleNote({ id: 'r1', title: 'Nightly', detail: 'Worked', failed: false, at: Date.now() }));
  await until(async () => (await feed()).names.length === 4, 'four rows');
  const { groups, names } = await feed();
  assert.deepEqual(groups, ['Needs you', 'Errors', 'Done', 'Schedules']);
  assert.deepEqual(names, ['asks', 'fails', 'ends', 'Nightly']);
  assert.match(await app.eval(t => t.$('.inbox-tabs .on').textContent), /^All/);
  assert.deepEqual(await counts(), { tabs: { all: '', needs: '1', done: '1', errors: '1' }, bell: '1' });
});

step('Done keeps a finish after its agent goes on, and each tab shows its group, remembered', async () => {
  await agentSays('ends', { state: 'idle' });
  await until(async () => (await feed()).names.join() === 'asks,fails,ends,Nightly', 'the finish is kept');
  await pickTab('errors');
  await until(async () => (await feed()).names.join() === 'fails', 'only the error');
  assert.equal(await app.text('.inbox-day'), 'Today');
  assert.equal(await app.eval(async t => (await t.import('store.js')).state.inbox.tab), 'errors');
  await pickTab('done');
  await until(async () => (await feed()).names.join() === 'ends', 'only the finish');
  await pickTab('needs');
  await until(async () => (await feed()).names.join() === 'asks', 'only what needs you');
  await pickTab('all');
  await until(async () => (await feed()).names.length === 4, 'all again');
  const saved = await app.eval(async t => (await t.import('store.js')).state.inbox.history.map(r => r.status).sort());
  assert.deepEqual(saved, ['done', 'error'], 'Done and Errors are saved');
});

step('a finish watched as it happens is in Done, seen, counted with the rest, and stays bright until clicked', async () => {
  await agentSays('ends', { state: 'done', message: 'Watched', unread: false });
  await app.waitFor('.inbox-feed .inbox-row', { text: 'Watched' });
  // A tab counts every row it lists, read or not.
  const doneRows = await app.eval(async t => (await t.import('store.js')).state.inbox.history.filter(r => r.status === 'done').length);
  assert.equal((await counts()).tabs.done, String(doneRows));
  const key = await app.eval(t => [...t.$$('.inbox-feed .inbox-row')].find(r => r.textContent.includes('Watched'))?.dataset.key);
  const watched = `.inbox-feed .inbox-row[data-key="${key}"]`;
  await app.waitFor(`${watched}:not(.seen)`, { text: 'Watched' });
  await app.click(`${watched} .inbox-item`);
  await app.waitFor(`${watched}.seen`, { text: 'Seen: you were looking' });
  // Opening an unread one makes it seen, and dims it, too.
  const fails = await rowOf('fails');
  assert.equal(await app.eval((t, s) => t.$(s).classList.contains('seen'), fails), false, 'the error is bright before');
  await app.click(`${fails} .inbox-item`);
  await app.waitFor(`${fails}.seen`);
  assert.equal((await counts()).tabs.errors, '1', 'an opened error is still counted: the tab lists it');
});

step('a group folds away and back, and stays folded', async () => {
  const group = await app.eval(t => t.$('.inbox-group-fold').dataset.fold);
  assert.equal(group, 'needs');
  await app.click(`[data-fold="${group}"]`);
  await until(async () => !(await feed()).names.includes('asks'), 'Needs you folded');
  assert.deepEqual(await app.eval(async t => (await t.import('store.js')).state.inbox.folded), [group]);
  await app.click(`[data-fold="${group}"]`);
  await until(async () => (await feed()).names.includes('asks'), 'unfolded');
});

step('Preview of a permission whose prompt can\'t be read shows the screen, with no choices', async () => {
  await app.click(`${await rowOf('asks')} [data-preview]`);
  await app.waitFor('.cv-preview .cv-preview-text');
  assert.equal(await app.eval(t => t.$$('.cv-preview [data-choice]').length), 0);
  await app.click('.cv-preview [data-cancel]');
  await app.waitFor('.cv-preview', { gone: true });
});

/**
 * Types a key into a terminal's agent as the keyboard does (terminals.js agentInput).
 * @param {string} name
 * @param {string} data
 */
const typeKey = (name, data) => app.eval(async (t, name, data) => {
  const { state } = await t.import('store.js');
  const { agentInput } = await t.import('terminals.js');
  agentInput([...state.tabs.values()].find(tab => tab.name === name), data);
}, name, data);

/** A Bash permission prompt as Claude Code draws it: Yes / No. */
const YES_NO = ['Bash command', '  npm test', 'Do you want to proceed?', '❯ 1. Yes', '  2. No'];
/** The same with "don't ask again": three choices. */
const YES_ALWAYS_NO = ['Bash command', '  npm test', 'Do you want to proceed?', '❯ 1. Yes', '  2. Yes, and don\'t ask again for npm test commands', '  3. No'];
/** A reply with a numbered list, before its prompt is drawn (the hook came first). */
const NUMBERED_OUTPUT = ['Plan:', '1. Read', '2. Fix', '9. Ship'];

/**
 * Clears a terminal's screen and draws these lines on it, as the agent would.
 * @param {string} name
 * @param {string[]} lines
 */
const screenShows = (name, lines) => app.eval(async (t, name, text) => {
  const { state } = await t.import('store.js');
  const term = [...state.tabs.values()].find(tab => tab.name === name).view.term;
  await new Promise(done => term.write(text, done));
}, name, `\x1b[2J\x1b[3J\x1b[H${lines.join('\r\n')}\r\n`);

/** A permission note that asks: the agent waits, the note is unread with Allow and Deny, the phone sees it live. */
const ASKING = Object.freeze({ state: 'needs-input', unread: true, allow: true, deny: true, phoneLive: true });

/**
 * How a terminal's note is after it's drawn again (as anything the agent says would draw it).
 * @param {string} name
 * @param {string} row the note's row, as a selector
 */
const noteNow = (name, row) => app.eval(async (t, name, row) => {
  const { state, emit, EVENTS } = await t.import('store.js');
  const { notesForPhone } = await t.import('inbox.js');
  const tab = [...state.tabs.values()].find(x => x.name === name);
  emit(EVENTS.tab, tab);
  await new Promise(done => globalThis.requestAnimationFrame(done));
  return {
    state: tab.agent.state,
    unread: !!t.$(`${row} .inbox-item.unread`),
    allow: !!t.$(`${row} [data-answer="approve"]`),
    deny: !!t.$(`${row} [data-answer="reject"]`),
    phoneLive: notesForPhone().find(n => n.id === tab.id)?.live,
  };
}, name, row);

/**
 * The asking terminal's agent asks for Bash with this on its screen; its note's row, once it shows Allow.
 * @param {string[]} screen
 */
async function askWith(screen) {
  await screenShows('asks', screen);
  await agentSays('asks', { state: 'needs-input', tool: 'Bash', target: 'npm test' });
  const row = await rowOf('asks');
  await app.waitFor(`${row} [data-answer="approve"]`);
  return row;
}

step('a permission is answered with Allow, and its note goes', async () => {
  const row = await rowOf('asks');
  await app.waitFor(`${row} [data-answer="approve"]`, { text: 'Allow' });
  await app.click(`${row} [data-answer="approve"]`);
  await until(() => app.eval(async t => [...(await t.import('store.js')).state.tabs.values()].find(x => x.name === 'asks').agent.state === 'working'), 'the agent works on');
  await app.waitFor(row, { gone: true });
});

step('9 on a Yes / No prompt keeps the note live with Allow and Deny; Deny takes it away', async () => {
  const row = await askWith(YES_NO);
  await typeKey('asks', '9');
  assert.deepEqual(await noteNow('asks', row), ASKING);
  await app.click(`${row} [data-answer="reject"]`);
  await app.waitFor(row, { gone: true });
});

step('3 on a three-choice prompt (3. No) answers it, and the note goes', async () => {
  const row = await askWith(YES_ALWAYS_NO);
  await typeKey('asks', '3');
  await app.waitFor(row, { gone: true });
});

step('numbered output before the prompt is drawn isn\'t its choices: 9 keeps the note live, Esc takes it away', async () => {
  const row = await askWith(NUMBERED_OUTPUT);
  await typeKey('asks', '9');
  assert.deepEqual(await noteNow('asks', row), ASKING);
  await typeKey('asks', '\x1b');
  await app.waitFor(row, { gone: true });
});

step('numbered output after a blank line under the prompt isn\'t its choice: 4 and 9 keep the note live, 2 (No) takes it away', async () => {
  const row = await askWith([...YES_NO, '', '9. Ship']);
  for (const key of ['4', '9']) {
    await typeKey('asks', key);
    assert.deepEqual(await noteNow('asks', row), ASKING, key);
  }
  await typeKey('asks', '2');
  await app.waitFor(row, { gone: true });
});

step('Enter (Allow) in the terminal takes the note away', async () => {
  const row = await askWith(YES_NO);
  await typeKey('asks', '\r');
  await app.waitFor(row, { gone: true });
});

step('a bell only looked at stays with Acknowledge, which takes it away; the bell counts it until then', async () => {
  await agentSays('asks', { state: 'attention', message: 'Have a look' });
  const row = await rowOf('asks');
  await app.waitFor(`${row} .inbox-reply`);
  await agentSays('asks', { state: 'idle' });
  await app.waitFor(`${row} [data-clear]`, { text: 'Acknowledge' });
  assert.equal((await counts()).bell, '1');
  await app.click(`${row} [data-clear]`);
  await app.waitFor(row, { gone: true });
  await until(async () => (await counts()).bell === '', 'the bell has nothing to count');
});

step('a question gets a reply typed into its terminal', async () => {
  await agentSays('asks', { state: 'attention', message: 'Which port?' });
  const row = await rowOf('asks');
  await app.waitFor(`${row} .inbox-reply`);
  await app.type(`${row} .inbox-reply`, '8080');
  await app.key(`${row} .inbox-reply`, 'Enter');
  await until(() => app.eval(async t => [...(await t.import('store.js')).state.tabs.values()].find(x => x.name === 'asks').agent.state === 'idle'), 'the agent took the reply');
  await app.waitFor(`${row} .inbox-reply`, { gone: true });
});

step('one column at any width, and a redraw keeps the grip', async () => {
  await app.eval(async t => {
    const panel = t.$('#inbox');
    globalThis.inboxGrip = panel.querySelector(':scope > .files-grip');
    panel.style.width = '300px';
    (await t.import('inbox.js')).addScheduleNote({ id: 'r2', title: 'Hourly', detail: 'Worked', failed: false, at: Date.now() });
  });
  await until(async () => (await feed()).names.includes('Hourly'), 'redrawn');
  assert.deepEqual((await feed()).groups, ['Errors', 'Done', 'Schedules']);
  // Drawn anew mid-drag, a new grip would lose the pointer and the drag would stop.
  assert.equal(await app.eval(t => t.$('#inbox > .files-grip') === globalThis.inboxGrip), true, 'the grip outlives the redraw');
  await app.eval(async t => {
    t.$('#inbox').style.width = '';
    (await t.import('inbox.js')).clear('r2');
  });
});

step('a row\'s ×, a group\'s Clear, and Clear all the rest', async () => {
  await app.click('.inbox-feed [data-clear="r1"]');
  await until(async () => !(await feed()).names.includes('Nightly'), 'Nightly gone');
  await app.eval(async t => (await t.import('inbox.js')).addScheduleNote({ id: 'r3', title: 'Weekly', detail: 'Worked', failed: false, at: Date.now() }));
  await until(async () => (await feed()).groups.includes('Schedules'), 'Schedules back');
  await app.click('[data-clear-group="schedule"]');
  await until(async () => !(await feed()).groups.includes('Schedules'), 'Schedules cleared');
  await app.click('[data-inbox="clearAll"]');
  await app.waitFor('#inbox .inbox-empty', { text: 'No notifications.' });
});

step('the button takes it away again, and the terminals get their room back', async () => {
  await app.click('#inbox-button');
  await app.waitFor('#inbox.inbox-panel', { gone: true });
  await until(async () => (await room()) === 0, 'the room given back');
  assert.equal(await app.eval(async t => (await t.import('store.js')).state.inbox.open), false);
});
