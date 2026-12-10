// Agent teams end to end (#teams): a run is started in a workspace from the + menu, on a page that takes the whole
// terminals' area; its goal is picked from that workspace's To do; it plans first with only the Orchestrator, its
// terminal hidden until its eye shows it; the run is a row of its workspace in the sidebar; what waits on you is
// answered in the notification center (in the main window only the plan is on the page), and on the page itself once
// it's in a window of its own; each task is built in a worktree, reviewed, and lands when you press Land; closing the
// goal finishes every To do task picked. Teams are edited in Settings. The members are fake agents that play their
// roles through the real pipe (fakes/teammember.mjs). Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/team*.js js/settings/teams.js js/newmenu.js js/workspaceclose.js js/inboxpanel.js src/Termilly.App/Teams/*.cs src/Termilly.App/Features/Teams.cs src/Termilly.App/Messaging/Teams.cs src/Termilly.App/TodoLists.cs src/Termilly.Agent/Mcp.Teams.cs tests/e2e/fakes/teammember.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { manageTeams } from './startmenus.mjs';

let app;
let repo;
let failed = false;
const WAIT = { timeoutMs: 60000 };
const PAGE = '.team-page';
const INBOX = '.inbox-panel';
const FORM = '.set-teams';
/** How far from the right edge of Settings' head its Close button may end, in px (the head's padding and a little). */
const HEAD_EDGE = 24;
/** How long the form is left to settle after a save, in ms: the host's answer redraws it. */
const SETTLE_MS = 500;
/** The three built-in teams, the copy of one the test changes, and the team it makes. */
const SAVED_TEAMS = 5;
/** A window's Return button, in its title bar (js/windows.js RETURN_LABEL). */
const RETURN = '.window-controls button[title="Back to the main window"]';
/** The team page's window, when it's out in one (js/teampage.js). */
const OWN_WINDOW = 'teamrun';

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

/** @param {string} folder @param {string[]} args */
const git = (folder, ...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' }).trim();

/** Clicks the button labelled `text`, else the first whose text has it (a notification's row is a button too, with its whole sentence), in a part of the app. @param {string} text @param {string} [inside] */
const press = (text, inside = PAGE) => app.eval((t, text, inside) => {
  const buttons = [...t.$$(`${inside} button`)].filter(b => b.getClientRects().length);
  const button = buttons.find(b => b.textContent.trim() === text) ?? buttons.find(b => b.textContent.includes(text));
  if (!button) throw new Error(`No button "${text}" in ${inside}`);
  button.click();
}, text, inside);

/** The run as the page has it. */
const theRun = () => app.eval(async t => {
  const { teams } = await t.import('teamstate.js');
  const run = teams.runs.at(-1);
  return run && { id: run.id, state: run.state, tasks: run.tasks.map(x => x.state), members: run.members.map(m => ({ id: m.id, pane: m.pane, shown: m.shown })),
    todo: run.todo, alsoTodo: run.alsoTodo, workspace: run.workspace, goal: run.goal, teamBranch: run.teamBranch };
});

/** Where each team member's terminal is: its workspace is the run's shown one, its hidden one, or none of the sidebar's. */
const memberTerminals = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].filter(tab => tab.team).map(tab => ({
    member: tab.team.member, shown: !!state.teamSpaces.find(w => w.id === tab.wsId)?.team?.shown, inSidebar: state.workspaces.some(w => w.id === tab.wsId),
  }));
});

/** What covers the terminals' area: the team page in front of the workspace, or the workspace itself. */
const area = () => app.eval(t => {
  const workspace = t.$('#workspace');
  const layer = workspace.querySelector(':scope > .ws-layer.active');
  return { page: !t.$('.team-page').hidden, inFront: workspace.classList.contains('page-in-front'), layer: layer ? layer.ownerDocument.defaultView.getComputedStyle(layer).visibility : 'none' };
});

/** Waits until a check holds. @template T @param {() => Promise<T>} read @param {(seen: T) => boolean} ok @param {string} what */
async function until(read, ok, what) {
  const end = Date.now() + WAIT.timeoutMs;
  let seen;
  while (Date.now() < end) {
    seen = await read();
    if (seen !== null && seen !== undefined && ok(seen)) return seen;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`${what}: ${JSON.stringify(seen)}`);
}
/** Waits until a check on the run holds. @param {(run: any) => boolean} ok @param {string} what */
const untilRun = (ok, what) => until(theRun, ok, what);

/** Picks Write a goal in the + menu's Start a team run submenu, which the entry opens. */
const writeAGoal = () => app.waitFor('.popover.context-menu .menu-row', { text: 'Write a goal' })
  .then(() => app.eval(t => [...t.$$('.popover.context-menu .menu-row')].find(r => r.textContent.includes('Write a goal')).click()));

/** The active workspace's id. */
const activeWorkspace = () => app.eval(async t => (await t.import('store.js')).state.activeId);
/** How many elements match. @param {string} selector */
const count = selector => app.eval((t, s) => t.$$(s).length, selector);

before(async () => {
  repo = await mkdtemp(path.join(tmpdir(), 'termilly-team-repo-'));
  git(repo, 'init', '-q', '-b', 'main');
  // Who the landings' merge commits are by: the test's own git has no one (GIT_CONFIG_GLOBAL is empty).
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 'T');
  await writeFile(path.join(repo, 'readme.md'), 'hi\n');
  git(repo, 'add', '.');
  git(repo, '-c', 'user.email=t@example.com', '-c', 'user.name=T', 'commit', '-q', '-m', 'first');
  app = await startApp({ name: 'teams' });
  await app.waitFor('.pane .xterm');
  // No welcome tour: offered a few seconds after a first start, its card would close a menu a step opens.
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
  });
});

after(async () => {
  await app?.stop({ failed });
  if (!repo) return;
  await rm(repo, { recursive: true, force: true }).catch(() => {});
  await rm(`${repo}.worktrees`, { recursive: true, force: true }).catch(() => {});
});

step('the title bar has no Teams button, and a workspace with no runs has no row for them', async () => {
  assert.equal(await count('#teams-button'), 0);
  assert.equal(await count('#ws-list .run-row'), 0);
});

step('Start a team run in the + menu opens the start page over the whole terminals\' area, for the workspace in front', async () => {
  // Two tasks in the workspace's To do, to pick as the goal.
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { addTasks, workspaceList } = await t.import('todo.js');
    addTasks(workspaceList(state.workspaces.find(w => w.id === state.activeId)), [{ text: 'Write the first file', details: 'In the repository root' }, { text: 'Write the second file' }]);
  });
  await app.click('#new-button');
  await app.waitFor('#profile-menu .new-row');
  await app.click('#profile-menu [data-new="teamRun"]');
  await writeAGoal();
  await app.waitFor(`${PAGE} .tm-start`);
  assert.deepEqual(await area(), { page: true, inFront: true, layer: 'hidden' });
  const name = await app.eval(async t => {
    const { state } = await t.import('store.js');
    return state.workspaces.find(w => w.id === state.activeId).name;
  });
  assert.ok((await app.text(`${PAGE} .tm-start h2`)).includes(name), 'the start page names its workspace');
  assert.equal(await count('#ws-list .run-row.new'), 1, 'the new run shows as a row of its workspace');
  await app.screenshot('start');
});

/** How the team form is drawn: its member rows, its switches, and any field not in the app's own look. */
const formLook = () => app.eval(t => ({
  rows: t.$$('.set-teams .tm-mem-row:not(.head)').length,
  switches: t.$$('.set-teams .tm-check-line .switch').length,
  dropdowns: t.$$('.set-teams .tm-mem-row .field.dropdown').length,
  plain: t.$$('.set-teams input:not(.field), .set-teams select:not([hidden])').length,
}));

/** The name of the team shown, its title. */
const teamName = () => app.eval(t => t.$('.set-teams .tm-team-name').value);

step('Edit teams opens Settings at Teams: the teams as tabs that wrap, and the picked one in the app\'s own fields', async () => {
  await manageTeams(app, PAGE);
  await app.waitFor(`${FORM} .tm-form .tm-mem-row .field.dropdown`);
  assert.equal(await app.eval(t => t.$('.set-teams .tm-team-list').ownerDocument.defaultView.getComputedStyle(t.$('.set-teams .tm-team-list')).flexWrap), 'wrap');
  assert.equal(await count(`${FORM} .tm-team-list .tm-tab`), 3);
  assert.deepEqual(await formLook(), { rows: 4, switches: 3, dropdowns: 16, plain: 0 });
  const saveShows = () => app.eval(t => t.$('.set-teams .tm-save-bar').getClientRects().length > 0);
  assert.equal(await saveShows(), false, 'Save shows with nothing to save');
  const head = await app.eval(t => {
    const right = (/** @type {string} */ sel) => t.$(sel).getBoundingClientRect().right;
    const style = t.$('.set-teams .tm-form').ownerDocument.defaultView.getComputedStyle(t.$('.set-teams .tm-form'));
    return { help: !t.$('#set-help').hidden, gap: right('.set-head') - right('#set-close'), frame: style.borderTopWidth };
  });
  assert.equal(head.help, true, 'no help button on the Teams page');
  assert.ok(head.gap < HEAD_EDGE, `Close is not at the right of the page's head: ${head.gap}px from it`);
  assert.equal(head.frame, '0px', 'the team\'s fields are in a box of their own');
  // The model is picked from the agent's own models, and a new agent starts on its default.
  const models = (/** @type {string} */ row) => app.eval((t, r) => [...t.$(`.set-teams .tm-mem-row[data-row="${r}"] select.tm-model`).options].map(o => o.textContent), row);
  const hasOpus = (/** @type {string[]} */ list) => list.some(m => m.startsWith('Opus'));
  assert.ok(hasOpus(await models('0')), 'Claude Code offers its models');
  await app.eval(t => {
    const agent = t.$('.set-teams .tm-mem-row[data-row="0"] select.tm-agent');
    agent.value = 'codex';
    agent.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await until(() => models('0'), m => !hasOpus(m), 'the model list did not follow the agent');
  assert.equal(await app.eval(t => t.$('.set-teams .tm-mem-row[data-row="0"] .tm-model.dropdown').textContent.trim()), 'Default');
  // A new role brings its own start, and the form shows the one that will be saved.
  const starts = await app.eval(t => {
    const role = t.$('.set-teams .tm-mem-row[data-row="1"] select.tm-role');
    role.value = 'reviewer';
    role.dispatchEvent(new Event('change', { bubbles: true }));
    return t.$('.set-teams .tm-mem-row[data-row="1"] .tm-starts.dropdown').textContent.trim();
  });
  assert.equal(starts, 'Each commit, read-only');
  // A copy is a new team of its own: no "Start from" pick carried over to overwrite what it copied.
  assert.equal(await saveShows(), true, 'no Save with changes');
  await app.click(`${FORM} [data-tm-more]`);
  await app.waitFor('.popover.context-menu .menu-row', { text: 'Duplicate' });
  await app.eval(t => [...t.$$('.popover.context-menu .menu-row')].find(r => r.textContent.includes('Duplicate')).click());
  await app.waitFor(`${FORM} .tm-templates`);
  assert.equal(await count(`${FORM} .tm-templates button.on`), 0);
  assert.equal(await teamName(), 'Full team copy');
  // Cancelled, the team shown before is shown again, as it's saved.
  await press('Cancel', FORM);
  await app.waitFor(`${FORM} .tm-templates`, { gone: true });
  await until(formLook, look => look.rows === 4, 'the saved team did not come back');
  assert.equal(await saveShows(), false, 'Save stayed after Cancel');
  // Changes not saved are asked about before another team is shown; Cancel keeps them.
  await app.type(`${FORM} .tm-team-name`, 'Half typed');
  await app.click(`${FORM} .tm-team-list [data-tm-edit="quick-fix"]`);
  await app.waitFor('.modal-layer .dialog', { text: 'Save your changes to Half typed?' });
  await app.screenshot('settings-teams-unsaved');
  await app.click('.modal-layer [data-cancel]');
  assert.equal(await teamName(), 'Half typed');
  await press('Cancel', FORM);
  await until(saveShows, shows => !shows, 'Save stayed after Cancel');
  await app.click(`${FORM} .tm-team-list [data-tm-edit=""]`);
  await app.waitFor(`${FORM} .tm-templates`);
  await press('Empty', FORM);
  await until(formLook, look => look.rows === 0, 'Empty left members');
  await press('Quick fix', FORM);
  await until(formLook, look => look.rows === 2, 'Quick fix did not fill its two members');
  await press('Cancel', FORM);
  // A change to a built-in team, saved, is a copy of your own, shown in its place; the built-in one stays.
  await app.click(`${FORM} .tm-team-list [data-tm-edit="quick-fix"]`);
  const goalAsk = () => app.eval(async t => {
    const { list } = (await t.import('teamstate.js')).teams;
    return {
      form: t.$('.set-teams [data-tm-ask="goal"]')?.getAttribute('aria-checked'),
      heading: t.$('.set-teams .tm-team-name')?.value,
      builtIn: list.find(x => x.id === 'quick-fix')?.asks.goal,
      copy: list.find(x => x.name === 'Quick fix (yours)')?.asks.goal ?? null,
    };
  });
  await until(goalAsk, a => a.heading === 'Quick fix' && a.form === 'true', 'Quick fix was not shown');
  await app.click(`${FORM} [data-tm-ask="goal"]`);
  await press('Save team', FORM);
  await until(goalAsk, a => a.copy === false && a.heading === 'Quick fix (yours)', 'the copy did not reach the host');
  await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
  assert.deepEqual(await goalAsk(), { form: 'false', heading: 'Quick fix (yours)', builtIn: true, copy: false }, 'saved, the copy is not what is shown');
  // A new team, saved, is the one shown, not the first of the list.
  await app.click(`${FORM} .tm-team-list [data-tm-edit=""]`);
  await app.waitFor(`${FORM} .tm-templates`);
  await app.type(`${FORM} .tm-team-name`, 'Night shift');
  await press('Save team', FORM);
  await until(teamName, heading => heading === 'Night shift', 'the saved new team is not the one shown');
  await until(() => count(`${FORM} .tm-team-list .tm-tab`), n => n === SAVED_TEAMS, 'the new team is not in the list');
  assert.equal(await app.text(`${FORM} .tm-team-list .tm-tab.on`), 'Night shift');
  await app.screenshot('settings-teams');
  await app.eval(async t => (await t.import('settings.js')).toggleSettings());
});

step('the picker lists the workspace\'s To do; two tasks ticked are one goal, and the run starts in that workspace', async () => {
  // The Add menu's To do task opens the list in a popover under the button.
  await app.click(`${PAGE} [data-tm-start="add"]`);
  await app.eval(t => [...t.$$('.popover .menu-item, .popover .menu-row')].find(r => r.textContent.includes('To do task')).click());
  await app.waitFor('.tm-add-pick .tm-pick', { text: 'Write the first file' });
  for (const title of ['Write the first file', 'Write the second file']) {
    await app.eval((t, title) => [...t.$$('.tm-add-pick .tm-pick')].find(r => r.textContent.includes(title)).click(), title);
  }
  await until(() => count(`${PAGE} .tm-goal-chip`), n => n === 2, 'the picked tasks did not show as chips');
  await app.eval(async t => { (await t.import('popups.js')).closeAll(); });
  await app.eval(t => {
    const pick = t.$('.team-page select.tm-team-pick');
    pick.value = 'build-review';
    pick.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await app.type(`${PAGE} .tm-goal-box`, 'Keep them short');
  await app.type(`${PAGE} [data-tm-field="folder"]`, repo);
  await press('Start');
  // The plan has a page of its own, with its button to approve (one driver call lasts 35 s: it is polled).
  await until(() => app.eval(t => t.$$('.team-page button').some(b => b.textContent.includes('Approve the plan'))), shown => shown === true, 'the plan page did not show');
  const run = await theRun();
  assert.deepEqual(run.tasks, ['planned', 'planned']);
  assert.equal(run.workspace, await activeWorkspace());
  assert.equal(run.alsoTodo.length, 1, 'the second picked task goes along with the run');
  assert.equal(run.goal, 'Write the first file:\nIn the repository root\n\nWrite the second file\n\nKeep them short');
  assert.deepEqual(await memberTerminals(), [{ member: 'orchestrator', shown: false, inSidebar: false }]);
  await app.screenshot('plan');
});

step('the run is a row of its workspace; a workspace click goes back to the terminals, the row back to the page', async () => {
  const ws = await activeWorkspace();
  await app.waitFor(`#ws-list .ws-item[data-ws="${ws}"] .run-row.asks`);
  assert.equal(await count('#ws-list .run-row.new'), 0);
  await app.click(`#ws-list .ws-row[data-ws="${ws}"]`);
  await until(area, a => !a.page && !a.inFront && a.layer === 'visible', 'the terminals did not come back');
  await app.click('#ws-list .run-row[data-run]');
  await until(area, a => a.page && a.inFront, 'the run row did not open its page');
  // The page covers the workspace's terminal: Close terminal's shortcut, pressed on the page, leaves it alone.
  const covered = await app.eval(async t => (await t.import('panes.js')).focusedTab()?.id ?? null);
  assert.ok(covered, 'the workspace under the page has no focused terminal to check');
  await app.key(`${PAGE} .tm-main`, 'W', { ctrl: true, shift: true });
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(await app.eval(async (t, id) => (await t.import('store.js')).state.tabs.has(id), covered), true, 'a shortcut on the page closed the terminal it covers');
  // Folded, the workspace's row counts what waits on you in its runs.
  await app.click(`#ws-list [data-collapse="${ws}"]`);
  await app.waitFor(`#ws-list .ws-row[data-ws="${ws}"] .tm-need`, { text: '1' });
  await app.click(`#ws-list [data-collapse="${ws}"]`);
  await app.waitFor('#ws-list .run-row[data-run]');
});

step('what a member needs you for is under Needs you, named by its run; its finished turns are no news', async () => {
  const rowsIn = (/** @type {string} */ state) => app.eval(async (t, agentState) => {
    const { state, emit, EVENTS } = await t.import('store.js');
    const inbox = await t.import('inbox.js');
    const tab = [...state.tabs.values()].find(x => x.team);
    const was = tab.agent;
    inbox.clear(null);
    tab.agent = { ...was, state: agentState, tool: 'Bash', unread: true, at: Date.now(), message: '' };
    emit(EVENTS.agent, tab);
    emit(EVENTS.openInbox, { teams: true });
    const row = `.inbox-panel .inbox-row[data-pane="${tab.id}"]`;
    const found = { rows: t.$$(row).length, run: t.$(`${row} .name`)?.textContent ?? '', notes: inbox.allNotes().notes.filter(n => n.tabId === tab.id).length };
    tab.agent = was;
    emit(EVENTS.agent, tab);
    inbox.clear(null);
    return found;
  }, state);
  const runName = await app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1).name);
  assert.deepEqual(await rowsIn('needs-input'), { rows: 1, run: runName, notes: 1 }, 'a member that needs you is not under Needs you, named by its run');
  assert.deepEqual(await rowsIn('done'), { rows: 0, run: '', notes: 0 }, 'a member that finished a turn left a notification');
  // A member that went on by itself (its command was allowed for it) needs nothing of you: its row leaves Needs you
  // and the bell's count.
  const wentOn = await app.eval(async t => {
    const { state, emit, EVENTS } = await t.import('store.js');
    const inbox = await t.import('inbox.js');
    const tab = [...state.tabs.values()].find(x => x.team);
    const was = tab.agent;
    const says = (/** @type {string} */ agentState) => {
      tab.agent = { ...was, state: agentState, tool: 'Bash', unread: true, at: Date.now(), message: '' };
      emit(EVENTS.agent, tab);
      emit(EVENTS.tab, tab);
    };
    inbox.clear(null);
    says('needs-input');
    says('working');
    emit(EVENTS.openInbox, { teams: true });
    const rows = t.$$(`.inbox-panel .inbox-row[data-pane="${tab.id}"]`).length;
    const beyondAsks = inbox.needsCount() - inbox.teamAsks().length;
    tab.agent = was;
    emit(EVENTS.agent, tab);
    inbox.clear(null);
    return { rows, beyondAsks };
  });
  assert.deepEqual(wentOn, { rows: 0, beyondAsks: 0 }, 'a member that went on by itself still needs you');
});

step('a server\'s cost printed in a member\'s terminal shows on that terminal but never counts against the run', async () => {
  const seen = await app.eval(async (t, usd) => {
    const { teams } = await t.import('teamstate.js');
    const { state } = await t.import('store.js');
    const run = teams.runs.at(-1);
    const member = run.members.find(m => m.pane && state.tabs.get(m.pane)?.view?.term);
    const tab = state.tabs.get(member.pane);
    const before = run.cost;
    // What termilly-hook.sh prints on a server: anything run in the terminal can print the same.
    const report = btoa(JSON.stringify({ cost: { usd }, ...(member.session ? { session: member.session } : {}) }));
    await new Promise(r => tab.view.term.write(`\x1b]1337;TermillyHook=1;StatusLine;${report}\x07`, r));
    for (let i = 0; i < 50 && tab.cost?.usd !== usd; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 1500)); // the run's state comes back from the host after the report
    return { before, after: teams.runs.at(-1).cost, shown: tab.cost?.usd ?? null };
  }, 9);
  assert.equal(seen.shown, 9, 'the terminal did not show the reported cost');
  assert.equal(seen.after, seen.before, 'a cost printed in a member\'s terminal counted against the run');
});

step('mock-ups to pick from and a task with no report can be answered in the notification center too', async () => {
  // Neither comes up with the fake members, so each is put in the run as the host would send it, and taken out again.
  const rows = await app.eval(async t => {
    const { teams } = await t.import('teamstate.js');
    const { teamAskEntries } = await t.import('teaminbox.js');
    const run = teams.runs.at(-1);
    const ask = (kind, id) => ({ id, kind, task: 1, from: 'orchestrator', text: kind, choices: [], recommended: null, at: '', forYou: true, answer: null });
    const kept = run.inbox;
    run.inbox = [ask('design', 'ask-design'), ask('no-report', 'ask-quiet')];
    const holder = t.$('body').ownerDocument.createElement('div');
    holder.innerHTML = teamAskEntries().map(e => e.html).join('');
    run.inbox = kept;
    return [...holder.querySelectorAll('.inbox-team-row')].map(row => ({
      reply: row.querySelectorAll('input[data-team-text]').length,
      buttons: [...row.querySelectorAll('.inbox-team-tools button')].map(b => b.textContent.trim()),
    }));
  });
  assert.deepEqual(rows, [
    { reply: 1, buttons: ['Reply', 'Open run'] },
    { reply: 1, buttons: ['Remind it', 'Reply', 'Open run'] },
  ]);
});

/** The notification center's rows for a run's plan. */
const planRows = () => app.eval(t => t.$$('.inbox-panel .inbox-team-row').filter(r => r.textContent.includes('Plan ready:')).length);

step('approved in the notification center, the plan leaves it and the page; a task that waits to be accepted needs you', async () => {
  await app.eval(async t => {
    const { emit, EVENTS } = await t.import('store.js');
    emit(EVENTS.openInbox, { teams: true });
  });
  await until(planRows, n => n === 1, 'the plan is not under Needs you');
  const tasksShown = () => app.eval(t => t.$$('.inbox-panel .tm-pcard-tasks > div').length);
  const foldTasks = () => app.eval(t => t.$('.inbox-panel [data-plan-tasks]').click());
  assert.equal(await tasksShown(), 0, 'the plan\'s tasks are not folded');
  await foldTasks();
  await until(tasksShown, n => n > 0, 'the plan\'s tasks did not unfold');
  await foldTasks();
  await until(tasksShown, n => n === 0, 'the plan\'s tasks did not fold');
  await press('Approve', INBOX);
  await app.waitFor(`${PAGE} .tm-ask`, { gone: true, ...WAIT });
  await until(planRows, n => n === 0, 'the approved plan stayed in the notification center');
  // Accept waits on you: the page says so in its chip and has the task's card; the rest is in the notification center.
  await untilRun(r => r.tasks[0] === 'approved', 'task 1 was not approved');
  await app.waitFor(`${PAGE} .tm-chip-needs`, { text: '1 needs you', ...WAIT });
  assert.equal(await count(`${PAGE} .tm-accept`), 1, 'the task to accept has no card on the page');
  assert.equal(await count(`${PAGE} .tm-ask`), 0, 'in the main window only the plan and a task to accept show on the page');
  assert.ok(await count(`${PAGE} .tm-act`) > 0, 'Activity lists what was said');
  await app.click(`${PAGE} .tm-chip-needs`);
  await app.waitFor(`${INBOX} .inbox-team-row`, { text: '#1 Write task one' });
  await app.screenshot('needs-you');
});

step('on the Map a card hides the routes behind it, and its bar keeps its place when the Map is drawn again', async () => {
  await app.waitFor(`${PAGE} .tm-node`);
  // Only a member at work has a bar: one is put to work here, so there's one to look at.
  await app.eval(async t => {
    const { teams } = await t.import('teamstate.js');
    const { emit, EVENTS } = await t.import('store.js');
    const run = teams.runs.at(-1);
    run.members[0].state = 'working';
    emit(EVENTS.teams, run);
  });
  await app.waitFor(`${PAGE} .tm-node .tm-node-bar i`);
  const cards = await app.eval(t => t.$$('.team-page .tm-node').map(card => {
    const style = (/** @type {Element} */ el) => el.ownerDocument.defaultView.getComputedStyle(el);
    const bar = card.querySelector('.tm-node-bar i');
    return { opacity: style(card).opacity, alpha: style(card).backgroundColor.startsWith('rgba') , bar: bar ? style(bar).animationDuration : null };
  }));
  assert.ok(cards.length >= 2, 'the Map has the member and you');
  for (const card of cards) {
    assert.equal(card.opacity, '1', 'a card is see-through: the routes show through it');
    assert.equal(card.alpha, false, 'a card has a see-through background');
    if (card.bar) assert.equal(card.bar, '1.4s');
  }
  // The bar runs by the page's animation clock: drawn again part-way through a trip, it goes on from where it was.
  const phases = await app.eval(async t => {
    const { teams } = await t.import('teamstate.js');
    const { emit, EVENTS } = await t.import('store.js');
    // How far the bar is into its trip, and how far the clock says it is (ms).
    const read = () => {
      const bar = t.$('.team-page .tm-node .tm-node-bar i');
      return [bar.getAnimations()[0].currentTime % 1400, bar.ownerDocument.timeline.currentTime % 1400];
    };
    const before = read();
    await new Promise(resolve => setTimeout(resolve, 333));
    // The page draws the run it finds in teams.runs; the mark on the Map's routes goes only with a redraw.
    t.$('.team-page .tm-routes').setAttribute('data-stale', '');
    teams.runs[teams.runs.length - 1] = structuredClone(teams.runs.at(-1));
    emit(EVENTS.teams, teams.runs.at(-1));
    await t.waitFor('.team-page .tm-routes[data-stale]', { gone: true });
    return [before, read()];
  });
  for (const [bar, clock] of phases) {
    const apart = Math.abs(bar - clock);
    assert.ok(Math.min(apart, 1400 - apart) < 20, `the bar is off the clock: ${JSON.stringify(phases)}`);
  }
});

step('at its least height, under a long goal, the Map shows both review brackets whole, under the cards', async () => {
  const found = await app.eval(async t => {
    const { teams } = await t.import('teamstate.js');
    const { emit, EVENTS } = await t.import('store.js');
    const run = teams.runs.at(-1);
    const was = { members: run.members, tasks: run.tasks, planNote: run.planNote };
    const member = (id, role, state, task) => ({ ...was.members[0], id, name: id, role, state, task, doing: '' });
    run.members = [member('o', 'orchestrator', 'waiting', null), member('b1', 'builder', 'waiting', 1), member('r1', 'reviewer', 'working', 1),
      member('b2', 'builder', 'working', 2), member('r2', 'reviewer', 'working', 2)];
    run.tasks = [1, 2].map(number => ({ ...was.tasks[0], number, member: `b${number}` }));
    run.planNote = Array(12).fill('A line of the goal').join(String.fromCharCode(10));
    emit(EVENTS.teams, run);
    const panel = t.$('.team-page .tm-viewcard');
    panel.style.flex = '0 1 0px';
    const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
    const result = {
      map: box(t.$('.team-page .tm-canvas')).height, end: box(panel).bottom,
      cards: Math.max(...t.$$('.team-page .tm-node').map(card => box(card).bottom)),
      brackets: t.$$('.team-page .tm-bracket').map(el => ({ top: box(el).top, bottom: box(el).bottom })),
    };
    panel.style.flex = '';
    Object.assign(run, was);
    emit(EVENTS.teams, run);
    return result;
  });
  assert.ok(found.map >= 200, `the Map is lower than its least height: ${JSON.stringify(found)}`);
  assert.equal(found.brackets.length, 2, JSON.stringify(found));
  for (const bracket of found.brackets) assert.ok(bracket.top >= found.cards - 1 && bracket.bottom <= found.end, `a bracket is cut or over a card: ${JSON.stringify(found)}`);
});

step('the Map is an org chart: you beside the Orchestrator on top, the members in a row under it, joined by straight solid routes', async () => {
  const map = await app.eval(t => {
    const middle = (/** @type {Element} */ el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; };
    const cards = t.$$('.team-page .tm-node').map(card => ({ you: card.classList.contains('you'), member: card.dataset.member ?? null, ...middle(card) }));
    const lines = t.$$('.team-page .tm-routes line').map(line => ({
      kind: line.getAttribute('class'), straight: line.getAttribute('x1') === line.getAttribute('x2') || line.getAttribute('y1') === line.getAttribute('y2'),
      dashes: line.ownerDocument.defaultView.getComputedStyle(line).strokeDasharray }));
    return { cards, lines };
  });
  const run = await theRun();
  const you = map.cards.find(card => card.you);
  const top = map.cards.filter(card => card.y === you.y);
  const row = map.cards.filter(card => card.y > you.y);
  assert.equal(top.length, 2, `you and the Orchestrator share the top line: ${JSON.stringify(map.cards)}`);
  assert.ok(you.x < top.find(card => !card.you).x, 'you are to the left of the Orchestrator');
  assert.equal(row.length, run.members.length - 1, 'everyone else is under them');
  assert.equal(new Set(row.map(card => card.y)).size, 1, `the members are in one row: ${JSON.stringify(row)}`);
  assert.ok(map.lines.length > row.length, 'a trunk and a drop to each member, and the line between you and the Orchestrator');
  assert.ok(map.lines.every(line => line.straight), `every route is straight: ${JSON.stringify(map.lines)}`);
  assert.ok(map.lines.every(line => line.dashes === 'none'), `the routes are solid: ${JSON.stringify(map.lines)}`);
  await app.screenshot('map');
});

step('a member\'s terminal has a bare title bar that can\'t be dragged, and a right-click in it only copies and selects', async () => {
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane .pane-header`);
  const bar = await app.eval(t => {
    const header = t.$('.team-page .tm-terms .pane .pane-header');
    const shown = (/** @type {string} */ part) => (header.querySelector(part)?.getClientRects().length ?? 0) > 0;
    return { tag: shown('.tag-btn'), aside: shown('.aside-btn'), menu: shown('.menu-btn'), draggable: header.draggable, name: shown('.pane-name') };
  });
  assert.deepEqual(bar, { tag: false, aside: false, menu: false, draggable: false, name: true });
  const menuRows = () => app.eval(t => t.$$('.menu-row').map(r => r.textContent.trim()));
  await app.eval(t => t.contextmenu('.team-page .tm-terms .pane .pane-header'));
  await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
  assert.deepEqual(await menuRows(), [], 'the title bar of a member has no menu');
  await app.eval(t => t.contextmenu('.team-page .tm-terms .pane .pane-body'));
  const rows = await until(menuRows, r => r.length > 0, 'a right-click in the terminal opened no menu');
  assert.equal(rows.length, 2, `more than Copy and Select all in a member's menu: ${rows}`);
  assert.ok(rows[0].startsWith('Copy') && rows[1].startsWith('Select all'), `${rows}`);
  await app.eval(async t => (await t.import('popups.js')).closeAll());
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane`, { gone: true });
});

step('a member\'s eye shows its terminal on the page and hides it; unfolded in the sidebar, the run lists its members', async () => {
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane`);
  const members = await memberTerminals();
  assert.deepEqual(members.filter(m => m.shown).map(m => m.member), ['orchestrator'], 'only the member whose eye was clicked shows');
  assert.ok(members.every(m => !m.inSidebar), `a member's terminal is a tab of a workspace: ${JSON.stringify(members)}`);
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane`, { gone: true });
  assert.equal(await count('#ws-list .run-member'), 0);
  await app.click('#ws-list .run-row [data-run-fold]');
  await app.waitFor('#ws-list .run-members .run-member', { text: 'Orchestrator' });
  await app.screenshot('members-in-sidebar');
});

step('Tab, Enter and Space work a member\'s card, which keeps the keyboard as the Map is drawn again', async () => {
  if (process.platform !== 'linux') return;
  const focused = () => app.eval(t => ({ card: t.$('.team-page button.tm-node:focus')?.dataset.member ?? null, pressed: t.$('.team-page button.tm-node:focus')?.getAttribute('aria-pressed') ?? null }));
  await app.eval(t => t.$('.team-page button.tm-node').focus());
  await app.press('Tab', 'shift+Tab');
  assert.deepEqual(await focused(), { card: 'orchestrator', pressed: 'false' });
  await app.press('Return');
  await app.waitFor(`${PAGE} .tm-terms .pane`);
  assert.deepEqual(await focused(), { card: 'orchestrator', pressed: 'true' });
  // Space held while the host sends the run anew (as HOST.teamRun does: another object, the same id): the mark on the
  // Map's routes goes with the redraw; the card and the terminals' place must not.
  await app.press('down:space');
  await app.eval(async t => {
    t.$('.team-page .tm-routes').setAttribute('data-stale', '');
    t.$('.team-page .tm-terms').keptSince = 'before';
    const { emit, EVENTS } = await t.import('store.js');
    const { teams } = await t.import('teamstate.js');
    const at = teams.runs.findIndex(r => r.members.some(m => m.shown));
    teams.runs[at] = structuredClone(teams.runs[at]);
    emit(EVENTS.teams, teams.runs[at]);
  });
  await app.waitFor(`${PAGE} .tm-routes[data-stale]`, { gone: true });
  assert.deepEqual(await focused(), { card: 'orchestrator', pressed: 'true' });
  assert.equal(await app.eval(t => t.$('.team-page .tm-terms').keptSince), 'before', 'the place of the terminals was made anew');
  await app.press('up:space');
  await app.waitFor(`${PAGE} .tm-terms .pane`, { gone: true });
  assert.deepEqual(await focused(), { card: 'orchestrator', pressed: 'false' });
});

step('Enter and Space fold and open Tasks and Activity', async () => {
  if (process.platform !== 'linux') return;
  for (const head of ['.tm-tasks-head', '.tm-act-head']) {
    const open = () => app.eval((t, s) => t.$(s).getAttribute('aria-expanded'), `.team-page ${head}`);
    const was = await open();
    await app.eval((t, s) => t.$(s).focus(), `.team-page ${head}`);
    for (const key of ['Return', 'space']) {
      const before = await open();
      await app.press(key);
      await until(open, now => now !== before, `${key} did not work ${head}`);
    }
    assert.equal(await open(), was);
  }
});

step('shrunk to a height with room for every least, a terminal beside a tall Activity keeps its own', async () => {
  const head = `${PAGE} .tm-act-head`;
  const wasOpen = await app.eval((t, s) => t.$(s).getAttribute('aria-expanded') === 'true', head);
  if (!wasOpen) await app.click(head);
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane`);
  const sizes = () => app.eval(t => ({ terms: t.$('.team-page .tm-terms').offsetHeight, activity: t.$('.team-page .tm-activity').offsetHeight }));
  await app.eval(async t => {
    (await t.import('store.js')).state.teamSizes.activity = 600;
    Object.assign(t.$('.team-page .tm-main').style, { flex: 'none', height: '650px' });
  });
  // The page's observer fits it a frame later: until then Activity is at its usual height, not the saved one's fit.
  const fitted = () => app.eval(t => t.$('.team-page .tm-activity').classList.contains('sized'));
  await until(fitted, sized => sized, 'Activity was not fitted');
  assert.ok((await sizes()).terms >= 120, `the terminal is under its least: ${JSON.stringify(await sizes())}`);
  await app.eval(async t => {
    delete (await t.import('store.js')).state.teamSizes.activity;
    Object.assign(t.$('.team-page .tm-main').style, { flex: '', height: '' });
  });
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane`, { gone: true });
  if (!wasOpen) await app.click(head);
});

step('on the Line near its least height, a tall Activity does not push the page past its room', async () => {
  const head = `${PAGE} .tm-act-head`;
  const wasOpen = await app.eval((t, s) => t.$(s).getAttribute('aria-expanded') === 'true', head);
  if (!wasOpen) await app.click(head);
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane`);
  await app.click(`${PAGE} [data-tm="line"]`);
  await app.eval(async t => {
    (await t.import('store.js')).state.teamSizes.activity = 600;
    // Without the goal row the Line's card keeps more than the Map's least.
    t.$('.team-page .tm-goal').replaceChildren();
    Object.assign(t.$('.team-page .tm-main').style, { flex: 'none', height: '480px' });
  });
  const page = () => app.eval(t => {
    const main = t.$('.team-page .tm-main');
    return { sized: t.$('.team-page .tm-activity').classList.contains('sized'), over: main.scrollHeight - main.clientHeight };
  });
  await until(page, now => now.sized && now.over <= 0, 'the Line page is past its room');
  await app.eval(async t => {
    delete (await t.import('store.js')).state.teamSizes.activity;
    Object.assign(t.$('.team-page .tm-main').style, { flex: '', height: '' });
  });
  await app.click(`${PAGE} [data-tm="map"]`);
  await app.click(`${PAGE} .tm-canvas [data-tm="show"]`);
  await app.waitFor(`${PAGE} .tm-terms .pane`, { gone: true });
  if (!wasOpen) await app.click(head);
});

step('Tasks keeps its scroll and its heading the keyboard as the run is drawn again', async () => {
  const kept = await app.eval(async t => {
    const { emit, EVENTS } = await t.import('store.js');
    const { teams } = await t.import('teamstate.js');
    const was = teams.runs.at(-1);
    const send = (/** @type {object} */ run) => { teams.runs[teams.runs.length - 1] = run; emit(EVENTS.teams, run); };
    const many = Array.from({ length: 30 }, (_, i) => ({ ...was.tasks[0], number: i + 1 }));
    send({ ...was, tasks: many });
    const head = t.$('.team-page .tm-tasks-head'), list = t.$('.team-page .tm-tlist');
    head.focus();
    list.scrollTop = 100;
    const before = list.scrollTop;
    send({ ...was, tasks: many.map(task => ({ ...task, title: 'Drawn again' })) });
    const result = {
      before, after: list.scrollTop, list: t.$('.team-page .tm-tlist') === list,
      focus: head.ownerDocument.activeElement === head, drawn: list.textContent.includes('Drawn again'),
    };
    send(was);
    return result;
  });
  assert.ok(kept.before > 0, `the list does not scroll: ${JSON.stringify(kept)}`);
  assert.deepEqual(kept, { before: kept.before, after: kept.before, list: true, focus: true, drawn: true });
});

step('the members\' line in the sidebar goes with the Tree lines switch, as a workspace\'s does', async () => {
  /** Turns Tree lines on or off and says whether the members' line shows. @param {boolean} on */
  const lineWith = on => app.eval(async (t, on) => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.interface, { treeLines: on });
    await new Promise(r => setTimeout(r, 150));
    const members = t.$('#ws-list .run-members');
    return members.ownerDocument.defaultView.getComputedStyle(members).borderLeftColor !== 'rgba(0, 0, 0, 0)';
  }, on);
  assert.equal(await lineWith(false), false, 'with Tree lines off the members still have a line');
  assert.equal(await lineWith(true), true, 'with Tree lines on the members have no line');
  await lineWith(false);
});

step('Accept in the notification center puts the task in the team branch', async () => {
  await press('Accept', INBOX);
  await untilRun(r => r.tasks[0] === 'landed', 'task 1 was not accepted');
});

step('in a window of its own the page shows what waits on you, and Accept there accepts it', async () => {
  await app.click(`${PAGE} [data-tm="ownWindow"]`);
  const away = () => app.eval(async (t, key) => (await t.import('windows.js')).isDetached(key), OWN_WINDOW);
  await until(away, is => is === true, 'the page did not go out into its window');
  await until(() => app.eval(t => t.$('.team-page').ownerDocument.body.classList.contains('detached-window')), is => is === true, 'the page is not in its window');
  await until(area, a => !a.inFront && a.layer === 'visible', 'the terminals did not show again in the main window');
  await app.waitFor(`${PAGE} .tm-accept`, { text: 'Accept #2', ...WAIT });
  assert.equal(await count(`${PAGE} .tm-chip-needs, ${PAGE} [data-tm="ownWindow"]`), 0);
  await app.screenshot('own-window');
  await press('Accept #2');
  await untilRun(r => r.tasks[1] === 'landed', 'task 2 was not accepted');
  // Its bar is the window's title bar: drawn again as the run changes, it keeps the window's own buttons.
  assert.equal(await count(`${PAGE} .tm-top .window-controls [data-window="close"]`), 1, 'the window lost its Close');
  assert.equal(await count(`${PAGE} .tm-top ${RETURN}`), 1, 'the window lost its Return');
  // Return brings the page back into the main window, in front again, showing the run.
  await app.click(`${PAGE} ${RETURN}`);
  await until(area, a => a.page && a.inFront, 'the page did not come back');
  // Out again, its window's Close ends the page: the terminals stay in front here, and the run goes on.
  await app.click(`${PAGE} [data-tm="ownWindow"]`);
  await until(away, is => is === true, 'the page did not go out again');
  await app.waitFor(`${PAGE} .window-controls [data-window="close"]`);
  await app.click(`${PAGE} .window-controls [data-window="close"]`);
  await until(away, is => is === false, 'Close did not close the window');
  await until(area, a => !a.page && !a.inFront && a.layer === 'visible', 'the page came back after Close');
  assert.notEqual((await theRun()).state, 'done');
  await app.click('#ws-list .run-row[data-run]');
  await until(area, a => a.page && a.inFront, 'the run row did not open its page again');
});

step('Finish the run from its summary, then Close the run: its row goes, the team branch has both tasks, both To do tasks are done', async () => {
  const offers = (/** @type {string} */ label) => app.eval((t, label) => t.$$('.team-page button').some(b => b.textContent.trim() === label && !b.disabled), label);
  await until(() => offers('Finish the run'), shown => shown, 'the summary did not show');
  await app.screenshot('summary');
  await app.click(`${PAGE} input[name="tm-fin-changes"][value="keep"]`);
  await press('Finish the run');
  await until(() => offers('Close the run'), shown => shown, 'the run did not finish');
  // Close the run is offered after a finish that stopped part-way too.
  const steps = await app.eval(async t => (await t.import('teamstate.js')).teams.runs.at(-1).finish.steps.map(s => s.state));
  assert.ok(steps.length && steps.every(s => s === 'done'), `a step of Finish the run was not done: ${steps}`);
  const run = await theRun();
  await press('Close the run');
  await until(() => count('#ws-list .run-row'), n => n === 0, 'the finished run stayed in the sidebar');
  const log = git(repo, 'log', '--format=%s', run.teamBranch);
  assert.match(log, /Task 1 round 1/);
  assert.match(log, /Task 2 round 1/);
  assert.equal(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main', 'the repository stays on its branch');
  const todo = await app.eval(async (t, ids) => {
    const { findTask } = await t.import('todo.js');
    return ids.map(id => findTask(id)?.task);
  }, [run.todo.task, ...run.alsoTodo]);
  assert.deepEqual(todo.map(task => task.done), [true, true]);
  assert.match(todo[0].details, /\[x\] #1 Write task one\n\[x\] #2 Write task two/);
  assert.deepEqual(await memberTerminals(), []);
});

step('closing a workspace with a run at work asks first, and the run closes for now', async () => {
  const first = await activeWorkspace();
  // A second workspace, and a run started in it from its own + in the sidebar while the first one is in front.
  const second = await app.eval(async t => (await t.import('workspaces.js')).createWorkspace({ name: 'second' }).id);
  await app.waitFor(`#ws-list .ws-row[data-ws="${second}"]`);
  await app.click(`#ws-list .ws-row[data-ws="${first}"]`);
  await app.click(`#ws-list .ws-row[data-ws="${second}"] [data-new-in]`);
  await app.waitFor('#profile-menu .new-where', { text: 'second' });
  await app.click('#profile-menu [data-new="teamRun"]');
  await writeAGoal();
  await app.waitFor(`${PAGE} .tm-start h2`, { text: 'second' });
  await app.type(`${PAGE} .tm-goal-box`, 'One more file');
  await app.type(`${PAGE} [data-tm-field="folder"]`, repo);
  await press('Start');
  await untilRun(r => r.workspace === second && r.state !== 'done', 'the run did not start in the second workspace');
  await app.waitFor(`#ws-list .ws-item[data-ws="${second}"] .run-row[data-run]`);
  await app.eval(async (t, id) => {
    const { state } = await t.import('store.js');
    (await t.import('workspaceclose.js')).askCloseWorkspace(state.workspaces.find(w => w.id === id));
  }, second);
  await app.waitFor('.dialog-sub', { text: 'is still working here' });
  await app.screenshot('close-workspace');
  await app.click('.dialog-actions [data-ok]');
  const run = await untilRun(r => r.state === 'closed', 'the run did not close for now');
  // Its workspace gone, the run is listed in the first one, to resume there.
  await untilRun(r => r.workspace === first, 'the run was not taken into the workspace left');
  await app.waitFor(`#ws-list .ws-item[data-ws="${first}"] .run-row[data-run="${run.id}"]`);
});

step('the row of a run has a menu of its own on right-click: Delete run asks, then the run is gone', async () => {
  const run = await theRun();
  await app.eval((t, id) => t.contextmenu(`#ws-list .run-row[data-run="${id}"]`), run.id);
  await app.waitFor('.menu-row');
  const rows = await app.eval(t => t.$$('.menu-row').map(r => r.textContent.trim()));
  assert.deepEqual(rows, ['Open run', 'Resume', 'Delete run'], 'the menu of the run, not of its workspace');
  await app.eval(t => t.$$('.menu-row').find(r => r.textContent.trim() === 'Delete run').click());
  await app.waitFor('.dialog-actions [data-ok]');
  await app.click('.dialog-actions [data-ok]');
  await until(() => app.eval(async (t, id) => (await t.import('teamstate.js')).teams.runs.some(r => r.id === id), run.id), has => has === false, 'the run was not deleted');
  await until(() => count(`#ws-list .run-row[data-run="${run.id}"]`), n => n === 0, 'the deleted run stayed in the sidebar');
  assert.deepEqual(await memberTerminals(), []);
});
