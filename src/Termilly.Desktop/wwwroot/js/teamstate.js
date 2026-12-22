// @ts-check
// Agent teams as the host keeps them (Teams/TeamEngine.cs): the teams, the runs, and asking the host to start a run or
// do something in one. The page only shows them; every rule is the host's.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, on, emit, newId, EVENTS } from './store.js';
import { RUN_STATE, TEAM_ACTION, TEAM_INBOX, TEAM_ROLE } from './constants.js';
import { runHolding, runHoldingTask } from './todolock.js';

/**
 * @typedef {{ files: number, added: number, removed: number }} ChangeCount
 * @typedef {{ path: string, added: number, removed: number }} TaskFile
 * @typedef {{ from: string, commits: number, total: ChangeCount, files: TaskFile[] }} TaskWork
 * @typedef {{ number: number, says: string }} TaskNote
 * @typedef {{ met: boolean, text: string, tasks: TaskNote[], noticed: string[], total: ChangeCount | null,
 *   merge: { ok: boolean, why: string, files?: string[] | null } | null, at: string }} RunSummary
 * @typedef {{ before: string, commit: string | null, checking: boolean, checkFailed: string | null }} RunResolve
 * @typedef {{ changes: string, removeWorktrees: boolean, deleteBranches: boolean, tickTodo: boolean, saveSummary: boolean }} FinishChoice
 * @typedef {{ kind: string, state: string, text: string, detail: string }} FinishStep
 * @typedef {{ steps: FinishStep[], ended: boolean, undone: boolean, mergeCommit: string | null, pullRequestUrl?: string | null }} RunFinish
 * @typedef {{ role: string, agent: string, model: string, starts: string, instructions?: string | null, defaultVersion?: number | null,
 *   specialist?: Specialist | null, effort?: string, member?: string | null }} TeamMemberSpec member: the saved member it is (only starts is the team's)
 * @typedef {{ id: string, name: string, role: string, agent: string, model: string, effort: string, starts: string, instructions?: string | null,
 *   defaultVersion?: number | null, specialist?: Specialist | null }} TeamMember saved once (Settings › Teams › Team members), picked by teams and Implement
 * @typedef {{ name: string, when?: string, files?: string[] | null, importedFrom?: string | null, everyTask?: boolean }} Specialist everyTask: it reviews every task, planned or not
 * @typedef {{ oneIsEnough?: boolean, atEnd?: boolean, mostRounds?: number }} ReviewRules
 * @typedef {{ title: string, details?: string, who?: string | null }} PlannedStep who: the specialist that does it
 * @typedef {{ row: number, field: string }} SpecialistRefusal
 * @typedef {{ version: number, release: string, text: string }} RoleDefault
 * @typedef {{ role: string, current: RoleDefault, earlier: RoleDefault[], termilly: string }} RoleTexts
 * @typedef {{ plan: boolean, land: boolean, goal: boolean }} TeamAsks
 * @typedef {{ id: string, name: string, members: TeamMemberSpec[], asks: TeamAsks, buildersAtOnce: number, costLimit: number,
 *   sleepAfterMinutes: number, builtIn?: boolean, houseRules?: string, reviews?: ReviewRules | null }} TeamDefinition
 * @typedef {{ tasks: number[], files: string[], written: string[], choice: string | null, settled: boolean }} SharedFiles
 * @typedef {{ question: string, choices: string[], recommended: string, answer: string | null }} PlanQuestion
 * @typedef {{ number: number, title: string, details: string, doneWhen?: string, files?: string[], role: string, after: number[], state: string, member: string | null,
 *   folder: string | null, branch: string | null, commit: string | null, summary: string | null, findings: string | null,
 *   answers: string[], rounds: number, changes?: ChangeCount | null, reviewRounds?: number, builtBy?: string | null, who?: string | null, work?: TaskWork | null,
 *   acceptedByItself?: boolean, notByItself?: string | null, brokeCheck?: boolean, merge?: { before: string, commit: string } | null }} RunTask
 * @typedef {{ id: string, role: string, agent: string, model: string, name: string, pane: string | null, session: string | null,
 *   task: number | null, state: string, doing: string, shown: boolean, cost: number, specialist?: boolean }} RunMember
 * @typedef {{ id: string, kind: string, task: number | null, from: string, text: string, choices: string[], recommended: string | null,
 *   at: string, forYou: boolean, answer: string | null }} InboxItem
 * @typedef {{ from: string, to: string, kind: string, text: string, at: string, task?: number | null }} TeamMessage
 * @typedef {{ state: string, said: string, choice: string | null }} RunStartCheck
 * @typedef {{ agent: string, window: string, until: string }} RunLimit
 * @typedef {{ id: string, teamId: string, team: TeamDefinition, goal: string, name: string, folder: string, baseBranch: string,
 *   teamBranch: string, landingFolder: string, check: string, state: string, showTerminals: boolean, tasks: RunTask[], members: RunMember[],
 *   inbox: InboxItem[], messages: TeamMessage[], planNote: string, planLeftOut?: string[], planQuestions?: PlanQuestion[], planShared?: SharedFiles[], cost: number, started: string,
 *   todo: { task: string, owner: string | null } | null, title?: string, asked?: string, files?: string[], alsoTodo: string[], workspace: string | null, checkedAt?: string | null,
 *   startCheck?: RunStartCheck | null, limits?: RunLimit[], goalLine?: string, planShort?: string, autoAccept?: boolean, accepted?: number[],
 *   summary?: RunSummary | null, finish?: RunFinish | null, resolve?: RunResolve | null, allowEverything?: boolean }} TeamRun
 */

/** What the page knows of teams: filled from the host at the start, then kept up as runs change. */
export const teams = {
  /** @type {TeamDefinition[]} */ list: [],
  /** @type {TeamRun[]} */ runs: [],
  /** Per role: our default instructions and Termilly's part of the brief (Teams/TeamDefaults.cs). @type {RoleTexts[]} */ roles: [],
  /** The team members, saved once (Teams/TeamMembers.cs). @type {TeamMember[]} */ members: [],
  loaded: false,
};

/** Runs that can still need you or do something: not done. */
export const liveRuns = () => teams.runs.filter(r => r.state !== RUN_STATE.done);

/** The run that isn't done yet and took this To do task, which locks it (js/todolock.js); or null. @param {string} taskId */
export const teamRunOn = taskId => runHolding(teams.runs, taskId);

/** The run that locks this To do task, as teamRunOn, but a done task is free (js/todolock.js). @param {{ id: string, done?: boolean }} task */
export const teamRunHolding = task => runHoldingTask(teams.runs, task);

/** @param {string} id */
export const runById = id => teams.runs.find(r => r.id === id) ?? null;

/**
 * Whether a member's terminal runs every command without asking: its run allows everything and isn't over (OVER: the
 * host refuses Allow everything for those too, TeamEngine.SetAllowEverything), and it isn't
 * the Reviewer, who stays read-only.
 * @param {{ run: string, member: string } | null | undefined} team the terminal's team part
 */
export function memberAllowsEverything(team) {
  const run = team ? runById(team.run) : null;
  if (!run?.allowEverything || OVER.has(run.state)) return false;
  const member = run.members.find(m => m.id === team?.member);
  return !!member && member.role !== TEAM_ROLE.reviewer;
}

/** A title that ends in its own stop: no colon after it. */
const ENDS_IN_STOP = /[.:?!]$/;

/**
 * A To do task as a run's goal: its title and a colon, then its description on the next line. Shown on one line it
 * reads "Title: description"; the title keeps its own line because the host names the run (and its branch) from it.
 * @param {{ text: string, details?: string }} task
 * @param {string} [files] where its files are, in words (js/todofiles.js)
 */
export function goalOfTask(task, files = '') {
  const title = task.text.trim();
  const details = [task.details?.trim(), files.trim()].filter(Boolean).join('\n');
  if (!details) return title;
  return `${title}${ENDS_IN_STOP.test(title) ? '' : ':'}\n${details}`;
}

/**
 * Plans approved here that the host hasn't answered yet, by item: it starts the first tasks (their worktrees and
 * terminals) before it sends the run again, and meanwhile the plan would still wait on you everywhere.
 * @type {Set<string>}
 */
const approving = new Set();

/**
 * Tasks you accepted here that the host hasn't answered yet, by item, with that answer: their Accept buttons spin
 * meanwhile, wherever they are, and a second click asks nothing more.
 * @type {Map<string, Promise<string | null>>}
 */
const accepting = new Map();

/** Whether you accepted this ask's task and the host is still at it. @param {string} item */
export const isAccepting = item => accepting.has(item);

/**
 * Whether an ask has its answer. Remind it answers with no words, so an empty answer counts: only none (null) is open.
 * @param {InboxItem} i
 */
export const isAnswered = i => i.answer != null;

/** Whether a run's ask is still open for you. @param {InboxItem} i */
const openForYou = i => i.forYou && !isAnswered(i) && !approving.has(i.id);

/**
 * What waits on you in a run: what blocks it. A goal that looks done isn't among them: the run's work is done and only
 * Finish the run is left, so it shows as done (goalAsk), not as something that needs you.
 * @param {TeamRun} run
 */
export const asksOf = run => run.inbox.filter(i => openForYou(i) && i.kind !== TEAM_INBOX.goal);

/** The run's goal that looks done, while the run isn't finished yet. @param {TeamRun} run */
export const goalAsk = run => run.inbox.find(i => openForYou(i) && i.kind === TEAM_INBOX.goal) ?? null;

/** The states of a run you finished or closed for good. */
const OVER = new Set(/** @type {string[]} */ ([RUN_STATE.finished, RUN_STATE.done]));

/** Whether you finished the run or closed it for good. @param {TeamRun} run */
export const runIsOver = run => OVER.has(run.state);

/** Whether a run's work is done: its goal looks met (Show the summary is in Done), or you finished it. @param {TeamRun} run */
export const runIsDone = run => !!goalAsk(run) || OVER.has(run.state);

/** What's open for you across runs (the notification center's Teams tab). */
export const needsYou = () => liveRuns().flatMap(run => asksOf(run).map(item => ({ run, item })));

/** The plan waiting for your OK in a run, if it does: the one thing shown on the run's page as well. @param {TeamRun} run */
export const planAsk = run => asksOf(run).find(i => i.kind === TEAM_INBOX.plan) ?? null;

/**
 * The workspace a run is listed in: the one it was started in; for a run an agent started, the workspace of the
 * terminal that asked; when that's gone, the first one.
 * @param {TeamRun} run
 * @returns {Workspace | null}
 */
export function workspaceOfRun(run) {
  const own = (/** @type {string | null | undefined} */ id) => (id ? state.workspaces.find(w => w.id === id) ?? null : null);
  const asker = run.todo?.owner ? state.tabs.get(run.todo.owner) : null;
  return own(run.workspace) ?? own(run.todo?.owner) ?? own(asker?.wsId) ?? state.workspaces[0] ?? null;
}

/** A workspace's runs that aren't done, as the sidebar lists them under it. @param {Workspace} ws */
export const runsOf = ws => liveRuns().filter(run => workspaceOfRun(run) === ws);

/**
 * Tells the host where a run is listed, when that isn't the workspace it has (an agent started it, or its workspace is
 * gone), so it stays there.
 * @param {TeamRun} run
 */
function keepWorkspace(run) {
  const ws = workspaceOfRun(run);
  if (!ws || ws.id === run.workspace || run.state === RUN_STATE.done || moving.get(run.id) === ws.id) return;
  moving.set(run.id, ws.id);
  // The host's answer is the run with its workspace; one that fails is asked again when something next changes.
  teamAction(run.id, TEAM_ACTION.moveTo, { text: ws.id }).catch(() => {}).finally(() => moving.delete(run.id));
}

/** Runs being moved, and where to: the same move isn't asked twice while the host hasn't answered. @type {Map<string, string>} */
const moving = new Map();

/** Asks the host for the teams and runs (once; after that they come as they change). */
export function loadTeams() {
  if (teams.loaded) return;
  send(PAGE.teamsLoad, {});
}

// A run's workspace was closed: the run is listed in another from now on.
on(EVENTS.workspaces, () => { if (teams.loaded) teams.runs.forEach(keepWorkspace); });

onHost(HOST.teamsState, m => {
  teams.list = /** @type {TeamDefinition[]} */ (m.teams);
  teams.runs = /** @type {TeamRun[]} */ (m.runs);
  teams.roles = /** @type {RoleTexts[]} */ (m.roles);
  teams.members = /** @type {TeamMember[]} */ (m.members ?? []);
  teams.loaded = true;
  teams.runs.forEach(keepWorkspace);
  emit(EVENTS.teams);
});

onHost(HOST.teamRun, m => {
  const run = /** @type {TeamRun} */ (m.run);
  const at = teams.runs.findIndex(r => r.id === run.id);
  if (at < 0) teams.runs.push(run);
  else teams.runs[at] = run;
  keepWorkspace(run);
  emit(EVENTS.teams, run);
});

/** What ids made here for teams start with (requests, a run's workspaces, a new team). */
export const TEAM_ID = 'team';

/** A request the host refused: why, and for a team's specialist, where. */
export class Refused extends Error {
  /** @param {string} why @param {SpecialistRefusal | null} [at] */
  constructor(why, at = null) {
    super(why);
    this.at = at;
  }
}

/** Requests waiting for the host's answer, by id. @type {Map<string, (error: string | null, run?: string | null, at?: SpecialistRefusal | null) => void>} */
const waiting = new Map();

/**
 * Waits for the host's answer to a request.
 * @param {(requestId: string) => void} ask
 * @returns {Promise<string | null>} the run's id for a start
 */
function request(ask) {
  const requestId = newId(TEAM_ID);
  return new Promise((resolve, reject) => {
    waiting.set(requestId, (error, run, at) => (error ? reject(new Refused(error, at)) : resolve(run ?? null)));
    ask(requestId);
  });
}

/** @param {{ requestId: string, error?: string | null, run?: string | null, refused?: SpecialistRefusal | null }} m */
function answered(m) {
  const done = waiting.get(m.requestId);
  waiting.delete(m.requestId);
  done?.(m.error ?? null, m.run, m.refused);
}
onHost(HOST.teamStarted, answered);
onHost(HOST.teamDone, answered);

/**
 * Starts a run; resolves with its id, or rejects with why not.
 * @param {{ teamId: string, goal: string, folder: string, workspace: string | null, baseBranch?: string, check?: string, keepCheck?: boolean, show?: boolean,
 *   todoTask?: string | null, todoOwner?: string | null, todoTitle?: string, alsoTasks?: string[], caption?: string,
 *   allowEverything?: boolean, allowEdits?: boolean, team?: TeamDefinition, plan?: PlannedStep[], branch?: string }} start team, plan and branch: this
 *   run's own team instead of a saved one, its subtasks already made, and its branch's name; alsoTasks: the other To do
 *   tasks picked for it; todoTitle: todoTask's title, shown word for word on the run's page; caption: what you called it, its name;
 *   check: left out where there's no field for it (the host takes the one typed for the repository); keepCheck: you typed or cleared it yourself
 */
export const startRun = start => request(requestId => send(PAGE.teamStart, { requestId, baseBranch: '', show: false, ...start }));

/**
 * Something you do in a run (TEAM_ACTION); resolves once done, or rejects with why not.
 * @param {string} run
 * @param {string} action
 * @param {{ task?: number, item?: string, text?: string, member?: string, shown?: boolean,
 *   finish?: FinishChoice, answers?: string[], shared?: number }} [fields] finish: for Finish the run, what you picked
 */
export function teamAction(run, action, fields = {}) {
  const { item } = fields;
  const already = item && action === TEAM_ACTION.land ? accepting.get(item) : undefined;
  if (already) return already;
  const sent = request(requestId => send(PAGE.teamAction, { requestId, run, action, ...fields }));
  if (!item || (action !== TEAM_ACTION.approve && action !== TEAM_ACTION.land)) return sent;
  if (action === TEAM_ACTION.land) accepting.set(item, sent);
  else approving.add(item);
  emit(EVENTS.teams);
  // Done, the run the host sent before its answer says so already; refused, the plan or the task waits on you again.
  const settle = () => {
    approving.delete(item);
    accepting.delete(item);
    emit(EVENTS.teams);
  };
  sent.then(settle, settle);
  return sent;
}

/** Adds or saves a team; resolves once it's written, or rejects with why not. @param {TeamDefinition} team */
export const saveTeam = team => request(requestId => send(PAGE.teamsSave, { requestId, team }));

/** Deletes a team; resolves once it's written, or rejects with why not. @param {string} id */
export const deleteTeam = id => request(requestId => send(PAGE.teamsDelete, { requestId, id }));

/** Adds or saves a team member; every team it's in has the change. @param {TeamMember} member */
export const saveMember = member => request(requestId => send(PAGE.membersSave, { requestId, member }));

/** Deletes a team member and takes it out of its teams. @param {string} id */
export const deleteMember = id => request(requestId => send(PAGE.membersDelete, { requestId, id }));

/** A saved member by id. @param {string | null | undefined} id */
export const memberById = id => teams.members.find(m => m.id === id);
