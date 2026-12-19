// Tests for a team run's "Allow everything" on the page (src/Termilly.Desktop/wwwroot/js/teamallow.js): the run bar's
// switch beside Auto accept shows and sends the run's flag; the first turn-on in a run asks once and Cancel changes
// nothing; the open lock sits beside the run's name in the sidebar; a member's permission prompt in the notification
// center gets "Allow all from now on", which turns the run's flag on the same way (the Reviewer's doesn't).
// Run with: node --test tests/js/teamallow.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made, sentToHost, hostAnswers } from './domstub.mjs';

globalThis.document.removeEventListener = () => {};

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { teams } = await import(`${js}/teamstate.js`);
const { allowEverythingHtml, setRunAllowEverything, memberOffersAllowAll, runLockHtml, ALLOW_EVERYTHING_QUESTION } = await import(`${js}/teamallow.js`);
await import(`${js}/alloweverything.js`);
const { runBarHtml } = await import(`${js}/teamrunbar.js`);
const { runRowsHtml } = await import(`${js}/teamrows.js`);
const { noteEntry } = await import(`${js}/inboxrows.js`);
const { noteKey } = await import(`${js}/inboxanswered.js`);
const { STATUS } = await import(`${js}/inboxhistory.js`);
const { PAGE, HOST } = await import(`${js}/protocol.js`);
const { AGENT_STATE, CLAUDE_TOOL, TEAM_ACTION, TEAM_ROLE, RUN_STATE } = await import(`${js}/constants.js`);

hostAnswers({ [PAGE.teamAction]: () => ({ type: HOST.teamDone }) });

const CTX = { draft: () => '', failure: () => undefined, busy: () => false, teamExtra: () => '' };
const settle = () => new Promise(resolve => setImmediate(resolve));
let runs = 0;

/** A run that builds, with a builder and a Reviewer, in the page's list. @param {object} [more] */
function runOf(more = {}) {
  const run = /** @type {any} */ ({
    id: `ra${++runs}`, name: 'Notepad export', state: RUN_STATE.running, cost: 1, folder: 'D:/x', teamBranch: 'team/x',
    team: { name: 'Full team', costLimit: 0, asks: { plan: true, land: true, goal: true } },
    members: [{ id: 'b1', name: 'Builder 1', role: TEAM_ROLE.builder }, { id: 'rv', name: 'Reviewer', role: TEAM_ROLE.reviewer }],
    tasks: [], messages: [], inbox: [], alsoTodo: [], ...more,
  });
  teams.runs.push(run);
  emit(EVENTS.teams);
  return run;
}

/** A member's terminal waiting on a permission prompt. @param {any} run @param {string} member */
function memberAsking(run, member = 'b1') {
  const id = `${run.id}-${member}`;
  const tab = /** @type {any} */ ({ id, wsId: 'w1', tags: [], view: null, team: { run: run.id, member },
    agent: { state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.bash, source: 'hooks', at: Date.now(), askedAt: 1 } });
  state.tabs.set(id, tab);
  return tab;
}

const actions = run => sentToHost.filter(m => m.type === PAGE.teamAction && m.run === run.id).map(m => m.action);
const dialogs = () => made.filter(e => e.className === 'modal-layer');
/** The newest dialog's button, clicked. @param {string} selector */
async function answer(selector) {
  dialogs().at(-1).firstElementChild.querySelector(selector).click();
  await settle();
}

/** The answer buttons of a terminal's row in the notification center, in order, by their words. @param {any} tab */
function rowButtons(tab) {
  const note = { key: noteKey(tab), tabId: tab.id, status: STATUS.needs, state: tab.agent.state, detail: '', at: Date.now(), seen: false };
  const html = /<div class="inbox-answer">(.*?)<\/div>/s.exec(noteEntry(/** @type {any} */ (note), CTX).html)?.[1] ?? '';
  return [...html.matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?([^<]*)<\/button>/gs)].map(m => m[1]);
}

beforeEach(() => { sentToHost.length = 0; });

test('the run bar\'s switch sits beside Auto accept and shows the run\'s flag; a run that\'s over has none', () => {
  const bar = runBarHtml(runOf(), { away: false, plan: false });
  assert.match(bar, /Auto accept[^]*role="switch" aria-checked="false" data-tm="allowEverything"[^]*Allow everything[^]*Pause/);
  assert.match(allowEverythingHtml(runOf({ allowEverything: true })), /aria-checked="true" data-tm="noAllowEverything"/);
  assert.equal(allowEverythingHtml(runOf({ state: RUN_STATE.finished })), '');
});

test('the first turn-on asks once; Cancel sends nothing, and after a yes it doesn\'t ask again', async () => {
  const run = runOf();
  const before = dialogs().length;
  const cancelled = setRunAllowEverything(run, true);
  await settle();
  assert.equal(dialogs().length, before + 1);
  assert.match(dialogs().at(-1).innerHTML, new RegExp(ALLOW_EVERYTHING_QUESTION.title.replace('?', '\\?')));
  await answer('[data-cancel]');
  assert.equal(await cancelled, false);
  assert.deepEqual(actions(run), []);

  const agreed = setRunAllowEverything(run, true);
  await settle();
  await answer('[data-ok]');
  assert.equal(await agreed, true);
  assert.deepEqual(actions(run), [TEAM_ACTION.allowEverything]);

  await setRunAllowEverything(run, false);
  await setRunAllowEverything(run, true);
  assert.equal(dialogs().length, before + 2);
  assert.deepEqual(actions(run), [TEAM_ACTION.allowEverything, TEAM_ACTION.noAllowEverything, TEAM_ACTION.allowEverything]);
});

test('a run started with it on doesn\'t ask when it\'s turned on again', async () => {
  const run = runOf({ allowEverything: true });
  const before = dialogs().length;
  run.allowEverything = false;
  await setRunAllowEverything(run, true);
  assert.equal(dialogs().length, before);
  assert.deepEqual(actions(run), [TEAM_ACTION.allowEverything]);
});

test('the open lock shows beside the run\'s name in the sidebar while it allows everything', () => {
  const ws = /** @type {any} */ ({ id: 'wlock', name: 'Locks', tabs: [] });
  state.workspaces.push(ws);
  const on = runOf({ allowEverything: true, workspace: ws.id, name: 'Run with lock' });
  runOf({ workspace: ws.id, name: 'Run without' });
  const rows = runRowsHtml(ws);
  assert.match(rows, /<span class="name">Run with lock<\/span><span class="allow-lock" title="Allows everything"><svg/);
  assert.match(rows, /<span class="name">Run without<\/span><span class="chips">/);
  assert.equal(runLockHtml(runOf({ allowEverything: true, state: RUN_STATE.finished })), '');
  assert.ok(on.allowEverything);
});

test('a member\'s prompt offers Allow all from now on; the Reviewer\'s and one in a run allowing everything not', () => {
  const run = runOf();
  assert.deepEqual(rowButtons(memberAsking(run)).filter(b => b !== 'Preview'), ['Allow', 'Allow all from now on', 'Deny']);
  assert.equal(memberOffersAllowAll(memberAsking(run, 'rv')), false);
  assert.equal(memberOffersAllowAll(memberAsking(runOf({ allowEverything: true }))), false);
});

test('pressing it on a member\'s prompt turns the run\'s flag on, asking once like the bar', async () => {
  const run = runOf();
  const before = dialogs().length;
  emit(EVENTS.allowAll, memberAsking(run));
  await settle();
  assert.equal(dialogs().length, before + 1);
  await answer('[data-ok]');
  await settle();
  assert.deepEqual(actions(run), [TEAM_ACTION.allowEverything]);
});
