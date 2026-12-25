// "Allow everything" on a single agent terminal: turned on from its menu, the permission prompt waiting on its screen
// is answered Yes once; while it's on, the header shows "Allows everything" and its sidebar row an open lock. A click on
// the mark turns it off, and the next prompt waits again, with "Allow all from now on" on its notification-center row,
// which turns it back on and answers. The agent is the fake Codex (no hooks), whose prompt Termilly answers itself.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/alloweverything.js js/allowmark.js js/allowallbutton.js js/inboxrows.js js/inboxpanel.js js/tabmenu.js js/header.js js/sidebar.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until, noTour } from './gitsteps.mjs';

const MENU_LABEL = 'Allow everything';
const MARK = 'Allows everything';
const ALLOW_ALL = 'Allow all from now on';
/** How long a prompt is watched for an answer that must not come (ms). */
const NOT_ANSWERED_MS = 1500;
/** Codex's approval prompt; Enter takes the choice its pointer is on (the fake's digitMoves). */
const APPROVAL = ['', '  Would you like to run the following command?', '', '  $ rm -rf build', '',
  '› 1. Yes, proceed (y)', '  2. No, and tell Codex what to do differently (esc)', '  Press enter to confirm or esc to cancel'];

let repo;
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

/** What the fake agent got from its terminal, key by key, and how it ended. */
async function keyEvents() {
  try { return (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

/** Its agent waits on a permission prompt, as Codex's PermissionRequest hook would say. */
const asks = () => app.eval(async t => {
  const { state, agentChanged } = await t.import('store.js');
  const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE, HOOK_EVENT } = await t.import('constants.js');
  const tab = [...state.tabs.values()].find(x => x.view?.term);
  tab.agent = { state: AGENT_STATE.needsInput, source: AGENT_SOURCE.hooks, kind: AGENT_KIND.codex, event: HOOK_EVENT.permissionRequest,
    tool: 'Bash', target: 'rm -rf build', askedAt: Date.now() };
  agentChanged(tab);
});

/** The terminal as the user sees it: its flag, its agent's state, the header's mark and the sidebar's lock. */
const shown = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(x => x.view?.term);
  const mark = t.$$('.allow-mark').find(m => !m.hidden);
  const row = t.$(`.tab-row[data-tab="${tab.id}"]`);
  return { on: tab.allowEverything === true, agent: tab.agent?.state ?? null, mark: mark ? [...mark.childNodes].find(n => n.nodeType === 3)?.textContent.trim() ?? null : null,
    lock: row?.querySelector('.allow-lock')?.getAttribute('title') ?? null };
});

/** The terminal menu's Allow everything row: whether it's ticked (null when it isn't there); with `click`, clicks it. */
const menuItem = (click = false) => app.eval(async (t, label, click) => {
  const { state } = await t.import('store.js');
  (await t.import('tabmenu.js')).openTabMenu([...state.tabs.values()].find(x => x.view?.term), { x: 40, y: 40 });
  const row = t.$$('.context-menu .menu-row').find(r => r.querySelector('.menu-label')?.textContent.trim() === label);
  const checked = row ? row.getAttribute('aria-checked') : null;
  if (row && click) row.click();
  else (await t.import('popups.js')).closeAll();
  return checked;
}, MENU_LABEL, click);

before(async () => {
  repo = await makeRepo();
  app = await startApp({ name: 'allow-everything', folder: repo.folder, agents: { codex: { stdout: '', prompt: { lines: APPROVAL, digitMoves: true } } } });
  await app.waitFor('.xterm');
  await noTour(app);
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { typeAtPrompt } = await t.import('terminals.js');
    typeAtPrompt([...state.tabs.values()].find(x => x.view?.term), 'codex');
  });
  await until(() => app.eval(async t => {
    const { state, runningAgent } = await t.import('store.js');
    return [...state.tabs.values()].some(tab => runningAgent(tab) === 'codex');
  }), 'the shell recognizes Codex');
  await until(async () => (await keyEvents()).some(e => e.event === 'ready'), 'the fake drew its prompt');
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('the menu offers it unticked, and a new terminal starts with it off', async () => {
  assert.equal(await menuItem(), 'false');
  const now = await shown();
  assert.equal(now.on, false);
  assert.equal(now.mark, null, 'no mark in the header');
  assert.equal(now.lock, null, 'no lock on the sidebar row');
});

step('turned on from the menu, the waiting prompt is answered Yes, and the mark and lock show', async () => {
  await asks();
  await menuItem(true);
  await until(async () => (await keyEvents()).some(e => e.event === 'exit' && e.reason === 'pick'), 'the prompt answered');
  const pick = (await keyEvents()).find(e => e.event === 'exit');
  assert.equal(pick.pick, '1', 'Yes, proceed');
  const now = await until(async () => { const s = await shown(); return s.mark && s.lock ? s : null; }, 'the mark and the lock');
  assert.equal(now.on, true);
  assert.equal(now.mark, MARK);
  assert.equal(now.lock, MARK);
  // The lock stands in the activity mark's place at the row's end while the row shows none, after the name otherwise.
  const row = await app.eval(() => {
    const lock = globalThis.document.querySelector('.tab-row .allow-lock');
    const el = lock.closest('.tab-row');
    return { activity: !!el.querySelector('.chips .activity'), inChips: !!lock.closest('.chips'), atEnd: lock.classList.contains('at-end'),
      afterName: lock.previousElementSibling?.classList.contains('name') === true };
  });
  assert.equal(row.inChips, !row.activity);
  assert.equal(row.atEnd, !row.activity);
  assert.equal(row.afterName, row.activity);
  // Pointed at, the stop button takes the spinner's slot: the lock and the row's end stay where they were.
  const hover = await app.eval(() => {
    const el = /** @type {HTMLElement} */ (globalThis.document.querySelector('.tab-row:has(.allow-lock)'));
    const spin = /** @type {HTMLElement | null} */ (el.querySelector('.chips .activity.spin')), stop = /** @type {HTMLElement | null} */ (el.querySelector('.chips .agent-stop'));
    const lock = el.querySelector('.allow-lock'), chips = el.querySelector('.chips');
    if (!spin || !stop || !lock || !chips) return null;
    const at = () => ({ lock: lock.getBoundingClientRect().left, chips: chips.getBoundingClientRect().left, end: chips.getBoundingClientRect().right });
    const before = at();
    // What the row's :hover rules do (css/agents.css), which no real pointer is here to set off.
    spin.style.display = 'none';
    stop.style.display = 'inline-block';
    const after = at();
    spin.style.display = '';
    stop.style.display = '';
    return { before, after };
  });
  if (hover) assert.deepEqual(hover.after, hover.before);
  // In the mark's place, the lock's middle is the mark's (to half a pixel: it sits on whole pixels) and nothing else moves.
  const swap = await app.eval(() => {
    const el = /** @type {HTMLElement} */ (globalThis.document.querySelector('.tab-row:has(.allow-lock)'));
    const mid = (/** @type {Element} */ e) => { const b = e.getBoundingClientRect(); return (b.left + b.right) / 2; };
    const mark = el.querySelector('.chips .activity'), lock = el.querySelector('.allow-lock'), chips = el.querySelector('.chips');
    if (!mark || !lock || !chips) return null;
    const before = { mark: mid(mark), chipsRight: chips.getBoundingClientRect().right };
    mark.remove();
    lock.classList.add('at-end');
    chips.append(lock);
    return { ...before, lock: mid(lock), chipsRightAfter: chips.getBoundingClientRect().right };
  });
  // Only while the row still shows its mark: once it's gone the lock is at the end already (checked above).
  if (swap) {
    assert.ok(Math.abs(swap.lock - swap.mark) <= 0.5, JSON.stringify(swap));
    assert.equal(swap.chipsRightAfter, swap.chipsRight);
  }
  await app.eval(async t => (await t.import('sidebar.js')).render());
  await app.screenshot('allow-everything-on');
});

step('a prompt while it\'s on is answered at once, with no row asking for it', async () => {
  await asks();
  await until(async () => (await shown()).agent !== 'needs-input', 'answered');
});

step('a click on the mark lists what it allowed, and Turn off there turns it off; the next prompt waits, with "Allow all from now on" on its row', async () => {
  await app.eval(t => t.$$('.allow-mark').find(m => !m.hidden).click());
  await until(() => app.eval(t => t.$$('.al-pop .al-list li').length > 0), 'the list has what it allowed');
  await app.screenshot('allow-everything-list');
  await app.click('.al-pop [data-allow-off]');
  await until(async () => { const s = await shown(); return !s.on && !s.mark && !s.lock; }, 'off, the mark and lock gone');
  await asks();
  await new Promise(resolve => setTimeout(resolve, NOT_ANSWERED_MS));
  assert.equal((await shown()).agent, 'needs-input', 'it still asks');
  await app.click('#inbox-button');
  const button = await until(() => app.eval(t => t.$('.inbox-row[data-pane] .allow-all-btn')?.textContent.trim() ?? null), `"${ALLOW_ALL}" on the row`);
  assert.equal(button, ALLOW_ALL);
  await app.screenshot('allow-all-row');
});

step('"Allow all from now on" on the row turns it on again and answers the prompt, with no extra question', async () => {
  await app.click('.inbox-row[data-pane] .allow-all-btn');
  const now = await until(async () => { const s = await shown(); return s.on && s.agent !== 'needs-input' ? s : null; }, 'on and answered');
  assert.equal(now.mark, MARK);
  assert.equal(await app.eval(t => !!t.$('.dialog [data-ok]')), false, 'no dialog asks');
  await app.click('[data-inbox="close"]');
});
