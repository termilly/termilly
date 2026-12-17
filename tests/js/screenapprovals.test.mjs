// Tests for approvals read off the screen (src/Termilly.Desktop/wwwroot/js/screenapprovals.js): Codex 0.177's code mode
// asks for a command with no PermissionRequest hook, so the page reports the approval it shows to the host, and the
// agent working again once it's gone. Screens as Codex 0.177.4 draws them.
// Run with: node --test tests/js/screenapprovals.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { screenReport, SCREEN_REPORT } = await import(`${js}/screenapprovals.js`);
const { codexApproval } = await import(`${js}/compactcard.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE } = await import(`${js}/constants.js`);

/** How long the module waits for the screen to settle, and some. */
const SETTLED_MS = 250;
const COMMAND = 'npm run check';

/** Codex's approval for a command its exec tool runs, as it showed in the user's screenshot. */
const APPROVAL = [
  '• Ran dotnet build src/Termilly.Desktop --no-restore',
  '',
  '',
  '  Would you like to run the following command?',
  '',
  '  Environment: local',
  '',
  '  Reason: May I run the updated desktop regression test in an isolated Termilly instance?',
  '',
  "  $ $env:E2E_APP = (Resolve-Path 'src/Termilly.exe').Path;",
  '  node --test tests/e2e/compact.e2e.mjs',
  '',
  '› 1. Yes, proceed (y)',
  "  2. Yes, and don't ask again for commands that start with `$env:E2E_APP` (p)",
  '  3. No, and tell Codex what to do differently (esc)',
  '',
  '  Press enter to confirm or esc to cancel',
];
const WORKING = ['• Working (3s • esc to interrupt)', '', '› Ask Codex anything'];

/** The same approval for a command that fits on its row. */
const SHORT = APPROVAL.flatMap(row => (row.startsWith('  $ ') ? [`  $ ${COMMAND}`] : row.startsWith('  node') ? [] : [row]));

test('a Codex approval is read with the command it would run', () => {
  const found = codexApproval(SHORT);
  assert.equal(found?.menu.title, 'Would you like to run the following command?');
  assert.equal(found?.command, COMMAND);
});

test('a wrapped command is not guessed at: where it broke can not be told', () => {
  const found = codexApproval(APPROVAL);
  assert.equal(found?.menu.title, 'Would you like to run the following command?');
  assert.equal(found?.command, null);
});

test('Codex asking to use an app (an MCP server) is an approval too, with the app named', () => {
  const found = codexApproval([
    '• Inspecting the live panes',
    '',
    '',
    '  Field 1/1',
    '  Allow Codex to use Termilly?',
    '',
    '  App: Termilly',
    '',
    '› 1. Allow                   Run the tool and continue',
    '  2. Allow for this session  Run the tool and remember this choice for this session',
    '  3. Always allow            Run the tool and remember this choice for future tool calls',
    '  4. Cancel                  Cancel this tool call',
    '  enter to submit | esc to cancel',
  ]);
  assert.equal(found?.menu.title, 'Allow Codex to use Termilly?');
  assert.deepEqual(found?.menu.choices.map(c => c.label.split(/\s{2,}/)[0]), ['Allow', 'Allow for this session', 'Always allow', 'Cancel']);
});

test('a numbered list without an approval title is no approval', () => {
  assert.equal(codexApproval(['  Which one?', '', '› 1. This', '  2. That']), null);
  assert.equal(codexApproval(WORKING), null);
});

test('what is news: an approval while working is asked; the one reported, once gone, is gone', () => {
  assert.equal(screenReport({ state: AGENT_STATE.working, shows: 'a', reported: null }), SCREEN_REPORT.asking);
  assert.equal(screenReport({ state: AGENT_STATE.working, shows: null, reported: null }), null);
  // Answered here: the state is working till Codex draws again, and the approval still showing is not asked again.
  assert.equal(screenReport({ state: AGENT_STATE.working, shows: 'a', reported: 'a' }), null);
  assert.equal(screenReport({ state: AGENT_STATE.working, shows: null, reported: 'a' }), SCREEN_REPORT.gone);
  // Its hook said so (an older Codex): left to it.
  assert.equal(screenReport({ state: AGENT_STATE.needsInput, shows: 'a', reported: null }), null);
  assert.equal(screenReport({ state: AGENT_STATE.needsInput, shows: 'a', reported: 'a' }), null);
  assert.equal(screenReport({ state: AGENT_STATE.needsInput, shows: null, reported: 'a' }), SCREEN_REPORT.gone);
  assert.equal(screenReport({ state: AGENT_STATE.needsInput, shows: 'b', reported: 'a' }), SCREEN_REPORT.gone);
  // The turn ended or was interrupted meanwhile: the agent said so itself.
  assert.equal(screenReport({ state: AGENT_STATE.idle, shows: null, reported: 'a' }), SCREEN_REPORT.forget);
  assert.equal(screenReport({ state: AGENT_STATE.done, shows: null, reported: 'a' }), SCREEN_REPORT.forget);
});

/** A Codex terminal (or another agent's) whose screen shows `rows`, with its writes to fire. */
function codexTab(rows, kind = AGENT_KIND.codex) {
  /** @type {Array<() => void>} */
  const writes = [];
  const screen = { rows };
  const term = {
    onWriteParsed: (/** @type {() => void} */ f) => { writes.push(f); return { dispose() {} }; },
    buffer: { active: { baseY: 0, get length() { return screen.rows.length; }, getLine: (/** @type {number} */ y) => ({ translateToString: () => screen.rows[y] }) } },
  };
  const tab = /** @type {any} */ ({ id: `sa${state.tabs.size + 1}`, wsId: 'w1', tags: [], view: { term },
    agent: { state: AGENT_STATE.working, kind, source: AGENT_SOURCE.hooks, session: 's1', at: Date.now() } });
  state.tabs.set(tab.id, tab);
  emit(EVENTS.terminalOpened, tab);
  return { tab, screen, write: () => writes.forEach(f => f()) };
}

/** The screen settles (domstub.mjs mocks the timers). */
const settle = () => mock.timers.tick(SETTLED_MS);
const reports = () => sentToHost.filter(m => m.type === PAGE.agentScreenAsked).map(m => m.payload ?? m);

beforeEach(() => { sentToHost.length = 0; });

test('an approval Codex shows with no hook is reported asking, then gone once answered', () => {
  const { tab, screen, write } = codexTab(WORKING);
  screen.rows = WORKING;
  write();
  settle();
  assert.deepEqual(reports(), []);
  screen.rows = SHORT;
  write();
  settle();
  assert.deepEqual(reports().map(r => [r.id, r.agent, r.session, r.command, r.asking]), [[tab.id, AGENT_KIND.codex, 's1', COMMAND, true]]);
  // The host's word comes back; Codex draws its prompt again as it's answered.
  tab.agent = { ...tab.agent, state: AGENT_STATE.needsInput };
  emit(EVENTS.agent, tab);
  write();
  settle();
  assert.equal(reports().length, 1);
  screen.rows = WORKING;
  write();
  settle();
  assert.deepEqual(reports().slice(1).map(r => [r.id, r.asking, r.command]), [[tab.id, false, null]]);
});

// GitHub Copilot asks for a path outside its folders with no PermissionRequest hook (Copilot 1.0.128): read the same way.
const box = rows => ['', '╭────╮', ...rows.map(row => `│ ${row} │`), '╰────╯', ''];
const YES_NO = ['❯ 1. Yes', '  2. Yes, and remember these paths for this session', '  3. No (Esc)'];
const FOOTER = '↑/↓ to navigate · pgup/pgdn to scroll · enter to select · esc to cancel';
const pathDialog = path => box(['Allow path access', 'This action may read the following path outside the paths currently allowed for this session.',
  `│ ${path} │`, 'Do you want to allow this?', ...YES_NO, FOOTER]);
const COPILOT_WORKING = ['● Reading the folder', '', '❯ '];

test('a path Copilot asks for with no hook is reported asking, then gone once answered', () => {
  const { tab, screen, write } = codexTab(COPILOT_WORKING, AGENT_KIND.copilot);
  screen.rows = pathDialog('D:\\Development\\termilly');
  write();
  settle();
  assert.deepEqual(reports().map(r => [r.id, r.agent, r.command, r.asking]), [[tab.id, AGENT_KIND.copilot, null, true]]);
  screen.rows = COPILOT_WORKING;
  write();
  settle();
  assert.deepEqual(reports().map(r => r.asking), [true, false]);
});

test('the next path Copilot asks for, right after one answered, is asked too', () => {
  const { tab, screen, write } = codexTab(pathDialog('D:\\one'), AGENT_KIND.copilot);
  write();
  settle();
  // Answered here: the page says working at once, and Copilot draws the next path in the same dialog.
  tab.agent = { ...tab.agent, state: AGENT_STATE.working };
  screen.rows = pathDialog('D:\\two');
  write();
  settle();
  write();
  settle();
  assert.deepEqual(reports().map(r => r.asking), [true, false, true]);
});

test('a Copilot dialog paged through is the same one all the way: asked once', () => {
  const page = unseen => box(['Allow path access', '│ D:\\one │', unseen, 'Do you want to allow this?', ...YES_NO, FOOTER]);
  const { tab, screen, write } = codexTab(page('↓ 3 more lines below · pgdn/space to view before approving'), AGENT_KIND.copilot);
  write();
  settle();
  tab.agent = { ...tab.agent, state: AGENT_STATE.needsInput };
  screen.rows = page('↑ 3 lines above · pgup to scroll up').map(row => row.replace('D:\\one', 'D:\\four'));
  write();
  settle();
  assert.deepEqual(reports().map(r => r.asking), [true]);
});

test("a permission Copilot's own hook reported is not asked again while it still shows, answered; the next one is", () => {
  const { tab, screen, write } = codexTab(pathDialog('D:\\one'), AGENT_KIND.copilot);
  tab.agent = { ...tab.agent, state: AGENT_STATE.needsInput };
  emit(EVENTS.agent, tab);
  settle();
  // Allow on its card: the page says working at once, while the pointer still moves to Yes.
  tab.agent = { ...tab.agent, state: AGENT_STATE.working };
  emit(EVENTS.agent, tab);
  write();
  settle();
  assert.deepEqual(reports(), []);
  screen.rows = pathDialog('D:\\two');
  write();
  settle();
  assert.deepEqual(reports().map(r => r.asking), [true]);
});

test('a Copilot dialog that asks no yes or no (a list to pick from) is no approval', () => {
  const { screen, write } = codexTab(COPILOT_WORKING, AGENT_KIND.copilot);
  screen.rows = box(['Select model', '❯ 1. Claude Sonnet', '  2. GPT', FOOTER]);
  write();
  settle();
  assert.deepEqual(reports(), []);
});

test('an approval its hook reported is left to the hook', () => {
  const { tab, write } = codexTab(APPROVAL);
  tab.agent = { ...tab.agent, state: AGENT_STATE.needsInput };
  write();
  settle();
  assert.deepEqual(reports(), []);
});

test("Claude Code's prompts are never read so: its hook reports them", () => {
  const { tab, write } = codexTab(APPROVAL);
  tab.agent = { ...tab.agent, kind: AGENT_KIND.claude };
  write();
  settle();
  assert.deepEqual(reports(), []);
});

test('answered here, the approval still on screen is not asked again; once Codex clears it, it is gone', () => {
  const { tab, screen, write } = codexTab(WORKING);
  screen.rows = SHORT;
  write();
  settle();
  // "Allow everything" or a click answers it: the page marks the agent working at once (inboxanswered.js).
  tab.agent = { ...tab.agent, state: AGENT_STATE.working };
  emit(EVENTS.agent, tab);
  write();
  settle();
  assert.deepEqual(reports().map(r => r.asking), [true]);
  screen.rows = WORKING;
  write();
  settle();
  assert.deepEqual(reports().map(r => r.asking), [true, false]);
});

test('an approval whose turn ended meanwhile is forgotten, not reported gone over the end', () => {
  const { tab, screen, write } = codexTab(SHORT);
  write();
  settle();
  tab.agent = { ...tab.agent, state: AGENT_STATE.done };
  screen.rows = WORKING;
  emit(EVENTS.agent, tab);
  settle();
  assert.deepEqual(reports().map(r => r.asking), [true]);
});

test('a server agent (its own reports come through its terminal) is not read here', () => {
  const { tab, write } = codexTab(SHORT);
  tab.agent = { ...tab.agent, remote: true };
  write();
  settle();
  assert.deepEqual(reports(), []);
});
