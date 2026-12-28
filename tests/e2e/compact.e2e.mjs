// Covers: js/compact*.js js/termselect.js js/termclipboard.js js/agentline.js js/agentturns.js css/compact*.css src/Termilly.App/Features/Compact*.cs src/Termilly.App/Compact*.cs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until, clickText, skipTour, menu } from './gitsteps.mjs';
import { viewSwitch } from './viewswitch.mjs';

const question = 'Would you like to run the following command?';
const choices = ['› 1. Yes, proceed (y)', "  2. Yes, and don't ask again for commands that start", '     with `git init` (p)', '  3. No, and tell Codex what to do differently (esc)'];
/** Rows Codex's terminal has at least: its approval prompt (below) fits with room to spare. */
const MIN_ROWS = 20;
const approval = ['', '', `  ${question}`, '', '  Environment: local', '', '  Reason: May I allow git init to create the', '  repository metadata in this directory?', ...choices, '  Press enter to confirm or esc to cancel'];

async function events(app) {
  try { return (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

// Each scenario owns a fresh process: no consumed prompt or keyed choice can leak into the next assertion.
/**
 * Codex waits on the question, as its PermissionRequest hook reports it (the fake has no hooks): the view shows the
 * card, not the live terminal it shows for a menu while an agent starts.
 */
async function waitOnQuestion(app) {
  await app.eval(async t => {
    const { state, agentChanged } = await t.import('store.js');
    const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE, HOOK_EVENT } = await t.import('constants.js');
    const tab = [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView);
    tab.agent = { state: AGENT_STATE.needsInput, source: AGENT_SOURCE.hooks, kind: AGENT_KIND.codex, event: HOOK_EVENT.permissionRequest, tool: 'Bash', target: 'git init' };
    agentChanged(tab);
  });
  await until(() => app.eval(t => !t.$('.compact-view').classList.contains('drawer')), 'the card without the drawer');
}

/** Types into the terminal, as keys pressed in its Native view, and waits for its screen to show what. */
async function typeInTerminal(app, keys, shows) {
  await app.eval(async (t, keys) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(tab => tab.view?.term);
    for (const key of keys) tab.view.term.input(key, true); // key by key, as typed
  }, keys);
  await inputLineShows(app, shows);
}

/** Waits for the terminal's cursor row (the agent's input line) to show this. */
async function inputLineShows(app, shows) {
  await until(() => app.eval(async (t, shows) => {
    const { state } = await t.import('store.js');
    const term = [...state.tabs.values()].find(tab => tab.view?.term).view.term;
    const buffer = term.buffer.active;
    return buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) === shows;
  }, shows), `the terminal shows ${shows}`);
}

// typedShows: what the input line shows once typed is in it, if not just that; taken: what of it the box takes.
async function scenario(name, lines, body, { waiting = false, ready = '.cv-choice[data-choice="3"]', prompt = {}, typed = '', typedShows = typed, taken = typed } = {}) {
  const repo = await makeRepo();
  let app, failed = true;
  try {
    app = await startApp({ folder: repo.folder, name, agents: { codex: { stdout: '', prompt: { lines, ...prompt } } } });
    // Launch the bare command so shell integration recognizes the agent.
    await app.waitFor('.xterm');
    // Codex's terminal gets the whole window: half of it is as short as a few rows on a smaller screen (the Mac's), and
    // a menu scrolled out at the top reads as cut off.
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { closeTab } = await t.import('panes.js');
      const [, ...others] = [...state.tabs.values()].filter(tab => tab.view?.term);
      for (const tab of others) closeTab(tab);
    });
    await until(() => app.eval(async (t, least) => {
      const { state } = await t.import('store.js');
      const terminals = [...state.tabs.values()].filter(tab => tab.view?.term);
      return terminals.length === 1 && terminals[0].view.term.rows >= least;
    }, MIN_ROWS), `one terminal of ${MIN_ROWS} rows or more`);
    // No welcome tour: offered a few seconds after a first start, its card would close a menu a scenario opens.
    await app.eval(async t => {
      const { GROUPS } = await t.import('store.js');
      (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
      const tour = await t.import('tour.js');
      if (tour.tourActive()) tour.stopTour();
    });
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { typeAtPrompt } = await t.import('terminals.js');
      const tab = [...state.tabs.values()].find(tab => tab.view?.term);
      typeAtPrompt(tab, 'codex');
    });

    await until(() => app.eval(async t => {
      const { state, runningAgent } = await t.import('store.js');
      return [...state.tabs.values()].some(tab => runningAgent(tab) === 'codex');
    }), 'shell recognizes Codex');
    await app.waitFor('[data-pin="view"]');
    if (typed) {
      await skipTour(app); // it would hold the keyboard the prompt box should get
      await until(async () => (await events(app)).some(e => e.event === 'ready'), 'the fake drew its screen');
      await typeInTerminal(app, typed, `${prompt.input}${typedShows}`);
      // Counts each time the drawer opens (the terminal's rows showing under the view), from the view's first frame.
      await app.eval(t => {
        globalThis.drawerOpened = 0;
        new globalThis.MutationObserver(() => {
          if (t.$('.compact-view')?.classList.contains('drawer')) globalThis.drawerOpened++;
        }).observe(globalThis.document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
      });
    }
    await pickView(app, 'Custom');
    if (waiting) await waitOnQuestion(app);
    await app.waitFor(ready);
    await until(async () => await app.eval(t => t.$('.cv-input').value) === taken, `the prompt box holds "${taken}"`);
    await body(app);
    failed = false;
  } finally { await app?.stop({ failed }); await repo.dispose(); }
}

async function received(app, digit) {
  await until(async () => (await events(app)).some(e => e.event === 'exit' && e.reason === 'pick'), 'fake received pick');
  const log = await events(app);
  assert.deepEqual(log.filter(e => e.event === 'key').map(e => e.sequence), [digit]);
  assert.equal(log.find(e => e.event === 'exit').pick, digit);
  assert.equal(log.find(e => e.event === 'ready').raw, true);
}

test('Codex question, context, choices, shim arguments and arrow/Enter stdin', () => scenario('compact-arrows', approval, async app => {
  assert.equal(await app.text('.cv-question'), question);
  assert.deepEqual(await app.eval(t => t.$$('.cv-context > div').map(e => e.textContent)), ['Environment: local', 'Reason: May I allow git init to create the', 'repository metadata in this directory?']);
  assert.deepEqual(await app.eval(t => t.$$('.cv-choice').map(e => e.dataset.choice)), ['1', '2', '3']);
  assert.match(await app.text('.cv-choice[data-choice="2"]'), /with `git init` \(p\)/);
  // The one typed in the terminal: Termilly also starts `codex app-server` on its own (for the account's limits).
  const call = (await app.agentCalls()).find(c => c.agent === 'codex' && c.args[0] !== 'app-server');
  assert.ok(call, 'fake Codex was invoked');
  const config = call.args.find(arg => arg.startsWith('mcp_servers.termilly={'));
  assert.ok(config, 'shim supplies the Termilly MCP server');
  assert.match(config, /default_tools_approval_mode='approve'/);
  for (const [key, choice] of [['ArrowUp', '3'], ['ArrowDown', '1'], ['ArrowDown', '2'], ['ArrowUp', '1'], ['ArrowDown', '2']]) {
    await app.key('.cv-input', key);
    await app.waitFor(`.cv-choice.keyed[data-choice="${choice}"]`);
  }
  assert.deepEqual((await events(app)).filter(e => e.event === 'key'), [], 'arrows stay in the card');
  await app.key('.cv-input', 'Enter');
  await received(app, '2');
}));

test('a digit immediately reaches Codex stdin', () => scenario('compact-digit', approval, async app => {
  await app.key('.cv-input', '3');
  await received(app, '3');
}));

test('a Codex question above two blank lines is retained', () => scenario('compact-gap', ['', '', '  Allow the termilly MCP server to run tool "list_tasks"?', '', '', ...choices], async app => {
  assert.equal(await app.text('.cv-question'), 'Allow the termilly MCP server to run tool "list_tasks"?');
  assert.equal(await app.eval(t => t.$$('.cv-choice').length), 3);
}));

test('a prompt with no question falls back to Codex asks', () => scenario('compact-fallback', ['', '', ...choices], async app => {
  assert.equal(await app.text('.cv-question'), 'Codex asks');
}));


// Codex's update offer as it starts (what a resume shows first), as Codex 0.170 draws it: its screen cleared, one blank row
// above it, its cursor parked under it.
const update = ['', '  Update available · 0.167.2 → 0.170.0', '  Release notes: https://github.com/openai/codex/releases/latest', '',
  '› 1. Update now (runs `npm install -g @openai/codex`)', '  2. Skip', '  3. Skip until next version', '', '  enter continue · esc skip'];

/** A resumed session: the feed has its lines before Codex shows its prompt. */
const resumed = app => app.eval(async t => {
  const { state, agentChanged } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView);
  tab.compact.lines = [{ key: 'p1', kind: 'prompt', text: 'an earlier prompt' }];
  agentChanged(tab);
});

test("Codex's update offer is a card, also under a session the view already shows, never the live terminal", () => scenario('compact-update', update, async app => {
  const drawer = () => app.eval(t => t.$('.compact-view').classList.contains('drawer'));
  assert.equal(await drawer(), false, 'with the feed empty');
  await resumed(app);
  await app.waitFor('.cv-prompt');
  await app.waitFor('.cv-choice[data-choice="2"]');
  assert.equal(await drawer(), false, 'under the session');
  await app.click('.cv-choice[data-choice="2"]');
  await received(app, '2');
}));

// Codex 0.175's hooks review: its input line shows first, and the review takes its place about a second later.
const hooksReview = ['', '  Hooks need review', '  9 hooks are new or changed.', '  Hooks can run outside the sandbox after you trust them.', '', '',
  '› 1. Review hooks', '  2. Trust all and continue', "  3. Continue without trusting (hooks won't run)", '', '  enter confirm · esc skip'];
const inputFirst = { firstLines: ['', '  >_ OpenAI Codex', '', '› Ask Codex to do anything'], drawAfterMs: 2500 };

test("Codex's hooks review, shown after its input line, is a card, never the live terminal", () => scenario('compact-hooks-review', hooksReview, async app => {
  assert.match(await app.text('.cv-question'), /^Hooks need review/);
  assert.equal(await app.eval(t => t.$('.compact-view').classList.contains('drawer')), false);
  await app.click('.cv-choice[data-choice="3"]');
  await received(app, '3');
}, { prompt: inputFirst }));

test("a start menu whose number only moves the pointer (Codex's hooks review) gets Enter after it, from its card", () => scenario('compact-hooks-enter', hooksReview, async app => {
  await app.click('.cv-choice[data-choice="2"]');
  await until(async () => (await events(app)).some(e => e.event === 'exit' && e.reason === 'pick'), 'fake received pick');
  const log = await events(app);
  assert.deepEqual(log.filter(e => e.event === 'key').map(e => e.sequence), ['2', '\r']);
  assert.equal(log.find(e => e.event === 'exit').pick, '2');
}, { prompt: { ...inputFirst, digitMoves: true } }));

// What "Review hooks" leads to in Codex 0.175: a table with its pointer on a row, no numbered choices, the cursor under it.
const hooksTable = ['', '  Hooks', '  Lifecycle hooks from config and enabled plugins.', '', '  Event                 Installed   Active      Review',
  '', '› PreToolUse            1           0           1', '  PermissionRequest     1           0           1', '', '  t trust all · enter review · esc close', ''];

test("a screen of Codex's own that no card can show, after its input line showed, is the live terminal", () => scenario('compact-own-screen', hooksTable, async app => {
  assert.equal(await app.eval(t => t.$$('.cv-choice').length), 0, 'no card');
  assert.equal(await app.eval(t => t.$('.cv-open-terminal')), null, 'nor the note of an agent starting');
}, { ready: '.compact-view.drawer', prompt: inputFirst }));

test('Codex starting with no menu (an update it runs) says so under a resumed session, with the terminal a click away', () => scenario('compact-updating', ['', 'Updating Codex via `npm install -g @openai/codex`...'], async app => {
  await resumed(app);
  await app.waitFor('.cv-prompt');
  await app.waitFor('.cv-lines:has(.cv-prompt) ~ .cv-empty .cv-open-terminal');
  await app.click('.cv-empty .cv-open-terminal');
  await app.waitFor('.compact-view', { gone: true });
}, { ready: '.cv-empty .cv-open-terminal' }));

test('Up and Down in the prompt box bring back the earlier prompts, as the agent\'s own input line does', () => scenario('compact-history', ['', '  >_ OpenAI Codex', ''], async app => {
  await app.eval(async t => {
    const { state, agentChanged } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView);
    tab.compact.lines = [{ key: 'p1', kind: 'prompt', text: 'the first prompt' }, { key: 'r1', kind: 'reply', text: 'done' },
      { key: 'p2', kind: 'prompt', text: 'the second prompt' }];
    agentChanged(tab);
  });
  await app.waitFor('.cv-prompt');
  const box = () => app.eval(t => t.$('.cv-input').value);
  await app.key('.cv-input', 'ArrowUp');
  assert.equal(await box(), 'the second prompt');
  await app.key('.cv-input', 'ArrowUp');
  assert.equal(await box(), 'the first prompt');
  await app.key('.cv-input', 'ArrowDown');
  assert.equal(await box(), 'the second prompt');
  await app.key('.cv-input', 'ArrowDown');
  assert.equal(await box(), '');
  assert.deepEqual((await events(app)).filter(e => e.event === 'key'), [], 'no arrow reached Codex');
}, { ready: '.cv-input:not([readonly])', prompt: { input: '› ', picks: [] } }));

test('Send from the prompt box never shows the terminal under it while Codex takes the prompt', () => scenario('compact-send', ['', '  >_ OpenAI Codex', ''], async app => {
  // Counts each time the drawer opens (the terminal's rows showing under the view).
  await app.eval(t => {
    const view = t.$('.compact-view');
    globalThis.drawerOpened = 0;
    new globalThis.MutationObserver(() => { if (view.classList.contains('drawer')) globalThis.drawerOpened++; }).observe(view, { attributes: true, attributeFilter: ['class'] });
    const input = t.$('.cv-input');
    input.value = 'say hello';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  await app.click('.cv-send');
  await until(async () => (await events(app)).some(e => e.event === 'prompt' && e.text === 'say hello'), 'Codex took the prompt');
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(await app.eval(() => globalThis.drawerOpened), 0);
}, { ready: '.cv-input:not([readonly])', prompt: { input: '› ', picks: [], echoMs: 30, takeMs: 300 } }));

/** A Codex input line with a footer under it, and a prompt typed in it in the Native view before the view switches. */
const typedOptions = { ready: '.cv-input:not([readonly])', typed: 'fix the tests', prompt: { input: '› ', picks: [], footer: ['', '  100% context left'] } };

test('a prompt typed in the terminal and not sent moves into the prompt box as the Compact view comes on', () => scenario('compact-typed', ['', '  >_ OpenAI Codex', ''], async app => {
  await inputLineShows(app, '› ');
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(await app.eval(() => globalThis.drawerOpened), 0, 'the prompt box shows, never the terminal');
  assert.equal(await app.eval(t => t.$('.cv-input').offsetParent !== null), true);
  assert.equal(await app.eval(() => globalThis.document.activeElement?.className), 'cv-input', 'the prompt box has the keyboard');
  assert.equal((await events(app)).some(e => e.event === 'prompt'), false, 'nothing was sent');
}, typedOptions));

test("the prompt box's text goes back into the terminal as the Native view comes on, and into the box again after", () => scenario('compact-typed-back', ['', '  >_ OpenAI Codex', ''], async app => {
  await inputLineShows(app, '› ');
  await app.eval(t => {
    const input = t.$('.cv-input');
    input.value = 'fix the tests now';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  await pickView(app, 'Native');
  await inputLineShows(app, '› fix the tests now');
  assert.equal(await app.eval(t => t.$('.cv-input').value), '', 'the box gave it away');
  await pickView(app, 'Custom');
  await until(async () => await app.eval(t => t.$('.cv-input').value) === 'fix the tests now', 'the box has it again');
  await inputLineShows(app, '› ');
  assert.equal((await events(app)).some(e => e.event === 'prompt'), false, 'nothing was sent');
}, typedOptions));

test('the next prompt typed right after an Enter still moves into the box when the Compact view comes on at once', () => scenario('compact-typed-after-enter', ['', '  >_ OpenAI Codex', ''], async app => {
  await pickView(app, 'Native');
  await inputLineShows(app, '› ');
  await typeInTerminal(app, 'first', '› first');
  await typeInTerminal(app, '\r', '› ');
  await typeInTerminal(app, 'second draft', '› second draft');
  await pickView(app, 'Custom'); // within the moment after Enter, while the screen may still show the sent prompt
  await until(async () => await app.eval(t => t.$('.cv-input').value) === 'second draft', 'the box holds the second draft');
  await inputLineShows(app, '› ');
  assert.deepEqual((await events(app)).filter(e => e.event === 'prompt').map(e => e.text), ['first'], 'only the first was sent');
}, { ...typedOptions, typed: '' }));

const tall =['', '', `  ${question}`, '', ...Array.from({ length: 70 }, (_, i) => `  $ step ${i}`), ...choices, '  Press enter to confirm or esc to cancel'];

/** Whether choice 3's button shows inside the feed. */
const choiceInSight = app => app.eval(t => {
  const feed = t.$('.cv-feed').getBoundingClientRect(), button = t.$('.cv-choice[data-choice="3"]').getBoundingClientRect();
  return button.top >= feed.top - 1 && button.bottom <= feed.bottom + 1;
});

test('a prompt taller than the screen keeps its choices, and Preview shows all of it and picks', () => scenario('compact-tall', tall, async app => {
  const rows = await app.eval(async t => {
    const { state } = await t.import('store.js');
    return [...state.tabs.values()].find(tab => tab.view?.term).view.term.rows;
  });
  assert.ok(rows < tall.length, 'the prompt is taller than the terminal');
  await app.click('.cv-preview-btn');
  await app.waitFor('.cv-preview .cv-preview-text');
  const text = await app.text('.cv-preview-text');
  assert.ok(text.startsWith(question), text.slice(0, 80));
  assert.ok(text.includes('$ step 0') && text.trimEnd().endsWith('$ step 69'));
  await app.click('.cv-preview .cv-choice[data-choice="3"]');
  await app.waitFor('.cv-preview', { gone: true });
  await received(app, '3');
}, { waiting: true }));

test('a menu cut off at the top while Codex starts offers the terminal, with no choices or preview', () => scenario('compact-tall-start', tall, async app => {
  assert.equal(await app.eval(t => t.$$('.cv-choice, .cv-preview-btn').length), 0);
}, { waiting: false, ready: '.cv-empty .cv-open-terminal' }));

test('the card stays in sight while the prompt box grows and the feed scrolls', () => scenario('compact-grow', tall, async app => {
  assert.ok(await choiceInSight(app), 'at first');
  await app.eval(t => {
    const input = t.$('.cv-input');
    input.value = 'one\ntwo\nthree\nfour\nfive\nsix';
    input.dispatchEvent(new Event('input'));
  });
  assert.ok(await app.eval(t => t.$('.cv-input').offsetHeight) > 60, 'the prompt box grew');
  assert.ok(await choiceInSight(app), 'with the prompt box grown');
  await app.eval(t => { t.$('.cv-feed').scrollTop = 0; });
  assert.ok(await choiceInSight(app), 'with the feed scrolled up');
}, { waiting: true }));

/** The prompt box's height now. */
const boxHeight = app => app.eval(t => t.$('.cv-input').offsetHeight);

/** Puts a line in the prompt box long enough to wrap in a narrow pane, as typing it would; its height then. */
async function fillBox(app) {
  await app.eval(t => {
    const input = t.$('.cv-input');
    input.value = 'word '.repeat(30).trim();
    input.dispatchEvent(new Event('input'));
  });
  return boxHeight(app);
}

/** Narrows the terminals' area (or gives it back with ''), refitting them as a panel opening beside them does. */
const narrowTerminals = (app, right) => app.eval(async (t, r) => {
  t.$('.ws-layer.active').style.right = r;
  (await t.import('terminals.js')).scheduleFit();
}, right);

/** Picks a view from the terminal's view picker, as the user does. */
async function pickView(app, label) {
  await app.click(viewSwitch());
  await clickText(app, '.menu-row', label);
}

test('the title bar button names the view and picks views and styles, in Chat and in Native', () => scenario('compact-view-chip', approval, async app => {
  const viewTitle = () => app.eval(t => t.$('[data-pin="view"]').title);
  assert.equal(await app.eval(t => t.$$('.cv-view').length), 0, 'no picker under the message box');
  assert.equal(await app.eval(t => !!t.$('[data-pin="view"]')), true, 'the title bar button shows in the Chat view');
  assert.equal(await viewTitle(), 'View: Custom');
  await app.screenshot('view-button');
  await app.click(viewSwitch());
  await clickText(app, '.menu-row', 'Style');
  await clickText(app, '.menu-row', 'Thread');
  await until(() => app.eval(async t => (await t.import('store.js')).state.settings.agents.viewStyle === 'thread'), 'the style picked from the button');
  await pickView(app, 'Minimal');
  await until(async () => await viewTitle() === 'View: Minimal', 'the button says Minimal');
  await pickView(app, 'Native');
  await until(async () => await viewTitle() === 'View: Native', 'the button says Native');
  assert.equal(await app.eval(t => !!t.$('[data-pin="view"]')), true, 'the same button stays with the agent\'s own screen');
  // On Native the amounts are greyed and Style is gone; Termilly comes back in the amount it had.
  await app.click(viewSwitch());
  assert.equal(await app.eval(t => [...t.$$('.context-menu .menu-row')].some(r => r.textContent.includes('Style'))), false, 'Style is offered on Native');
  assert.equal(await app.eval(t => [...t.$$('.context-menu .menu-row')].find(r => r.textContent.includes('Full')).disabled), true, 'Full can be picked on Native');
  await clickText(app, '.context-menu .menu-row', 'Chat');
  await until(async () => await viewTitle() === 'View: Minimal', 'Termilly came back in Minimal');
  await pickView(app, 'Full');
  await until(async () => await viewTitle() === 'View: Full', 'the button says Full');
}));

test('Full shows what a command printed and an edit changed in an open group, in each style, and a click folds it', () => scenario('compact-detailed', approval, async app => {
  await pickView(app, 'Full');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { HOST } = await t.import('protocol.js');
    const tab = [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView);
    const step = (key, verb, text, detail, step, failed = false) => ({ key, kind: 'tool', verb, text, detail, step, failed, done: true });
    t.fromHost(HOST.compactLines, { id: tab.id, session: tab.compact.session, reset: true, lines: [
      { key: 'p', kind: 'prompt', text: 'Fix the link', done: true }, { key: 'w', kind: 'reply', text: 'Looking', done: true },
      step('1', 'Run', 'make', 'exit 1', { output: 'a\nb\nc\nd\ne\nf', took: '2.4s' }, true), step('2', 'Edit', 'a.ts', '+1 -1', { diff: '@@ -1 +1 @@\n-x\n+y' })] });
  });
  for (const style of ['margin', 'thread', 'chapters', 'terminals']) {
    await app.eval(async (t, viewStyle) => (await t.import('preferences.js')).updateSettings('agents', { viewStyle }), style);
    await app.waitFor(`.compact-view[data-style="${style}"] .cv-reply`);
    // The steps are in a group, folded till it's clicked; the chapters are open.
    await app.eval(t => t.$('.cv-group-row[aria-expanded="false"]')?.click());
    await app.waitFor(`.compact-view[data-style="${style}"] .cv-diff .add`);
    assert.equal(await app.eval(t => t.$('.cv-out').textContent), 'c\nd\ne\nf');
    await app.screenshot(`detailed-${style}`);
  }
  await app.click('.cv-more');
  await until(async () => (await app.eval(t => t.$('.cv-out').textContent)).startsWith('a\nb'), 'the whole output');
  await app.click('.cv-act-row[data-toggle="step:1"] .cv-detail');
  await app.waitFor('.cv-out', { gone: true });
}, { waiting: true }));

test('a Chat in a workspace out of sight is drawn once that shows, at its newest line', () => scenario('compact-hidden-workspace', approval, async app => {
  const first = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { createWorkspace, START_WITH } = await t.import('workspaces.js');
    const was = state.activeId;
    createWorkspace({ name: 'other', startWith: START_WITH.empty });
    const { HOST } = await t.import('protocol.js');
    const tab = [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView);
    const lines = Array.from({ length: 300 }, (_, i) => ({ key: `r${i}`, kind: 'reply', text: `Line ${i}`, done: true }));
    t.fromHost(HOST.compactLines, { id: tab.id, session: tab.compact.session, reset: true, lines });
    return was;
  });
  await new Promise(done => setTimeout(done, 500)); // many frames: it would have been drawn by now
  assert.equal(await app.eval(t => t.$$('.cv-reply').length), 0, 'not drawn out of sight');
  await app.eval(async (t, id) => (await t.import('panes.js')).switchWorkspace(id), first);
  await until(() => app.eval(t => t.$$('.cv-reply').length === 300), 'every line once it shows');
  await until(() => app.eval(t => {
    const feed = t.$('.cv-feed');
    return feed.scrollHeight - feed.scrollTop - feed.clientHeight <= 2;
  }), 'at its newest line');
}, { waiting: true }));

test('the prompt box takes its height again when its pane gets narrower or wider, without a key', () => scenario('compact-box-resize', approval, async app => {
  const wide = await fillBox(app);
  await narrowTerminals(app, '60%');
  await until(async () => (await boxHeight(app)) > wide, 'taller once narrower');
  await narrowTerminals(app, '');
  await until(async () => (await boxHeight(app)) === wide, 'back to its height once wider');
}, { waiting: true }));

test('a prompt box hidden while its pane got narrower fits its text when its view shows again', () => scenario('compact-box-hidden', approval, async app => {
  const wide = await fillBox(app);
  await pickView(app, 'Native');
  await app.waitFor('.compact-view', { gone: true });
  await narrowTerminals(app, '60%');
  // Back in the minimal view (the compact one's twin): the box there is the same one.
  await pickView(app, 'Minimal');
  await app.waitFor('.cv-input');
  await until(async () => (await boxHeight(app)) > wide, 'taller once shown in the narrower pane');
}, { waiting: true }));

/**
 * Right-clicks an element and returns the menu that opens, as each row's text and whether it can be picked, then closes
 * it. Read at once: a menu opened by a made-up right-click over the terminal doesn't stay open for a later look.
 */
const rightClickMenu = (app, selector, { select = false } = {}) => app.eval(async (t, s, select) => {
  // Selected in the same go when asked: the view drawn again between two calls would lose the selection.
  if (select) t.$(s).ownerDocument.getSelection().selectAllChildren(t.$(s));
  t.contextmenu(s);
  const rows = t.$$('.menu-row').map(row => ({ text: row.textContent.trim(), enabled: !row.disabled }));
  (await t.import('popups.js')).closeAll();
  return rows;
}, selector, select);

/** Selects a view element's text as a drag would; returns what got selected. */
const selectAllOf = (app, selector) => app.eval((t, s) => {
  const el = t.$(s);
  el.ownerDocument.getSelection().selectAllChildren(el);
  return el.ownerDocument.getSelection().toString();
}, selector);

/** Selects text in the terminal itself (xterm's own selection); returns what got selected. */
const selectInTerminal = (app, text) => app.eval(async (t, wanted) => {
  const { state } = await t.import('store.js');
  const term = [...state.tabs.values()].find(tab => tab.view?.term).view.term;
  const buffer = term.buffer.active;
  for (let y = 0; y < buffer.length; y++) {
    const x = buffer.getLine(y)?.translateToString(true).indexOf(wanted) ?? -1;
    if (x >= 0) { term.select(x, y, wanted.length); break; }
  }
  return term.getSelection();
}, text);

test('a right-click on selected text in the Compact and Minimal views shows the terminal\'s full menu for it', () => scenario('compact-menu', approval, async app => {
  assert.equal(await selectAllOf(app, '.cv-question'), question);
  const compact = await rightClickMenu(app, '.cv-question', { select: true });
  assert.ok(compact.find(row => row.text.startsWith('Copy'))?.enabled, 'Copy can be picked');
  assert.ok(compact.some(row => row.text === 'Ask an agent about this'), 'the selection\'s entries are there');

  await pickView(app, 'Minimal');
  await app.waitFor('.cv-question');
  assert.equal(await selectAllOf(app, '.cv-question'), question);
  assert.deepEqual(await rightClickMenu(app, '.cv-question', { select: true }), compact);

  // The terminal's own menu for the same selected text is the same menu.
  await pickView(app, 'Native');
  await app.waitFor('.compact-view', { gone: true });
  assert.equal(await selectInTerminal(app, question), question);
  assert.deepEqual(await rightClickMenu(app, '.ws-layer.active .pane .xterm'), compact);
}, { waiting: true }));

/** Words for a card's text: each "x1 aaaaaaaa" is 11 characters, so a box 12 characters wide shows one per row. */
const rowsOf = prefix => `${prefix}1 aaaaaaaa ${prefix}2 bbbbbbbb ${prefix}3 cccccccc ${prefix}4 dddddddd`;
/** A question and one long context line, each wrapping to four rows in the card. */
const wrapping = ['', '', `  ${rowsOf('q')}?`, '', `  ${rowsOf('c')}`, '', ...choices, '  Press enter to confirm or esc to cancel'];
/** The height of a row in the card's scroll boxes, set on them (the context has its own font and line height). */
const ROW_PX = 20;

test("the card's menu Select all, then Copy, copies the whole question and context, the rows scrolled away too", () => scenario('compact-select-all', wrapping, async app => {
  assert.equal(await app.text('.cv-question'), `${rowsOf('q')}?`);
  assert.deepEqual(await app.eval(t => t.$$('.cv-context > div').map(e => e.textContent)), [rowsOf('c')]);
  await app.eval((t, rowPx) => {
    const doc = globalThis.document;
    // The question and context scroll boxes show two rows of four, scrolled down by one: a 16px monospace font with
    // rows of rowPx set on both boxes, 12 characters wide, with no scroll bar to take width.
    const style = doc.createElement('style');
    style.textContent = `.cv-card > .cv-question, .cv-card > .cv-context { font: 16px/${rowPx}px monospace !important;
        width: 12ch !important; max-height: ${2 * rowPx}px !important; flex: none !important; padding: 0 !important;
        white-space: pre-wrap !important; scrollbar-width: none; }
      .cv-card > .cv-question::-webkit-scrollbar, .cv-card > .cv-context::-webkit-scrollbar { display: none; }`;
    doc.head.append(style);
    for (const box of t.$$('.cv-card > .cv-question, .cv-card > .cv-context')) box.scrollTop = rowPx;
    // What Copy writes to the clipboard.
    globalThis.e2eCopied = null;
    const record = text => { globalThis.e2eCopied = text; return Promise.resolve(); };
    Object.defineProperty(globalThis.navigator.clipboard, 'writeText', { configurable: true, value: record });
  }, ROW_PX);
  assert.deepEqual(await app.eval(t => t.$$('.cv-card > .cv-question, .cv-card > .cv-context').map(box => box.scrollTop)), [ROW_PX, ROW_PX]);
  await menu(app, '.cv-card', 'Select all');
  await menu(app, '.cv-card', 'Copy');
  const copied = await until(() => app.eval(() => globalThis.e2eCopied), 'Copy wrote the clipboard');
  const words = copied.split(/\s+/).filter(Boolean);
  const whole = `${rowsOf('q')}? ${rowsOf('c')}`.split(' ');
  assert.deepEqual(words.slice(0, whole.length), whole, copied);
}, { waiting: true }));

/** Codex's input line holding pictures (the fake's prompt.pictures): a space after each, numbered again after a removal. */
const pictureOptions = { ready: '.cv-input:not([readonly])', prompt: { input: '› ', picks: [], echoMs: 30, pictures: { space: true, renumber: true } } };
/** Alt+V in the prompt box: the clipboard's picture goes to the agent (Ctrl+V to Codex on Linux, where these run). */
const pastePicture = app => app.eval(t => t.$('.cv-input').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'v', code: 'KeyV', altKey: true, bubbles: true, cancelable: true })));
const glyphs = app => app.eval(t => t.$$('.cv-pic').map(g => g.dataset.n).join(','));

test('pictures pasted from the prompt box show over its text, never as the terminal, and go with its words', () => scenario('compact-pictures', ['', '  >_ OpenAI Codex', ''], async app => {
  await app.eval(t => {
    const view = t.$('.compact-view');
    globalThis.drawerOpened = 0;
    new globalThis.MutationObserver(() => { if (view.classList.contains('drawer')) globalThis.drawerOpened++; }).observe(view, { attributes: true, attributeFilter: ['class'] });
  });
  await pastePicture(app);
  await inputLineShows(app, '› [Image #1] ');
  await until(async () => await glyphs(app) === '1', 'a glyph for the picture');
  await pastePicture(app);
  await until(async () => await glyphs(app) === '1,2', 'a glyph for each picture');
  await app.screenshot('pictures');
  // The first removed: Codex numbers the other one again, and the box's mark for it follows.
  await app.eval(t => {
    const input = t.$('.cv-input');
    input.value = 'what is [Image #2]';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  await app.click('.cv-pic[data-n="1"] .cv-pic-x');
  await until(async () => await glyphs(app) === '1', 'one glyph left');
  await inputLineShows(app, '› [Image #1] ');
  assert.equal(await app.eval(t => t.$('.cv-input').value), 'what is [Image #1]');
  await app.click('.cv-send');
  await until(async () => (await events(app)).some(e => e.event === 'prompt'), 'Codex took the prompt');
  assert.deepEqual((await events(app)).filter(e => e.event === 'prompt').map(e => e.text), ['what is [Image #1] ']);
  assert.equal(await app.eval(() => globalThis.drawerOpened), 0, 'the terminal never showed under the view');
}, pictureOptions));

test('todo: filters by any confirmed tag, clears filters and inserts the selected task', () => scenario('compact-mentions', ['', '  >_ OpenAI Codex', ''], async app => {
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    state.workspaces[0].tasks = ['Bug', 'Docs', 'UI'].map((tag, i) => ({ id: 'task' + i, text: 'Fix ' + tag, tags: [tag] }));
    const input = t.$('.cv-input');
    input.focus();
    input.value = 'Implement todo:';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  const count = () => app.eval(t => t.$$('[data-mention]').length);
  await app.key('.cv-input', 'Tab');
  assert.equal(await app.eval(t => globalThis.document.activeElement === t.$('.mp-search')), true);
  assert.equal(await app.eval(t => t.$('.cv-input').value), 'Implement todo:');
  await app.click('.mp-filter');
  await app.click('.mp-tags button:first-child');
  await app.click('.mp-tags button:last-child');
  assert.equal(await count(), 3);
  await app.click('.mp-ok');
  assert.equal(await count(), 2);
  await app.click('.mp-filter');
  await app.click('.mp-tags button:first-child');
  await app.click('.mp-actions button:not(.mp-ok)');
  assert.equal(await count(), 2);
  await app.click('.mp-clear');
  assert.equal(await count(), 3);
  await app.click('.mp-search');
  await app.eval(t => {
    const search = t.$('.mp-head input');
    search.value = 'docs';
    search.dispatchEvent(new globalThis.Event('input'));
  });
  assert.equal(await count(), 1);
  await app.key('.mp-head input', 'Tab', { shift: true });
  assert.equal(await app.eval(t => t.$('.cv-input').value), 'Implement todo:');
  await app.key('.mp-head input', 'Enter');
  assert.equal(await app.eval(t => t.$('.cv-input').value), 'Implement To do task task1 ');
  await app.eval(t => {
    const input = t.$('.cv-input');
    input.value = 'Explain todo:xyz';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  assert.equal(await count(), 0);
  await app.key('.cv-input', 'Enter');
  assert.equal(await app.eval(t => t.$('.cv-input').value), '');
  await until(async () => (await events(app)).some(e => e.event === 'prompt'), 'Enter sends an unmatched mention');
  assert.equal((await events(app)).find(e => e.event === 'prompt').text, 'Explain todo:xyz');
}, { ready: '.cv-input:not([readonly])', prompt: { input: '› ', picks: [] } }));

test('the box has four evenly spaced buttons: / and @ type themselves, a copy of its text, and the saved prompts in a menu that fits the window', () => scenario('compact-tools', ['', '  >_ OpenAI Codex', ''], async app => {
  const gaps = await app.eval(t => {
    const boxes = Array.from(t.$$('.cv-tools .cv-tool-btn:not([hidden])')).map(b => b.getBoundingClientRect());
    return { icons: Array.from(t.$$('.cv-tools .cv-tool-btn:not([hidden])')).map(b => !!b.querySelector('svg')), gaps: boxes.slice(1).map((b, i) => Math.round(b.left - boxes[i].right)), sizes: boxes.map(b => Math.round(b.width)) };
  });
  assert.deepEqual(gaps, { icons: [true, true, true, true], gaps: [2, 2, 2], sizes: [24, 24, 24, 24] });
  // / lists the agent's commands, as if typed.
  await app.click('[data-cv-tool="command"]');
  assert.equal(await app.eval(t => t.$('.cv-input').value), '/');
  await until(() => app.eval(t => !!t.$('.cv-picks:not([hidden]) .cv-pick')), 'the commands list');
  assert.equal(await app.eval(t => globalThis.document.activeElement === t.$('.cv-input')), true, 'the box keeps the keyboard');
  // With text in the box / has no use. Where the agent's files aren't on this computer, @ goes in at the caret, after
  // a space, for the box's own list (here the system's file dialog would open instead, which no test can answer).
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    for (const tab of state.tabs.values()) tab.remoteCwd = '/srv/app';
    const input = t.$('.cv-input');
    input.value = 'look at';
    input.setSelectionRange(7, 7);
    input.dispatchEvent(new globalThis.Event('input'));
  });
  assert.equal(await app.eval(t => globalThis.getComputedStyle(t.$('[data-cv-tool="command"]')).pointerEvents), 'none');
  await app.click('[data-cv-tool="file"]');
  assert.equal(await app.eval(t => t.$('.cv-input').value), 'look at @');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    for (const tab of state.tabs.values()) tab.remoteCwd = null;
    const input = t.$('.cv-input');
    input.value = '';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  const before = await app.eval(t => globalThis.getComputedStyle(t.$('[data-cv-tool="copy"]')).pointerEvents);
  assert.equal(before, 'none', 'nothing to copy from an empty box');
  await app.eval(t => {
    globalThis.copiedText = [];
    Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async text => { globalThis.copiedText.push(text); } } });
    const input = t.$('.cv-input');
    input.value = 'copy me\nwhole';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  await app.click('[data-cv-tool="copy"]');
  const said = await until(() => app.eval(t => t.$('.toasts .toast')?.textContent), 'the note');
  assert.equal(said.trim(), 'Copied');
  assert.deepEqual(await app.eval(() => globalThis.copiedText), ['copy me\nwhole']);
  assert.equal(await app.eval(t => t.$('.cv-input').value), 'copy me\nwhole', 'the text stays in the box');
  await app.click('[data-cv-tool="prompts"]');
  await app.waitFor('.context-menu .menu-row');
  const rows = await app.eval(t => Array.from(t.$$('.context-menu .menu-row .menu-label')).map(r => r.textContent.trim()));
  assert.deepEqual(rows, ['No saved prompts', 'Manage snippets']);
  const place = await app.eval(t => ({ menu: t.$('.context-menu .menu-row').getBoundingClientRect().bottom, button: t.$('[data-cv-tool="prompts"]').getBoundingClientRect().top }));
  assert.ok(place.menu <= place.button, 'the menu opens over the button');
  await app.screenshot('compact-tools');
  // Many prompts with long names: the menu stays in the window, over the button, and scrolls.
  await app.eval(async t => {
    (await t.import('popups.js')).closePopover(t.$('.context-menu'));
    const { state } = await t.import('store.js');
    state.settings.commands.snippets = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `Prompt ${i} ${'with a very long name '.repeat(6)}`, command: `Do thing ${i} ${'and explain it at length '.repeat(8)}`, kind: 'prompt' }));
  });
  await until(() => app.eval(t => !t.$('.context-menu')), 'the first menu closed');
  await app.click('[data-cv-tool="prompts"]');
  await app.waitFor('.context-menu .menu-row');
  const fit = await app.eval(t => {
    const menu = t.$('.context-menu');
    const m = menu.getBoundingClientRect();
    const b = t.$('[data-cv-tool="prompts"]').getBoundingClientRect();
    return { rows: t.$$('.context-menu .menu-row').length, top: m.top >= 0, left: m.left >= 0, right: m.right <= globalThis.innerWidth, over: m.bottom <= b.top, narrow: m.width <= 420, scrolls: menu.scrollHeight > menu.clientHeight };
  });
  assert.deepEqual(fit, { rows: 41, top: true, left: true, right: true, over: true, narrow: true, scrolls: true });
  await new Promise(r => setTimeout(r, 400));
  await app.screenshot('compact-tools-many');
}, pictureOptions));

test('for Claude the box has a permission mode button: the mode its status line names, and the four modes in a menu', () => scenario('compact-mode', ['', '  >_ OpenAI Codex', ''], async app => {
  assert.equal(await app.eval(t => t.$('[data-cv-tool="mode"]').hidden), true, 'no button for Codex');
  await app.eval(async t => {
    const { state, agentChanged } = await t.import('store.js');
    const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE } = await t.import('constants.js');
    const tab = [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView);
    await new Promise(done => tab.view.term.write('\r\n\r\n  \u23f5\u23f5 accept edits on (shift+tab to cycle)', done));
    tab.agent = { state: AGENT_STATE.idle, source: AGENT_SOURCE.hooks, kind: AGENT_KIND.claude };
    agentChanged(tab);
  });
  await until(() => app.eval(t => t.$('[data-cv-tool="mode"]').dataset.mode === 'acceptEdits'), 'the button with Accept edits');
  const button = await app.eval(t => {
    const b = t.$('[data-cv-tool="mode"]');
    const at = (/** @type {string} */ sel) => t.$(sel).getBoundingClientRect();
    const [copy, mode, send] = [at('[data-cv-tool="copy"]'), b.getBoundingClientRect(), at('.cv-send')];
    return { hidden: b.hidden, title: b.title, icon: !!b.querySelector('svg'), rightOfTools: mode.left > copy.right, leftOfSend: mode.right <= send.left, oneRow: send.top < mode.bottom && mode.top < send.bottom };
  });
  assert.deepEqual(button, { hidden: false, title: 'Permissions: Accept edits', icon: true, rightOfTools: true, leftOfSend: true, oneRow: true });
  await app.click('[data-cv-tool="mode"]');
  await app.waitFor('.context-menu .menu-row');
  const rows = await app.eval(t => Array.from(t.$$('.context-menu .menu-row')).map(r => ({ label: r.querySelector('.menu-label').textContent.trim(), icon: !!r.querySelector('svg'), picked: r.getAttribute('aria-checked') === 'true' })));
  assert.deepEqual(rows, [
    { label: 'Ask for approval', icon: true, picked: false }, { label: 'Accept edits', icon: true, picked: true },
    { label: 'Approve for me', icon: true, picked: false }, { label: 'Full access', icon: true, picked: false },
  ]);
  const place = await app.eval(t => ({ menu: t.$('.context-menu').getBoundingClientRect().bottom, button: t.$('[data-cv-tool="mode"]').getBoundingClientRect().top }));
  assert.ok(place.menu <= place.button, 'the menu opens over the button');
  await new Promise(r => setTimeout(r, 400));
  await app.screenshot('compact-mode');
}, pictureOptions));

test('pictures alone are sent, and Backspace at the start of the box takes the last one', () => scenario('compact-pictures-alone', ['', '  >_ OpenAI Codex', ''], async app => {
  await pastePicture(app);
  await until(async () => await glyphs(app) === '1', 'a glyph for the picture');
  await pastePicture(app);
  await until(async () => await glyphs(app) === '1,2', 'two glyphs');
  await app.eval(t => t.$('.cv-input').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', bubbles: true, cancelable: true })));
  await until(async () => await glyphs(app) === '1', 'the last one went');
  assert.equal(await app.eval(t => t.$('.cv-send').classList.contains('stops')), false, 'Send, not Stop');
  await app.click('.cv-send');
  await until(async () => (await events(app)).some(e => e.event === 'prompt'), 'Codex took the picture');
  assert.deepEqual((await events(app)).filter(e => e.event === 'prompt').map(e => e.text), ['[Image #1] ']);
  await until(async () => await glyphs(app) === '', 'no glyphs once sent');
}, pictureOptions));

test('words typed around a picture in the terminal move into the box as the view comes on; the picture stays', () => scenario('compact-pictures-typed', ['', '  >_ OpenAI Codex', ''], async app => {
  await inputLineShows(app, '› [Image #1] ');
  assert.equal(await glyphs(app), '1');
}, { ...pictureOptions, typed: '\x16see this', typedShows: '[Image #1] see this', taken: 'see this' }));
