// What comes in while the notification center is closed (js/inboxalert.js): in Normal the center's button flashes
// once; in Minimal a tab on the right edge has a dot per notification, and one that needs the user or failed peeks out
// of it. Finished ones only add a dot (a team's finished work is in inbox-alert-team.e2e.mjs). A click on the peek opens
// the center, and the tab goes while it's open.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/inboxalert.js js/inboxballoon.js js/inbox.js css/inbox.css css/panes.css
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

/** Says what a terminal's agent does now, as its hooks would. @param {string} name @param {object} agent */
const agentSays = (name, agent) => app.eval(async (t, name, agent) => {
  const { state, emit, EVENTS } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(tab => tab.name === name);
  tab.agent = { at: Date.now(), ...agent };
  emit(EVENTS.agent, tab);
  emit(EVENTS.tab, tab);
}, name, agent);

const setLayout = layout => app.eval(async (t, layout) => {
  const prefs = await t.import('preferences.js');
  prefs.updateSettings('interface', { layout, minimalButtons: 'dock' });
}, layout);

/** The edge tab as it is: shown or not, its dots' kinds, its count, and the peek's text. */
const edge = () => app.eval(t => ({
  shown: !t.$('.inbox-edge').hidden,
  dots: [...t.$$('.inbox-edge-tab .inbox-dot')].map(d => d.className.replace('inbox-dot', '').trim()),
  count: t.$('.inbox-edge-count')?.textContent ?? '',
  peek: t.$('.inbox-peek').hidden ? '' : t.$('.inbox-peek').textContent,
}));

before(async () => {
  app = await startApp({ name: 'inbox-alert' });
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

step('in Normal, something that needs you flashes the closed center\'s button, and no tab shows', async () => {
  await app.eval(t => {
    globalThis.inboxFlashed = false;
    new globalThis.MutationObserver(() => {
      const glow = t.$('#inbox-button > .pane-arrived');
      if (glow) globalThis.inboxFlashed = globalThis.getComputedStyle(glow).animationName;
    })
      .observe(t.$('#inbox-button'), { childList: true });
  });
  await agentSays('asks', { state: 'needs-input', tool: 'Bash', target: 'npm test' });
  await until(() => app.eval(() => globalThis.inboxFlashed), 'the button flashed');
  assert.equal(await app.eval(() => globalThis.inboxFlashed), 'button-arrived', 'its own pulses, not the pane\'s blink');
  assert.equal((await edge()).shown, false);
});

step('in Minimal, the tab has a dot per notification, and an error peeks out', async () => {
  await setLayout('minimal');
  await until(async () => (await edge()).shown, 'the tab shows');
  assert.deepEqual((await edge()).dots, ['ask']);
  await agentSays('fails', { state: 'error', reason: 'Connection refused', unread: true });
  await until(async () => (await edge()).peek.includes('Connection refused'), 'the error peeks out');
  const now = await edge();
  assert.deepEqual(now.dots, ['err', 'ask']);
  assert.equal(now.count, '2');
});

step('a finished agent only adds a dot', async () => {
  await app.eval(t => { t.$('.inbox-peek').hidden = true; });
  await agentSays('ends', { state: 'done', message: 'All done', unread: true });
  await until(async () => (await edge()).count === '3', 'three dots');
  assert.equal((await edge()).peek, '');
});

step('a click on the peek opens the center, and the tab goes while it\'s open', async () => {
  await agentSays('ends', { state: 'needs-input', tool: 'Edit', target: 'a.txt' });
  await until(async () => (await edge()).peek !== '', 'it peeks');
  await app.click('.inbox-peek');
  await app.waitFor('#inbox.inbox-panel:not([hidden])');
  assert.equal((await edge()).shown, false);
  await app.click('[data-inbox="close"]');
  await until(async () => (await edge()).shown, 'back when it closes');
  await setLayout('normal');
  await until(async () => !(await edge()).shown, 'gone in Normal');
});

step('with the center\'s Open switch on, something that needs you opens the center, leaving the keys where they were', async () => {
  const openSetting = () => app.eval(async t => (await t.import('store.js')).getSetting('notifications.openCenter'));
  // Left on Done, it opens where the error shows.
  await app.click('#inbox-button');
  await app.click('[data-inbox="autoOpen"]');
  await app.waitFor('[data-inbox="autoOpen"][aria-pressed="true"]');
  assert.equal(await openSetting(), true);
  await app.click('[data-inbox-tab="done"]');
  await app.click('[data-inbox="close"]');
  await app.eval(t => t.$('.pane .xterm textarea').focus());
  await agentSays('ends', { state: 'error', reason: 'Out of memory', unread: true });
  await app.waitFor('#inbox.inbox-panel:not([hidden])');
  assert.match(await app.eval(t => t.$('#inbox').textContent), /Out of memory/);
  assert.equal(await app.eval(t => globalThis.document.activeElement === t.$('.pane .xterm textarea')), true, 'the terminal keeps the keys');
  await app.click('[data-inbox="autoOpen"]');
  await app.waitFor('[data-inbox="autoOpen"][aria-pressed="false"]');
  assert.equal(await openSetting(), false);
  await app.click('[data-inbox="close"]');
});

step('the Open switch is in the center, not in Settings', async () => {
  const inSettings = await app.eval(async t => {
    const { default: section } = await t.import('settings/notifications.js');
    return section.html().includes('openCenter');
  });
  assert.equal(inSettings, false);
});

step('closing a terminal takes what it asked away, and keeps what it failed in Errors', async () => {
  const says = detail => app.eval(async (t, d) => (await t.import('inbox.js')).allNotes().notes.some(n => n.detail === d), detail);
  await agentSays('fails', { state: 'error', reason: 'Disk full', unread: true });
  await agentSays('fails', { state: 'needs-input', tool: 'Write', target: 'b.txt' });
  await until(() => says('Allow Write?'), 'it asks');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { closeTab } = await t.import('panes.js');
    closeTab([...state.tabs.values()].find(x => x.name === 'fails'));
  });
  await until(async () => !(await says('Allow Write?')), 'what it asked went with it');
  assert.equal(await says('Disk full'), true, 'its error is kept until cleared');
});
