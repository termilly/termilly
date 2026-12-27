// @ts-check
// What To do does beyond its lists, for the panel (js/todopanel.js) and a phone (js/phonetodo.js) alike: the folder a list
// is in, whether that folder's repository is on GitHub, Implement, and keeping the issue made from a task.
// Implement runs with a plan (js/todoplan.js): the agent that does the work, the agents that review it (js/todoreview.js), and
// whether it's in a new terminal or silent. Each list keeps the plan it was last given to keep.
// Implement on an SSH host: the agent runs there, in the folder the terminal's shell is in. Termilly's MCP server isn't on
// the host, so it can't finish the task itself: when its turn ends (its hooks, through Termilly's integration on the host),
// the task goes to Review with its last reply. Nobody reviews there yet.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, on, emit, persist, lastFolderOf, wsById, isSsh, isRemote, isRemoteProfile, profileOf, defaultProfile, activityOf, installedAgents, unattendedAgents, runningAgent, ACTIVITY, EVENTS } from './store.js';
import { newTab } from './panes.js';
import { commandLine } from './quoting.js';
import { agentWords, agentVariables } from './teamagentwords.js';
import { resumeCommand } from './resume.js';
import { AGENT_COMMAND, readsToo } from './agentcli.js';
import { agentKind } from './agentkinds.js';
import { AGENT_STATE, PROFILE_ICON } from './constants.js';
import { keepBeforeAgent } from './gitsafety.js';
import { holdStart } from './terminals.js';
import { remoteGit } from './remotehost.js';
import { isWsl } from './filepaths.js';
import { ALLOW, KNOWN_AGENTS, RUN, STAGE, fitPlan } from './todoplan.js';
import { fitSetup, planOfSetup } from './implementsetup.js';
import { toldOf } from './todotold.js';
import { implementSilently, watchWork, workDone, oneMoreRound, sendBack } from './todoreview.js';
import { pathsFor, readsFor } from './todofiles.js';
import { alertReview } from './notify.js';
import { teamRunOn } from './teamstate.js';
import { LIST_KIND, findTask, setStatus, updateTask, workedIn } from './todo.js';
import { implementPrompt, remotePrompt, linkSub, statusOf, tickStep, TASK_STATUS } from './todolist.js';

/** @typedef {import('./todo.js').ListRef} ListRef */

export { AGENT_COMMAND };

/** The longest name Implement gives its terminal. */
const MAX_AGENT_NAME = 32;

/** Folders asked about, and whether their repository is on GitHub. */
/** @type {Map<string, boolean>} */
const onGitHub = new Map();

/** The agents installed here that can be started on a task. */
const implementers = () => installedAgents().filter(kind => KNOWN_AGENTS.includes(kind));

/** Whether an agent that can be started on a task is installed here. */
export const agentInstalled = () => implementers().length > 0;

/** @param {ListRef} ref */
const onServer_ = ref => {
  const tab = ref.kind === LIST_KIND.terminal ? state.tabs.get(ref.id) : null;
  return !!tab && isSsh(tab);
};

/**
 * The agents Implement can use for a list: those installed here; for a terminal on an SSH host, every one it can start, as
 * what's installed there isn't known.
 * @param {ListRef} ref
 */
export const agentsFor = ref => (onServer_(ref) ? [...KNOWN_AGENTS] : implementers());

/**
 * The agents that can review for a list: with more than one agent installed here, all of them (the card leaves out the one
 * doing the work). None with one agent, and none on an SSH host.
 * @param {ListRef} ref
 */
export function reviewersAt(ref) {
  const installed = unattendedAgents();
  return onServer_(ref) || installed.length < 2 ? [] : installed;
}

/** The agents Implement's window offers as reviewers: also one that does the work itself, with another model. @param {ListRef} ref */
export const crewAt = ref => (onServer_(ref) ? [] : unattendedAgents());

/** What a computer is called that a terminal reached by a command typed in it (ssh), not by its profile. */
const OTHER_COMPUTER = 'another computer';

/**
 * Where the agent in a terminal runs when that's not this computer, whose Termilly tools it then doesn't have; null for here
 * (WSL is here).
 * @param {Tab} tab
 */
export function serverOf(tab) {
  if (!isRemote(tab) || isWsl(tab)) return null;
  const profile = profileOf(tab);
  return profile && isRemoteProfile(profile) ? profile.name : OTHER_COMPUTER;
}

/** @param {ListRef} ref */
const planKey = ref => `${ref.kind}:${ref.id}`;

/**
 * The plan Implement starts a list's tasks with: the list's own, else the one for every list (Settings), fitted to the agents
 * there are.
 * @param {ListRef} ref
 */
export function planOf(ref) {
  const saved = planSavedFor(ref);
  const plan = fitPlan(saved, agentsFor(ref));
  const reviewers = reviewersAt(ref);
  const basic = { ...plan, reviewers: plan.reviewers.filter(kind => reviewers.includes(kind)) };
  const setup = /** @type {{ setup?: import('./implementsetup.js').Setup } | undefined} */ (saved)?.setup;
  return setup && !onServer_(ref) ? withSetup(basic, setup, ref) : basic;
}

/**
 * What a list starts with, as saved: its own, else the one for every list; undefined with neither.
 * @param {ListRef} ref
 */
export const planSavedFor = ref => state.todo.plans?.[planKey(ref)] ?? state.todo.plan;

/**
 * A plan with the models, reviewers and check its list's setup has (Implement's window). Not what becomes of the changes: this
 * is for work started without the window, in the checkout as it is.
 * @param {import('./todoplan.js').ImplementPlan} plan
 * @param {import('./implementsetup.js').Setup} setup
 * @param {ListRef} ref
 */
function withSetup(plan, setup, ref) {
  const full = planOfSetup(fitSetup(setup, { agents: agentsFor(ref), reviewers: crewAt(ref) }));
  return full.by === plan.by ? { ...full, finish: undefined, base: undefined } : plan;
}

/**
 * Keeps a plan as a list's own, from now on.
 * @param {ListRef} ref
 * @param {NonNullable<typeof state.todo.plans>[string]} plan
 */
export function keepPlan(ref, plan) {
  state.todo.plans = { ...state.todo.plans, [planKey(ref)]: plan };
  persist();
}

/**
 * Whether Implement's agent is at work on a task right now, so its mark spins: out of sight, unless it waits on the user's
 * Allow; in a terminal, while Claude Code works there (its hooks say so, or progress it reports), not while it waits.
 * @param {TodoTask} task
 */
export function agentWorking(task) {
  if (statusOf(task) !== TASK_STATUS.progress) return false;
  if (task.run) return !task.ask;
  const tab = task.terminal ? state.tabs.get(task.terminal) : null;
  if (!tab) return false;
  if (tab.agent) return tab.agent.state === AGENT_STATE.working;
  const kind = activityOf(tab)?.kind;
  return kind === ACTIVITY.spin || kind === ACTIVITY.percent;
}

/**
 * The folder of a list on this computer: where its terminal or workspace is. A terminal on a server has none.
 * @param {ListRef} ref
 * @returns {string | null}
 */
export function folderOfList(ref) {
  if (ref.kind === LIST_KIND.terminal) {
    const tab = state.tabs.get(ref.id);
    return tab && !isSsh(tab) ? lastFolderOf(tab) ?? wsById(tab.wsId)?.cwd ?? null : null;
  }
  return ref.kind === LIST_KIND.workspace ? wsById(ref.id)?.cwd ?? null : null;
}

/**
 * Where Implement runs a list's tasks.
 * @typedef {{ folder: string, profile: SessionProfile, server: string | null }} ImplementPlace server: the SSH host's name, or
 *   null for this computer
 */

/**
 * Where Implement runs a list's tasks: here, in the list's folder, when an agent is installed here; for a terminal on an SSH
 * host, on that host, in the folder its shell is in. Null when it can't run: no folder known (on a host, Termilly's integration
 * there reports it), or no agent here.
 * @param {ListRef} ref
 * @returns {ImplementPlace | null}
 */
export function implementPlace(ref) {
  const tab = ref.kind === LIST_KIND.terminal ? state.tabs.get(ref.id) : null;
  if (tab && isSsh(tab)) {
    const folder = lastFolderOf(tab);
    const profile = profileOf(tab);
    return folder && profile ? { folder, profile, server: profile.name } : null;
  }
  const folder = folderOfList(ref);
  return folder ? implementPlaceIn(ref, folder) : null;
}

/**
 * Where Implement runs a list's task in a folder on this computer known from elsewhere (a repository the Git window
 * shows, a worktree made for the task), whatever folder the list has, or none: its terminal's profile (else the
 * default one), when an agent is installed here. Null for a list on an SSH host, whose folders aren't this
 * computer's.
 * @param {ListRef} ref
 * @param {string} folder
 * @returns {ImplementPlace | null}
 */
export function implementPlaceIn(ref, folder) {
  const tab = ref.kind === LIST_KIND.terminal ? state.tabs.get(ref.id) : null;
  if (tab && isSsh(tab)) return null;
  const profile = state.profiles.find(p => p.id === (tab?.profile ?? defaultProfile()));
  return profile && agentInstalled() ? { folder, profile, server: null } : null;
}

/**
 * Why Implement can't run a list's tasks, for its button's tooltip; '' when it can.
 * @param {ListRef} ref
 */
export function cantImplement(ref) {
  if (implementPlace(ref)) return '';
  const tab = ref.kind === LIST_KIND.terminal ? state.tabs.get(ref.id) : null;
  return tab && isSsh(tab) ? `Implement needs the folder this terminal is in on ${profileOf(tab)?.name ?? 'the server'}: set Termilly up there` : 'Implement needs a folder on this computer';
}

/** What Implement says on a task an agent already has: it's In progress until the agent finishes or it's taken off. */
export const ALREADY_IMPLEMENTING = 'An agent is already on this task. Wait for it to finish, or set the task back to Open';

/** Whether a task is being started, or a team works on a step of it (js/implementjobs.js). @type {(taskId: string) => boolean} */
let isHeld = () => false;
/** @param {(taskId: string) => boolean} held */
export function onHeld(held) {
  isHeld = held;
}

/**
 * Whether Implement has started on a task, so it can't start again: the task is In progress, or its start is under way.
 * @param {TodoTask} task
 */
export const implementing = task => statusOf(task) === TASK_STATUS.progress || isHeld(task.id);

/** Whether a list's To do shows Implement: an agent is installed here, or the list's terminal is on an SSH host. @param {ListRef} ref */
export function offersImplement(ref) {
  const tab = ref.kind === LIST_KIND.terminal ? state.tabs.get(ref.id) : null;
  return agentInstalled() || (!!tab && isSsh(tab));
}

/**
 * Review's Git changes: the terminal the work was done in, when it's still open, and the repository its server reported.
 * A folder on an SSH host is only reached through its terminal, once Termilly there says which repository it's in.
 * @param {TodoTask} task
 */
function changesPlace(task) {
  const where = task.workedIn;
  const tab = where?.terminal ? state.tabs.get(where.terminal) ?? null : null;
  const remote = where?.server ? remoteGit(tab) : null;
  return { where, tab, remote, shown: !!where && (!where.server || !!remote) };
}

/** Whether Review offers Git changes for a task. @param {TodoTask} task */
export const offersChanges = task => changesPlace(task).shown;

/**
 * Opens the Git window on what Implement changed: the files its agent edited in its terminal when they were tracked, else
 * the folder's changes (a run out of sight has no terminal); on an SSH host, the host repository's changes, as edits
 * there aren't tracked here.
 * @param {TodoTask} task
 */
export function showChanges(task) {
  const { where, tab, remote, shown } = changesPlace(task);
  if (!where || !shown) return;
  if (remote && tab) emit(EVENTS.openGit, { folder: remote.root, remote: tab.id });
  else if (tab?.changes?.length) emit(EVENTS.openAgentChanges, { tab });
  else emit(EVENTS.openGit, { folder: where.folder });
}

/**
 * Whether an issue can be made in a folder, as far as is known.
 * @param {string} folder
 */
export const isOnGitHub = folder => !!onGitHub.get(folder);

/**
 * Asks once whether a folder's repository is on GitHub. To do's event says when it is.
 * @param {string} folder
 */
export function checkRepo(folder) {
  if (onGitHub.has(folder)) return;
  onGitHub.set(folder, false);
  send(PAGE.todoRepoCheck, { folder });
}

onHost(HOST.todoRepoChecked, m => {
  if (!m.folder || !m.onGitHub) return;
  onGitHub.set(m.folder, true);
  emit(EVENTS.todo);
});

/**
 * Starts a plan's agent in a new terminal, in the list's folder, on a task or one of its sub-items.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {import('./todolist.js').DetailLine} [sub]
 * @param {import('./todoplan.js').ImplementPlan} [plan] the list's, when not given
 * @param {ImplementPlace | null} [place] the list's, when not given; another folder for work in a worktree
 * @returns {Tab | null} its terminal, or null when it can't start here
 */
export function implementTask(ref, task, sub, plan = planOf(ref), place = implementPlace(ref)) {
  if (!place) return null;
  const tab = ref.kind === LIST_KIND.terminal ? state.tabs.get(ref.id) : null;
  const wsId = tab?.wsId ?? ref.id;
  const name = (sub?.text ?? task.text).slice(0, MAX_AGENT_NAME).trimEnd();
  const { folder, profile } = place;
  const { task: told, more } = toldOf(task, plan, sub);
  /** @param {string} prompt */
  const asked = prompt => ({ agent: plan.by, model: plan.model ?? '', effort: plan.effort ?? '', readOnly: false, resume: null, prompt, allowEdits: plan.allow === ALLOW.edits, allowEverything: plan.allow === ALLOW.all });
  /** @type {Tab} */
  let agent;
  if (place.server) {
    // Typed at the host's first prompt: to the folder, then Claude Code, only once it's there.
    const start = commandLine(agentWords(asked(remotePrompt(told, sub, more))), PROFILE_ICON.ssh);
    const there = resumeCommand(folder, null);
    agent = newTab({ wsId, profile: profile.id, name, briefed: true, command: there ? `${there} && ${start}` : start });
    onServer.set(agent.id, { taskId: task.id, line: sub?.at, step: sub?.text, server: place.server });
  } else {
    const start = asked(implementPrompt(told, sub, pathsFor(told, place), more));
    const words = [...agentWords(start), ...readsToo(plan.by, readsFor(told, place))];
    const variables = agentVariables(start);
    agent = newTab({ wsId, profile: profile.id, cwd: folder, name, briefed: true, command: commandLine(words, profile.shellIcon ?? profile.icon), ...(Object.keys(variables).length ? { env: variables } : {}) });
  }
  watchWork(task, plan, place, { line: sub?.at, step: sub?.text, terminal: agent.id });
  setStatus(ref, task.id, TASK_STATUS.progress, { terminal: agent.id, plan, stage: { what: STAGE.working, round: 0 }, workedIn: workedIn(place, agent.id) });
  return agent;
}

/** Tasks whose silent run waits for its snapshot, each with its own start: not started twice meanwhile. @type {Map<string, symbol>} */
const startingSilently = new Map();
/** Calls off a silent start that hasn't begun its run yet. @param {string} taskId */
export const callOff = taskId => startingSilently.delete(taskId);

/**
 * Implement: a plan's agent starts on a task, or one of its sub-items, in a new terminal or silently.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {import('./todolist.js').DetailLine | undefined} sub
 * @param {import('./todoplan.js').ImplementPlan} [plan] the list's, when not given
 * @param {ImplementPlace | null} [place] the list's, when not given; another folder for work in a worktree
 * @returns {{ started: boolean, tab: Tab | null }} tab: its terminal, when it has one
 */
export function implement(ref, task, sub, plan = planOf(ref), place = implementPlace(ref)) {
  // A task a team run holds is the run's (js/todolock.js), whoever asks.
  if (!place || implementing(task) || startingSilently.has(task.id) || teamRunOn(task.id)) return { started: false, tab: null };
  // What's uncommitted there is kept first (the Git window's Local history), so whatever the agent does to it can be
  // undone: the agent starts once it's kept. On a server there's nothing kept here.
  const kept = place.server ? null : keepBeforeAgent(place.folder);
  if (plan.run === RUN.silent) {
    if (!kept) implementSilently(ref, task, sub, plan, place);
    else {
      const start = Symbol(task.id);
      startingSilently.set(task.id, start);
      kept.then(() => {
        // It was called off, or a team run took the task, while its folder was kept.
        if (startingSilently.get(task.id) !== start) return;
        startingSilently.delete(task.id);
        if (teamRunOn(task.id)) return;
        implementSilently(ref, task, sub, plan, place);
      });
    }
    return { started: true, tab: null };
  }
  const tab = implementTask(ref, task, sub, plan, place);
  if (tab && kept) holdStart(tab, kept);
  return { started: !!tab, tab };
}

/**
 * One more round for a task in Review whose reviewers didn't agree (js/todoreview.js).
 * @param {ListRef} ref
 * @param {TodoTask} task
 */
export function anotherRound(ref, task) {
  const place = workPlace(ref, task);
  return !!place && !teamRunOn(task.id) && oneMoreRound(ref, task, place);
}

/**
 * Where more work on a task goes on: in the folder it was done in (a worktree made for it, say), not wherever the list is now.
 * @param {ListRef} ref
 * @param {TodoTask} task
 */
function workPlace(ref, task) {
  const worked = task.workedIn;
  if (worked && !worked.server) return implementPlaceIn(ref, worked.folder);
  const own = implementPlace(ref);
  if (!worked || own?.server) return own;
  // Dropped on a server's agent from a list that's here: its work goes on there, never in this computer's folder.
  const tab = state.tabs.get(worked.terminal ?? '');
  const profile = tab ? profileOf(tab) : state.profiles[0];
  return profile ? { folder: worked.folder, profile, server: (tab && serverOf(tab)) ?? OTHER_COMPUTER } : null;
}

/** The terminal a task's work was done in, while it's open. @param {TodoTask} task */
export const workTerminal = task => state.tabs.get(task.review?.terminal ?? task.workedIn?.terminal ?? '');

/**
 * Sends a task in Review back to its agent, saying what's still wrong (js/todoreview.js). Its terminal can have another
 * session in it by now: then its own goes on out of sight.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {{ words: string, files: readonly string[] }} said
 * @returns {string} why it can't; '' when it's sent
 */
export function sendTaskBack(ref, task, said) {
  const place = workPlace(ref, task);
  if (!place) return cantImplement(ref);
  if (statusOf(task) !== TASK_STATUS.review || teamRunOn(task.id)) return 'It isn’t in Review any more';
  const tab = workTerminal(task);
  const session = task.review?.session;
  const terminal = tab && runningAgent(tab) && (!session || !tab.agent?.session || tab.agent.session === session) ? tab.id : null;
  // Nothing runs out of sight on a server.
  if (!terminal && place.server) return `Its agent isn’t running on ${place.server} any more. Set it back to Open and implement it again`;
  // Its turn's end there is how a server's agent says it's done.
  if (terminal && place.server) onServer.set(terminal, { taskId: task.id, server: place.server });
  sendBack(ref, task, { plan: task.plan ?? planOf(ref), place, terminal }, said);
  return '';
}

/**
 * Implement's terminals on SSH hosts: by terminal, its task, the step's line when it's on one, and the host. unstarted: the
 * agent hasn't taken the prompt yet, so a turn that ends is one before it.
 * @type {Map<string, { taskId: string, line?: number, step?: string, server: string, unstarted?: boolean }>}
 */
const onServer = new Map();

/**
 * Has a task go to Review when the agent in a terminal on an SSH host ends the turn its prompt, just sent, starts.
 * @param {string} terminal
 * @param {string} taskId
 * @param {string} server the host's name
 */
export const reviewAtTurnEnd = (terminal, taskId, server) => void onServer.set(terminal, { taskId, server, unstarted: true });

// Claude Code on a host ended its turn: its task, still In progress there, waits in Review with what it said last.
on(EVENTS.agent, /** @param {Tab} tab */ tab => {
  const run = onServer.get(tab.id);
  if (run?.unstarted) {
    if (tab.agent?.state === AGENT_STATE.working) run.unstarted = false;
    return;
  }
  if (!run || tab.agent?.state !== AGENT_STATE.done) return;
  onServer.delete(tab.id);
  const found = findTask(run.taskId);
  if (!found || found.task.terminal !== tab.id || statusOf(found.task) !== TASK_STATUS.progress) return;
  const summary = (tab.agent.message ?? '').trim();
  const by = `${agentKind(runningAgent(tab) ?? found.task.plan?.by).program} on ${run.server}`;
  if (run.line !== undefined) updateTask(found.ref, found.task.id, { details: tickStep(found.task.details, run.line, run.step) });
  if (workDone(found.task, summary, by)) return;
  setStatus(found.ref, found.task.id, TASK_STATUS.review, { plan: found.task.plan, review: { summary, by, kind: found.task.plan?.by, terminal: tab.id } });
  alertReview(found.task, summary.split(/\r?\n/)[0] ?? '', tab);
});

/**
 * Keeps the issue made from a task, or from a sub-item of it; not on one a team run took while it was being made
 * (js/todolock.js). Whether it was kept.
 * @param {ListRef} ref
 * @param {TodoTask} task
 * @param {number | undefined} line the sub-item's line
 * @param {{ repo: string, number: number, url: string }} issue
 */
export function keepIssue(ref, task, line, issue) {
  if (teamRunOn(task.id)) return false;
  updateTask(ref, task.id, line === undefined ? { issue } : { details: linkSub(task.details ?? '', line, issue.url) });
  return true;
}
