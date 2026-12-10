// Search's "Go to it in the terminal" on an agent's terminal in the Termilly view: what was found is scrolled to and
// marked in the view (the terminal under it is hidden), not in the terminal. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/palette.js js/compact.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

const PROMPT = 'mock up a preview for the appearance settings';
const URL = 'http://example.test/topics/appearance-preview/';
const SAID = `The mockup is ready, with four ideas on one page: ${URL}`;
const PHRASE = 'a quiet window beside the settings';
const FILLER = Array.from({ length: 40 }, (_, i) => `Step ${i + 1} of the work, written out so the feed is long enough to scroll.`);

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

before(async () => {
  app = await startApp({ name: 'search-go-to' });
  await app.waitFor('.pane .xterm');
  // An agent's terminal in the Compact view: a prompt, the reply with the address and the phrase high up, then a long
  // answer below them, in the output and in the view's feed.
  await app.eval(async (t, prompt, said, phrase, filler) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(x => x.view?.term);
    const replies = [said, `A is ${phrase}.`, ...filler];
    tab.compact = { lines: [{ kind: 'prompt', text: prompt }, ...replies.map(text => ({ kind: 'reply', text, final: true })), { kind: 'end', detail: '12s' }], session: null, el: null, frame: 0, frameWin: null, sending: Promise.resolve(), writes: null };
    tab.agent = { source: 'hooks', kind: 'claude', state: 'idle' };
    tab.view.term.write(`\r\n> ${prompt}\r\n${replies.join('\r\n')}\r\n`);
    const { openViewMenu } = await t.import('compact.js');
    // On Native the amounts are greyed: Termilly first, then Compact.
    const pick = async label => {
      openViewMenu(tab, tab.view.header.querySelector('.menu-btn'));
      await t.waitFor('.menu-row');
      [...t.$$('.menu-row')].find(r => r.textContent.trim() === label).click();
    };
    await pick('Termilly');
    await pick('Compact');
    await t.waitFor('.cv-prompt');
  }, PROMPT, SAID, PHRASE, FILLER);
});

after(async () => { await app?.stop({ failed }); });

/**
 * Opens search on a text in one of its views, picks the first result, goes to it, and says what the view marked.
 * @param {string} view @param {string} query
 */
const goTo = (view, query) => app.eval(async (t, view, query) => {
  const feed = t.$('.cv-feed');
  feed.scrollTop = feed.scrollHeight;
  const { openPalette } = await t.import('palette.js');
  openPalette({ filter: view, query });
  await t.waitFor('.res');
  await t.waitFor('.pv-actions [data-act="go"]');
  // A mark left from the step before is not this one's.
  for (const el of t.$$('.cv-found')) el.classList.remove('cv-found');
  t.$('.pv-actions [data-act="go"]').click();
  await new Promise(r => setTimeout(r, 300));
  const box = feed.getBoundingClientRect();
  const found = t.$('.cv-found');
  const at = found?.getBoundingClientRect();
  return { found: found?.textContent.trim() ?? null, inside: !!at && at.top >= box.top && at.bottom <= box.bottom };
}, view, query);

step('a web address found in Files is scrolled to and marked in the view', async () => {
  const shown = await goTo('files', 'appearance-preview');
  assert.ok(shown.found?.includes(URL), `marked: ${shown.found}`);
  assert.equal(shown.inside, true);
  await app.screenshot('files-go-to');
});

step('words found in an open terminal are scrolled to and marked in the view', async () => {
  const shown = await goTo('open', PHRASE);
  assert.ok(shown.found?.includes(PHRASE), `marked: ${shown.found}`);
  assert.equal(shown.inside, true);
  await app.screenshot('open-go-to');
});
