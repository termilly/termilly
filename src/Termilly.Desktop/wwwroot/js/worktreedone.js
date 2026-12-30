// @ts-check
// The done card of an agent in a worktree (research/mockups/worktrees-finish, B): under the agent's last answer, what
// its branch holds (WorktreeWork.cs) and where the work goes, as a list of ways with a button (two for a merge, which keeps or closes the terminal): merged here into any
// local branch (with Undo), kept on for another round, a pull request, the branch pushed. It is looked at again when a
// turn ends; while something holds it (worktreeheld.js) the card only says so. The rules are worktreedonerules.js and worktreeroutes.js, the
// markup worktreedonecard.js, what the buttons do worktreedoneacts.js.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { state, runningAgent, runningBackground, isRemote, on, emit, persist, EVENTS, GROUPS } from './store.js';
import { updateSettings } from './preferences.js';
import { isAgentWorking } from './agentline.js';
import { isWaitingToGoOn, stopWaiting, waitToGoOn, onStayedQuiet } from './worktreebusy.js';
import { isHeld, isAtIt, isStarterBusy, heldWords } from './worktreeheld.js';
import { agentKind } from './agentkinds.js';
import { escapeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { showMenu, SIDE, CHEVRON_DOWN } from './popups.js';
import { gitHubOf, askGitHub } from './github.js';
import { openCleanup } from './worktree.js';
import { commandFor, withCommand } from './worktreesetuprules.js';
import { DONE, DO, PROMPT, holdsNew, stateOf, actionsOf, summary, stateWord, warning, labelOf, rowLine, mergedNote, againSummary, behindLine } from './worktreedonerules.js';
import { ROUTE, KIND_WORD, routesOf, suggestedRoute } from './worktreeroutes.js';
import { CARD, CARD_DO, PICK, topHtml, askingHtml, progressHtml, mergingHtml, allFilesListHtml, failedHtml, lostHtml } from './worktreedonecard.js';
import { openRepository, merge, mergeSteps, undoMerge, updateBranch, resolveInGit, seeChanges, mergeTargets } from './worktreedoneacts.js';
import { openRequest, REQUEST_RESULT } from './worktreerequest.js';
import { ASKING, askAfterLook, askWords, isUnplaced, passedAsk } from './worktreeaskrules.js';
import { chatOf, chatsOf, cardParent, showsChat, answerWork } from './worktreeasks.js';
import { withCardMenu, openCardMenu, CARD_MENU } from './childcardmenu.js';
import { starterOf } from './focusviewrules.js';
import { noteKey } from './inboxanswered.js';
import { AGENT_STATE } from './constants.js';
import { reviewOf, isReviewing, reviewHtml, reviewAct, startReview, openReviewPick, reviewerOf, pickLabel } from './worktreereview.js';
import { requestCardHtml, requestAct, unpushedOf } from './worktreerequestcard.js';
import { REQUEST_STATE, requestHolds, endOfRequest } from './worktreerequestrules.js';
import { setAside } from './worktreeaside.js';
import { typeToAgent } from './agenttyping.js';
import { isLive, routeLine } from './workerrules.js';
import { tellStarter } from './workerwake.js';
import { readGuides } from './guides.js';
import { rowOf, afterMergeOf } from './worktreeroutes.js';
import { sawWork } from './workseen.js';
import { childSummary, keepSaid } from './childsummary.js';
import { SETTING_VALUES } from './constants.js';
import { isResolving, resolvingAsked, resolvingBegan, resolvingEnded, resolvingLooked, resolvingHtml } from './worktreeresolving.js';
import { isPutAway, putAwayOnPrompt, bringBack } from './worktreecardaway.js';

/** @typedef {import('./worktreedonerules.js').Work} Work */
/** @typedef {import('./worktreedonerules.js').PullRequest} PullRequest */

/**
 * What is known of a terminal's worktree. asked: a look is under way; again: something changed meanwhile, so another
 * follows; acting: a button's work is under way, and the buttons wait. github: the repository is on GitHub. What the
 * user set on the card: route, the way picked (null: the suggested one); filesOpen, filter, folded: its files show, the
 * filter and folded folders; into, kind: the merge's target and kind (null: the base, the setting's); resting: Keep
 * working folded the card into a line, until the branch holds more than restingOn did. unpushed: the branch's commits its pull request doesn't have yet; poll: the
 * next look while a request is open (its checks and review change on GitHub). progress: a merge under way, its steps
 * and the one it is at; the card shows them in place of its ways. ended: the turn that ended and wasn't asked about yet
 * (js/worktreeaskrules.js); turns: the terminal's turns so far as it ended, so a later one is the user's next prompt;
 * passed: that prompt came before git said what the turn left. waitsSince: when the turn ended whose background tasks
 * the card waits for. restingBlind: folded while git couldn't say what the branch holds, and no turn since; inTurn: a turn is open; tries: looks again since git couldn't say what the branch holds; lost: why it still can't. failed: why the last button's work couldn't be done, said on the card until the next one;
 * inTheWay: it was a merge, over these uncommitted files in the repository's folder; asksUpdate: Merge was pressed and
 * the base has moved on; ways: what each button of a merge that stopped (CARD_DO) goes on with.
 * @typedef {{ work: Work | null, pr: PullRequest | null, asked: boolean, again: boolean, acting: boolean, github: boolean,
 *   route: string | null, filesOpen: boolean, filter: string, folded: Set<string>, into: string | null, kind: string | null, resting: boolean, restingOn: Work | null,
 *   unpushed: number, poll: ReturnType<typeof setTimeout> | null, progress: { steps: string[], at: number } | null, failed: string | null, inTheWay: import('./worktreedoneacts.js').InTheWay | null, asksUpdate: boolean, ways: Record<string, () => Promise<void>>,
 *   ended: import('./worktreeaskrules.js').TurnEnd | null, turns: number,
 *   passed: import('./worktreeaskrules.js').TurnEnd | null, waitsSince: number | null, inTurn: boolean, tries: number, lost: string | null, restingBlind: boolean }} Known
 */

/** @type {WeakMap<Tab, Known>} */
const known = new WeakMap();
/** Whether a merge is under way in a terminal's worktree: its card says so whatever else goes on, until it's over. @param {Tab} tab */
const isMerging = tab => !!known.get(tab)?.work?.merging;

/** What draws a terminal's chat again. @type {WeakMap<Tab, () => void>} */
const redraws = new WeakMap();
/** What types a prompt to a terminal's agent, as its chat box would. @type {WeakMap<Tab, (text: string) => unknown>} */
const typers = new WeakMap();

/** The ways that do something on this card yet. */
const BUILT = new Set(/** @type {string[]} */ ([ROUTE.merge, ROUTE.keep, ROUTE.pullRequest, ROUTE.push, ROUTE.review, ROUTE.aside]));
/** A folded card's line opens it again. */
const UNFOLD = 'unfold';
/** While a pull request is open, the card looks again this often. */
const REQUEST_REFRESH_MS = 60_000;
/** While a merge is under way in the worktree, this often: it may be finished outside the Git window. */
const MERGE_REFRESH_MS = 15_000;
/** Git that couldn't say what a branch holds (another git at work there) is asked again, this often and this many times. */
export const LOOK_AGAIN_MS = 2_000;
export const LOOKS_AGAIN = 3;
/** How a turn ends besides done: interrupted, failed, or its agent gone. What it left waits for a place too. */
const CUT_SHORT = new Set(/** @type {(string | undefined)[]} */ ([AGENT_STATE.idle, AGENT_STATE.error, AGENT_STATE.exited]));

/** No merge is stopped, waiting for the user to say how it goes on. */
const NOTHING_STOPPED = Object.freeze({ inTheWay: null, asksUpdate: false, ways: {} });

/** @param {Tab} tab */
const knownOf = tab => {
  let k = known.get(tab);
  if (!k) {
    k = { work: null, pr: null, asked: false, again: false, acting: false, github: false, route: null, filesOpen: false, filter: '', folded: new Set(), into: null, kind: null, resting: false, restingOn: null, unpushed: 0, poll: null, progress: null, failed: null, ...NOTHING_STOPPED, ended: null, turns: 0, passed: null, waitsSince: null, inTurn: false, tries: 0, lost: null, restingBlind: false };
    known.set(tab, k);
  }
  return k;
};

/**
 * Whether a terminal has a done card to keep: an agent in a worktree Termilly made, on this computer. A worker's shows
 * in its starter's chat (js/workercards.js); a reviewer's work has none.
 * @param {Tab} tab
 */
const has = tab => !!tab.worktree && !isRemote(tab) && !tab.team && !tab.worker?.toCard;

/**
 * What draws a terminal's card again, in each chat it is in.
 * @param {Tab} tab
 * @param {Tab} [but] a chat that is up to date
 * @returns {() => void}
 */
const redrawOf = (tab, but) => () => { for (const chat of chatsOf(tab)) if (chat !== but) redraws.get(chat)?.(); };

/** The window a chat is in. @param {Tab} chat */
const docOf = chat => chat.view?.el.ownerDocument ?? document;

/**
 * What types a prompt to the agent that did a terminal's work: as its chat box would, or straight into it for a worker, or one whose Chat never showed.
 * @param {Tab} tab
 * @returns {(text: string) => unknown}
 */
const typerOf = tab => ((!tab.worker && typers.get(tab)) || (text => typeToAgent(tab, text)));

/** @param {Tab} tab */
const stateNow = tab => {
  const k = knownOf(tab);
  const pr = k.pr && requestHolds(k.pr, { unpushed: k.unpushed, uncommitted: k.work?.uncommitted ?? 0, head: k.work?.head, end: tab.worktree?.requestEnd }) ? k.pr : null;
  return stateOf({ work: k.work, busy: isHeld(tab), merged: tab.worktree?.merged ?? null, pr });
};

/**
 * Draws the card again, and the terminal's row (its mark says Ready).
 * @param {Tab} tab
 */
function changed(tab) {
  redrawOf(tab)();
  emit(EVENTS.tab, tab);
}

/**
 * The branch's pull request, when GitHub is there and the branch has commits; null otherwise (only a hint). When GitHub
 * can't be asked for a moment, the request known before stays.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Work} work
 * @param {boolean} github
 * @param {PullRequest | null} before
 * @returns {Promise<PullRequest | null>}
 */
async function pullRequestOf(wt, work, github, before) {
  if (!work.commits || !github) return null;
  return askGitHub(PAGE.githubPrFor, { root: wt.repo, branch: wt.branch }).catch(() => before);
}

/**
 * What a worktree's branch holds against another (null: the one its repository has checked out).
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string | null} into
 * @param {string | null} since only what came after this commit
 */
const askWork = (wt, into, since = null) => request(PAGE.worktreeWork, { repo: wt.repo, path: wt.path, branch: wt.branch, into, since });

/**
 * The branch a terminal's worktree is held against: the one it came from, else the one its repository has checked out.
 * @param {Tab} tab
 */
export async function baseOf(tab) {
  const wt = tab.worktree;
  if (!wt || wt.base) return wt?.base ?? '';
  const answer = await askWork(wt, null);
  return answer.ok ? answer.work.base : '';
}

/**
 * Looks at what a terminal's worktree holds against the merge's target, and draws its card. One look at a time: a
 * second asked meanwhile follows.
 * @param {Tab} tab
 */
export function lookAtWork(tab) {
  knownOf(tab).tries = 0;
  return look(tab);
}

/**
 * One look at a terminal's worktree.
 * @param {Tab} tab
 * @returns {Promise<void>}
 */
async function look(tab) {
  const wt = tab.worktree;
  if (!wt || !has(tab) || tab.ending) return;
  const k = knownOf(tab);
  if (k.asked) return void (k.again = true);
  k.asked = true;
  try {
    const answer = await askWork(wt, k.into ?? wt.merged?.base ?? wt.base ?? null, wt.merged?.head ?? null);
    k.work = answer.ok ? answer.work : null;
    sawWork(tab, k.work);
    if (answer.ok) k.lost = null;
    else if (k.tries >= LOOKS_AGAIN) k.lost = answer.message;
    k.github = !!k.work && (await gitHubOf(wt.repo)).available;
    k.pr = k.work ? await pullRequestOf(wt, k.work, k.github, k.pr ?? null) : null;
    if (k.work) keepRequestEnd(wt, endOfRequest(k.pr, k.work.head, wt.requestEnd));
    k.unpushed = await unpushedOf(wt, k.pr);
    settleRest(k);
  } finally {
    k.asked = false;
  }
  if (!state.tabs.has(tab.id)) return;
  // Another look follows: what this one saw may be from before the turn ended.
  if (!k.again) {
    settleAsk(tab);
    resolvingLooked(tab);
  }
  changed(tab);
  lookLater(tab);
  if (k.again) {
    k.again = false;
    lookAtWork(tab);
  }
}

/**
 * Keeps where the branch stood as its request ended, so what comes after it is told apart, also after a restart.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {import('./worktreerequestrules.js').RequestEnd | null} end
 */
function keepRequestEnd(wt, end) {
  if (end === (wt.requestEnd ?? null)) return;
  wt.requestEnd = end;
  persist();
}

/**
 * A card folded by Keep working unfolds once the branch holds something new. Folded while git couldn't say what it
 * holds, what git says first is what it was folded on.
 * @param {Known} k
 */
function settleRest(k) {
  if (!k.resting || !k.work) return;
  if (k.restingBlind) k.restingOn = k.work;
  else if (holdsNew(k.restingOn, k.work)) k.resting = false;
  k.restingBlind = false;
}

/**
 * The next look nobody asks for: soon when git couldn't say, and while a request is open, as GitHub's side changes.
 * @param {Tab} tab
 */
function lookLater(tab) {
  const k = knownOf(tab);
  clearTimeout(k.poll ?? undefined);
  const failed = !k.work && k.tries < LOOKS_AGAIN;
  if (failed) k.tries++;
  const wait = failed ? LOOK_AGAIN_MS : k.work?.merging ? MERGE_REFRESH_MS : k.pr?.state === REQUEST_STATE.open ? REQUEST_REFRESH_MS : null;
  k.poll = wait ? setTimeout(() => state.tabs.has(tab.id) && look(tab), wait) : null;
}

/**
 * Keeps what the card asks the user up to date with what the branch holds (its Needs you row). A worker's card asks
 * once it reported.
 * @param {Tab} tab
 */
function settleAsk(tab) {
  const wt = tab.worktree;
  const k = knownOf(tab);
  const now = stateNow(tab);
  if (wt && k.passed && k.work) {
    wt.ask = passedAsk(k.work, k.passed);
    k.passed = null;
    persist();
  }
  if (!wt || isHeld(tab) || (tab.worker && isLive(tab.worker.state))) return;
  const before = wt.ask ?? null;
  const ask = askAfterLook(before, { state: now, work: k.work, ended: k.ended });
  if (k.work) k.ended = null;
  if (ask === before) return;
  wt.ask = ask;
  persist();
}

/**
 * An agent's turn began, went on or ended: an ended one may ask the user; their next prompt answers what was asked. An
 * agent that goes on by itself (its background work came back) answers nothing.
 * @param {Tab} tab
 */
function followTurn(tab) {
  const ended = endOfTurn(tab);
  const k = knownOf(tab);
  const turns = tab.agentTurns ?? 0;
  if (isAgentWorking(tab)) {
    const prompted = turns > k.turns;
    resolvingBegan(tab, prompted);
    if (prompted && k.ended && k.asked) k.passed = k.ended;
    else if (prompted) answerWork(tab, k.work);
    // Going on after a merge is keeping working: the merged card folds.
    if (prompted && !k.resting && stateNow(tab) === DONE.merged) keepWorking(tab);
    k.ended = null;
  } else if (ended) {
    resolvingEnded(tab);
    k.ended = ended;
    k.turns = turns;
    keepSaid(tab);
  }
  return ended;
}

/**
 * The turn an agent's state ends, or null. One cut short has no finish its row could stand in for: a failure's own
 * row stays.
 * @param {Tab} tab
 * @returns {import('./worktreeaskrules.js').TurnEnd | null}
 */
function endOfTurn(tab) {
  const k = knownOf(tab);
  const said = tab.agent?.state;
  const at = tab.agent?.at ?? Date.now();
  // A crash leaves no state at all.
  const cutShort = k.inTurn && (!said || CUT_SHORT.has(said));
  if (isAgentWorking(tab)) k.inTurn = true;
  else if (said === AGENT_STATE.done || cutShort) k.inTurn = false;
  return said === AGENT_STATE.done ? { turn: noteKey(tab), at } : cutShort ? { turn: '', at } : null;
}

/**
 * The terminals whose cards wait for a terminal's agent: its own, and its workers', which are in its chat.
 * @param {Tab} tab
 */
const cardsOf = tab => [...state.tabs.values()].filter(t => has(t) && (t === tab || (t.worker?.parent === tab.id && !isLive(t.worker.state))));

/** Looks at every branch that waited for a terminal's agent. @param {Tab} tab */
const lookAtCards = tab => { for (const t of cardsOf(tab)) lookAtWork(t); };
onStayedQuiet(lookAtCards);

// A merge under way in a worktree may be the one just committed or aborted in the Git window.
on(EVENTS.gitChanged, () => { for (const t of state.tabs.values()) if (isMerging(t)) lookAtWork(t); });

/**
 * A prompt in a chat puts away the cards of what it started that are in sight there; its turn's end brings them back.
 * @param {Tab} chat
 * @param {boolean} stopped
 */
function followPrompt(chat, stopped) {
  const inSight = () => startedBy(chat).filter(t => has(t) && !(t.worker && isLive(t.worker.state)) && !isAtIt(t) && !isMerging(t) && chatsOf(t).includes(chat));
  const moved = stopped ? bringBack(chat) : putAwayOnPrompt(chat, inSight);
  for (const t of moved) if (state.tabs.has(t.id)) changed(t);
}

/** The terminals a terminal started, workers or not. @param {Tab} tab */
const startedBy = tab => [...state.tabs.values()].filter(t => t !== tab && starterOf(t) === tab.id);

// One closed: its card leaves its starter's chat. A starter closed: the cards of what it started come to their own chats.
on(EVENTS.tabClosed, (/** @type {Tab} */ closed) => {
  stopWaiting(closed);
  const starter = closed.worker && state.tabs.get(closed.worker.parent);
  redraws.get(state.tabs.get(starterOf(closed) ?? '') ?? closed)?.();
  if (starter) lookAtWork(starter);
  for (const t of startedBy(closed)) redrawOf(t)();
  lookAtCards(closed);
});

/** The terminals that showed the Chat when last seen. @type {WeakSet<Tab>} */
const chatShown = new WeakSet();

/**
 * A terminal's Chat came or went: its card, and the cards of what it started, change chats. Both ends are drawn: the one
 * a card left, and the one it came to.
 * @param {Tab} tab
 */
function followChat(tab) {
  const shows = showsChat(tab);
  if (shows === chatShown.has(tab)) return;
  if (shows) chatShown.add(tab);
  else chatShown.delete(tab);
  const moved = [tab, ...startedBy(tab)].filter(t => has(t) && !t.worker);
  for (const chat of new Set(moved.flatMap(t => [t, ...chatsOf(t)]))) redraws.get(chat)?.();
}

/** The terminals whose agent worked when last heard of. @type {WeakSet<Tab>} */
const atWork = new WeakSet();

/**
 * An agent that stopped with no report of it (Claude Code interrupted, or its terminal starting over): the cards its
 * prompt put away are back.
 * @param {Tab} tab
 */
function followStop(tab) {
  // Any other end is reported, and looked at then.
  if ((tab.agent && tab.agent.state !== AGENT_STATE.idle) || !atWork.delete(tab)) return;
  followPrompt(tab, true);
  if (!isWaitingToGoOn(tab)) lookAtCards(tab);
}
on(EVENTS.tab, tab => {
  if (!tab) return;
  followChat(tab);
  followStop(tab);
});

// An agent's last worker is over with, and nothing goes on: its own card needn't wait any more. One just started holds
// it, also in its parent's chat (its own is drawn by js/compact.js).
on(EVENTS.workers, (/** @type {Tab} */ starter) => {
  if (!has(starter)) return;
  if (isHeld(starter)) redrawOf(starter, starter)();
  else lookAtWork(starter);
});

// A turn ended: what its branch, and its workers', hold now. While the agent works, the card is away; a card folded by Keep
// working stays folded until a look finds something new on the branch.
on(EVENTS.agent, tab => {
  const t = /** @type {Tab} */ (tab);
  followChat(t);
  const cards = cardsOf(t);
  const ended = has(t) ? followTurn(t) : endOfTurn(t);
  if (isAgentWorking(t)) {
    stopWaiting(t);
    atWork.add(t);
  } else atWork.delete(t);
  followPrompt(t, !isAgentWorking(t));
  for (const card of cards) {
    // What the starter did in its turn may be new on its worker's branch.
    if (ended && card !== t) knownOf(card).ended ??= ended;
    if (isAgentWorking(t)) {
      knownOf(card).restingBlind = false;
      if (card.worktree?.ask?.open) changed(card);
      else redrawOf(card)();
      // Once its tasks ended, the look after the wait does.
    } else if (!isWaitingToGoOn(t)) lookAtWork(card);
  }
});

// Its background tasks: while they run the card says how many, and asks once the last one ended and the agent didn't
// go on by itself.
on(EVENTS.tasks, tab => {
  const t = /** @type {Tab} */ (tab);
  if (!cardsOf(t).length || isAgentWorking(t)) return;
  const k = knownOf(t);
  if (runningBackground(t)) {
    stopWaiting(t);
    if (!has(t)) return redrawOf(t)();
    // Git is asked once per finish; another number of tasks only changes the card's words.
    const finish = t.agent?.at ?? 0;
    if (k.waitsSince === finish) return redrawOf(t)();
    k.waitsSince = finish;
    lookAtWork(t);
  } else waitToGoOn(t, () => lookAtCards(t));
});

/**
 * What the mark on a terminal's row says of its branch's work (Ready, Merged), and whether it waits for you to pick
 * where it goes; null while there is nothing to say.
 * @param {Tab} tab
 * @returns {{ line: string, ready: boolean } | null}
 */
export function doneOnRow(tab) {
  if (!has(tab)) return null;
  const now = stateNow(tab);
  // The merge's own count only while it is what the card says; new commits since it count for themselves.
  const work = now === DONE.merged ? tab.worktree?.merged : known.get(tab)?.work;
  const line = work ? rowLine(now, work) : null;
  return line ? { line, ready: now !== DONE.merged } : null;
}

/**
 * What a terminal's card asks for as long as its work has no place, or null. Its Needs you row may be long gone
 * (js/worktreeasks.js): this goes by what the branch holds, and by what was asked last until git has said.
 * @param {Tab} tab
 * @returns {string | null}
 */
export function unplacedWork(tab) {
  if (!has(tab) || isHeld(tab) || (tab.worker && isLive(tab.worker.state)) || isReviewing(tab) || isResolving(tab) || !chatOf(tab).compactView) return null;
  const k = known.get(tab), ask = tab.worktree?.ask;
  if (k?.resting) return null;
  if (!k?.work) return isUnplaced(ask) ? ask.says : null;
  const now = stateNow(tab);
  return ASKING.has(now) ? askWords(now, k.work) : null;
}

/**
 * The way picked on the card: the user's, else the suggested one.
 * @param {Tab} tab
 * @param {string[]} routes
 */
function routeOf(tab, routes) {
  const k = knownOf(tab);
  if (k.route && routes.includes(k.route)) return k.route;
  const agents = state.settings.agents;
  const last = commandFor(agents.finishLast, tab.worktree?.repo ?? '') || null;
  const picked = suggestedRoute({ setting: agents.finishSuggest, last, github: k.github, baseOnOrigin: !!k.work?.baseOnRemote });
  return routes.includes(picked) ? picked : routes[0] ?? '';
}

/**
 * The card when it doesn't ask where the work goes: while the agent works, after a merge, with a pull request.
 * @param {Tab} tab
 * @param {string} now
 */
function plainHtml(tab, now) {
  const k = knownOf(tab);
  const agent = agentKind(runningAgent(tab) ?? '').short;
  if (now === DONE.pr && k.pr) return requestCardHtml({ pr: k.pr, unpushed: k.unpushed, uncommitted: k.work?.uncommitted, agent, acting: k.acting, failed: k.failed });
  const merged = tab.worktree?.merged;
  const base = merged?.base ?? k.work?.base ?? '';
  const work = /** @type {Work} */ (k.work ?? { commits: 0, files: [], uncommitted: 0, conflicts: [], base, baseOnRemote: true });
  const buttons = actionsOf(now, work).map((action, i) => `<button class="btn small${i === 0 && action !== DO.undo && action !== DO.openPr ? ' primary' : ''}" ${CARD.action}="${action}"${k.acting ? ' disabled' : ''}>${escapeHtml(labelOf(action, { state: now, base, agent, commits: work.commits }))}</button>`).join('');
  return `<div class="cv-done ${now}">${plainTopHtml(tab, now, work)}${plainNoteHtml(tab, now, work)}${failedHtml(k.failed, k.inTheWay, k.acting)}${buttons ? `<div class="cv-done-acts">${buttons}</div>` : ''}</div>`;
}

/**
 * The plain card's first line: the merge, the pull request, or the branch.
 * @param {Tab} tab
 * @param {string} now
 * @param {Work} work
 */
function plainTopHtml(tab, now, work) {
  const k = knownOf(tab);
  const merged = tab.worktree?.merged;
  const branch = tab.worktree?.branch ?? '';
  if (now === DONE.merged && merged) return topHtml(ICONS.tick, `Merged into ${merged.base}`, `${merged.commits} commit${merged.commits === 1 ? '' : 's'}`, stateWord(now));
  if (now === DONE.again && merged) return topHtml(ICONS.git, branch, againSummary(work, merged.base), stateWord(now));
  if (now === DONE.pr && k.pr) return topHtml(ICONS.git, `Pull request #${k.pr.number}`, branch, stateWord(now, k.pr));
  return topHtml(ICONS.git, branch, k.work ? summary(k.work) : '', heldWords(tab) || stateWord(now));
}

/**
 * The line under it: the merge isn't pushed, what was merged before, or where a pull request leaves the worktree.
 * @param {Tab} tab
 * @param {string} now
 * @param {Work} work
 */
function plainNoteHtml(tab, now, work) {
  const merged = tab.worktree?.merged;
  const note = now === DONE.merged && knownOf(tab).work ? mergedNote(work)
    : now === DONE.again && merged ? `${merged.commits} commit${merged.commits === 1 ? '' : 's'} merged earlier`
      : now === DONE.pr ? 'The worktree stays until the request is merged or closed.' : '';
  return note ? `<div class="cv-done-note">${escapeHtml(note)}</div>` : '';
}

/**
 * The card folded by Keep working: one line, which opens it again.
 * @param {Tab} tab
 * @param {string} now
 * @param {Work | null} work
 */
function restingHtml(tab, now, work) {
  const merged = tab.worktree?.merged;
  const commits = work?.commits ?? 0;
  const what = now === DONE.merged && merged ? `merged into ${merged.base}` : `${commits} commit${commits === 1 ? '' : 's'}, not merged`;
  return `<div class="cv-done resting"><button class="cv-done-line" ${CARD.action}="${UNFOLD}">${topHtml(ICONS.git, tab.worktree?.branch ?? '', what, 'Options')}`
    + `${CHEVRON_DOWN}</button></div>`;
}

/**
 * The done card of a terminal's worktree, in its own chat; nothing while its branch holds nothing. A worker's isn't
 * there while its starter is: it's in the starter's chat. Either way, a worker's shows once it reported. Another child's
 * may be in its parent's chat instead (js/worktreeasks.js chatsOf).
 * @param {Tab} tab
 */
export const doneHtml = tab => (chatsOf(tab).includes(tab) && !(tab.worker && isLive(tab.worker.state)) ? cardIn(tab, tab) : '');

/**
 * The other terminals with a card in a chat, but for workers: those started from it, as Settings › Agents says. Each once
 * nothing holds it, or while its conflicts are being resolved: until then the line of its prompt says how it stands.
 * @param {Tab} chat
 * @returns {{ tab: Tab, html: string }[]}
 */
export const childCards = chat => startedBy(chat).filter(t => has(t) && !t.worker && (!isHeld(t) || isResolving(t) || isMerging(t)) && chatsOf(t).includes(chat))
  .map(tab => ({ tab, html: cardIn(tab, chat) })).filter(card => card.html);

/**
 * A worker's done card, for its starter's chat: once it reported (and its branch was reviewed, if it is).
 * @param {Tab & { worker: WorkerInfo }} tab
 */
export const workerDoneHtml = tab => (isLive(tab.worker.state) ? '' : cardHtml(tab, chatOf(tab)));

/**
 * A terminal's card in a chat, with the menu for whose chat it is in when it could be in another.
 * @param {Tab} tab
 * @param {Tab} chat
 */
function cardIn(tab, chat) {
  const html = cardHtml(tab, chat);
  return html && cardParent(tab) && showsChat(tab) ? withCardMenu(html) : html;
}

/**
 * The card itself.
 * @param {Tab} tab
 * @param {Tab} [chat] the chat it's drawn in
 */
function cardHtml(tab, chat = tab) {
  if (!has(tab)) return '';
  const k = knownOf(tab);
  if (k.progress) return progressHtml(tab.worktree?.branch ?? '', k.work ? summary(k.work) : '', k.progress);
  if (isResolving(tab)) return resolvingHtml(tab, k.work ? summary(k.work) : '');
  // A prompt puts it away until the turn ends, unless it was answered (folded), or a review the user asked for runs.
  if ((isAgentWorking(tab) || isPutAway(chat, tab)) && !k.resting && !isReviewing(tab)) return '';
  const now = stateNow(tab);
  // Folded before the last turn, it says so too: what that turn left can't be told.
  if (k.lost && !k.restingBlind && !isHeld(tab)) return lostHtml(tab.worktree?.branch ?? '', k.lost, k.acting);
  if (now === DONE.none) return '';
  // Its notes wait for the starter too: it may have them fixed.
  if (reviewOf(tab) && (isReviewing(tab) || !isStarterBusy(tab))) return reviewHtml(tab);
  if (!k.work && !tab.worktree?.merged) return '';
  const work = /** @type {Work} */ (k.work);
  // Folded by Keep working, its line opens the ways; it stays folded while the agent works on.
  if (k.resting) return restingHtml(tab, now, work);
  const agent = agentKind(runningAgent(tab) ?? '').short;
  if (work?.merging) return mergingHtml({ work, branch: tab.worktree?.branch ?? '', agent, acting: k.acting, failed: k.failed });
  const routes = work ? routesOf(now, work).filter(r => BUILT.has(r)) : [];
  if (!routes.length) return plainHtml(tab, now);
  return askingHtml({
    id: `${chat.id}-${tab.id}`,
    state: now, work, branch: tab.worktree?.branch ?? '', agent, acting: k.acting, failed: k.failed, inTheWay: k.inTheWay, warn: warning(now, work),
    behind: now === DONE.conflicts ? '' : behindLine(work), asksUpdate: k.asksUpdate && now !== DONE.conflicts && !!work.behind, alwaysUpdate: state.settings.agents.updateBeforeMerge,
    routes, route: routeOf(tab, routes), summary: chat === tab ? '' : childSummary(tab), filesOpen: k.filesOpen, filter: k.filter, folded: k.folded, into: k.into ?? work.base, kind: k.kind ?? state.settings.agents.mergeKind,
    reviewer: pickLabel(reviewerOf(tab)),
  });
}

/**
 * Remembers the way picked in the repository, for the next card (Settings › Agents › When an agent is done, suggest).
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} route
 */
function rememberRoute(wt, route) {
  const agents = state.settings.agents;
  if (commandFor(agents.finishLast, wt.repo) !== route) updateSettings(GROUPS.agents, { finishLast: withCommand(agents.finishLast, wt.repo, route) });
}

/**
 * A merge into `into`, its steps shown on the card in place of the ways while it runs.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} into
 * @param {Document} doc
 * @param {{ kind?: string, close?: boolean, stash?: boolean, commit?: boolean }} [how] kind: the card's pick, or the setting's, when not given. close:
 *   Merge and close, or Merge (keeps the terminal); when not given, what Settings › Agents › After a merge says.
 *   stash, commit: uncommitted files in its way are stashed for it, or committed first
 */
async function mergeShown(tab, wt, into, doc, { kind, close, stash = false, commit = false } = {}) {
  const k = knownOf(tab);
  const setting = state.settings.agents.afterMerge;
  const after = close === undefined ? setting : afterMergeOf({ close, setting });
  const shown = (/** @type {number} */ at) => {
    k.progress = { steps: mergeSteps(into, after), at };
    redrawOf(tab)();
  };
  const as = kind ?? k.kind ?? state.settings.agents.mergeKind;
  await merge(tab, wt, { into, kind: as, after, left: k.work?.uncommitted, stash, commit }, doc, shown, (message, inTheWay) => {
    failedOn(tab)(message, inTheWay);
    if (!inTheWay) return;
    const again = (/** @type {{ stash?: boolean, commit?: boolean }} */ how) => () => mergeShown(tab, wt, into, doc, { kind: as, close, ...how });
    k.ways = { [CARD_DO.stashMerge]: again({ stash: true }), [CARD_DO.commitMerge]: again({ commit: true }) };
  });
}

/**
 * Whether the merge's target has commits the branch doesn't, looked at again now: it may have moved on since the card
 * was drawn. Not asked for a rebase, which brings them in itself, nor after an earlier merge from the card, whose own
 * commit counts as one.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} into
 */
async function movedOn(tab, wt, into) {
  const k = knownOf(tab);
  if (wt.merged || (k.kind ?? state.settings.agents.mergeKind) === SETTING_VALUES.mergeKind.rebase) return false;
  const answer = await askWork(wt, into);
  // Git couldn't say: an update that is always wanted is made anyway, and changes nothing when there is nothing new.
  if (!answer.ok) return state.settings.agents.updateBeforeMerge;
  k.work = answer.work;
  sawWork(tab, k.work);
  return !!answer.work.behind;
}

/**
 * Asks the agent to resolve the conflicts with a branch: the card says it is at it.
 * @param {Tab} tab
 * @param {string} base
 * @param {string} [prompt]
 */
async function askToResolve(tab, base, prompt = PROMPT.update(base)) {
  const asking = resolvingAsked(tab, base, typerOf(tab)(prompt));
  redrawOf(tab)();
  await asking;
}

/**
 * The target's new commits brought into the branch; when they conflict, the agent is asked to. Whether they are in now.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} into
 * @param {Document} doc
 */
async function updated(tab, wt, into, doc) {
  const clean = await updateBranch(wt, into, doc, failedOn(tab));
  if (!clean) await askToResolve(tab, into);
  return clean && !knownOf(tab).failed;
}

/**
 * A merge into `into`; when that branch has moved on, the card first asks whether to update the agent's, or it is updated without asking (Settings › Agents ›
 * Always update the branch first). One that would
 * conflict by now isn't tried: the card says so, with its ways.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} into
 * @param {Document} doc
 * @param {{ close?: boolean, then?: () => void }} [how] then: once the merge was asked for
 */
async function mergeAsking(tab, wt, into, doc, { close, then } = {}) {
  const k = knownOf(tab);
  const merging = async () => {
    await mergeShown(tab, wt, into, doc, { close });
    then?.();
  };
  if (!(await movedOn(tab, wt, into))) return merging();
  if (state.settings.agents.updateBeforeMerge) {
    if (await updated(tab, wt, into, doc)) await merging();
    return;
  }
  if (k.work?.conflicts?.length) return;
  k.asksUpdate = true;
  k.ways = { [CARD_DO.mergeAsIs]: merging, [CARD_DO.updateFirst]: async () => { await updated(tab, wt, into, doc); } };
}

/**
 * Does the picked way. close: Merge and close, the merge's second button.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Document} doc
 * @param {boolean} [close]
 */
async function go(tab, wt, doc, close = false) {
  const k = knownOf(tab);
  const now = stateNow(tab);
  const routes = k.work ? routesOf(now, k.work) : [];
  const route = routeOf(tab, routes);
  rememberRoute(wt, route);
  const tell = () => { if (tab.worker) tellRoute(tab, route === ROUTE.merge ? `${rowOf(route, '').title} ${k.into ?? k.work?.base ?? ''}`.trim() : rowOf(route, '').title); };
  if (route === ROUTE.merge && now === DONE.conflicts) await askToResolve(tab, k.work?.base ?? '');
  // The starter hears of it once the merge is asked for, not while the card asks about the base.
  else if (route === ROUTE.merge) return void await mergeAsking(tab, wt, k.into ?? k.work?.base ?? '', doc, { close, then: tell });
  else if (route === ROUTE.keep) keepWorking(tab);
  else if (route === ROUTE.pullRequest || route === ROUTE.push) await startRequest(tab, wt, doc, route === ROUTE.push);
  else if (route === ROUTE.aside) {
    answerWork(tab, k.work);
    setAside(tab, k.work);
  }
  else if (route === ROUTE.review && k.work) await review(tab, wt, k.into ?? k.work.base);
  tell();
}

/**
 * Keep working: the card folds into a line, and asks nothing until the branch holds something new.
 * @param {Tab} tab
 */
function keepWorking(tab) {
  const k = knownOf(tab);
  k.resting = true;
  k.restingOn = k.work;
  k.restingBlind = !!k.lost;
  answerWork(tab, k.work);
}

/**
 * Review first: the reviewer starts with the worktree's guides as they are now.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} base
 */
async function review(tab, wt, base) {
  await readGuides(wt.path);
  startReview(tab, wt, base, () => changed(tab));
}

/**
 * A worker's starter hears what the user did with the worker's branch, so it doesn't do it again.
 * @param {Tab} tab
 * @param {string} choice
 */
function tellRoute(tab, choice) {
  const parent = tab.worker ? state.tabs.get(tab.worker.parent) : undefined;
  if (!tab.worker || !parent) return;
  tellStarter(parent, routeLine({ agentName: agentKind(tab.worker.agent).short, job: tab.worker.job, pane: tab.id }, choice, tab.worktree?.branch ?? ''));
}

/**
 * The pull request or push dialog; a merge here when it was picked there instead.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Document} doc
 * @param {boolean} pushOnly
 */
async function startRequest(tab, wt, doc, pushOnly) {
  const k = knownOf(tab);
  if (!k.work) return;
  const ended = await openRequest(tab, wt, k.work, doc, { pushOnly, failed: failedOn(tab) });
  if (ended === REQUEST_RESULT.done) answerWork(tab, k.work);
  if (ended !== REQUEST_RESULT.mergeHere) return;
  k.route = ROUTE.merge;
  // As the card’s own Merge: the terminal stays. Only Merge and close closes it.
  await mergeAsking(tab, wt, k.work.base, doc, { close: false });
}

/**
 * Does what a button of the card says.
 * @param {Tab} tab
 * @param {string} action
 * @param {Tab} chat the chat it was pressed in: its dialogs open in that window
 */
async function act(tab, action, chat) {
  const wt = tab.worktree;
  const k = knownOf(tab);
  if (!wt || k.acting || reviewAct(tab, action, text => typerOf(tab)(text))) return;
  const doc = docOf(chat);
  if (action === CARD_DO.files || action === UNFOLD) {
    if (action === UNFOLD) {
      k.resting = false;
      // It asks again: Waiting for you lists it.
      return void changed(tab);
    }
    k.filesOpen = !k.filesOpen;
    return void redrawOf(tab)();
  }
  // Why the merge was refused, and what to do, stay on the card meanwhile.
  if (action === CARD_DO.openRepo) return void openRepository(wt, chat);
  const goOn = k.ways[action];
  Object.assign(k, { acting: true, failed: null, ...NOTHING_STOPPED });
  redrawOf(tab)();
  try {
    if (goOn) await goOn();
    else if (!(await requestAct(tab, action, { pr: k.pr, work: k.work, doc, failed: failedOn(tab) }))) await cardAct(tab, wt, action, chat);
  } finally {
    k.acting = false;
    k.progress = null;
  }
  if (!state.tabs.has(tab.id)) return;
  // The buttons are back at once; what the branch holds now follows.
  redrawOf(tab)();
  await lookAtWork(tab);
}

/**
 * Takes why a button's work failed, for the card to say (drawn once the work ends).
 * @param {Tab} tab
 * @returns {import('./worktreedoneacts.js').Failed}
 */
const failedOn = tab => (message, inTheWay) => { Object.assign(knownOf(tab), { failed: message, inTheWay: inTheWay ?? null }); };

/**
 * Does what one of the card's own buttons says (the request card's are js/worktreerequestcard.js's).
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} action
 * @param {Tab} chat the terminal whose chat the card is in
 */
async function cardAct(tab, wt, action, chat) {
  const k = knownOf(tab), doc = docOf(chat);
  if (action === CARD_DO.go || action === CARD_DO.goClose) await go(tab, wt, doc, action === CARD_DO.goClose);
  else if (action === DO.see) seeChanges(wt, k.work, undefined, chat);
  else if (action === DO.openPr && k.pr) send(PAGE.openUrl, { url: k.pr.url });
  else if (action === DO.commit) await typerOf(tab)(PROMPT.commit);
  else if (action === DO.update) await askToResolve(tab, k.work?.base ?? '');
  else if (action === DO.finishMerge) await askToResolve(tab, k.work?.base ?? '', PROMPT.finishMerge);
  else if (action === DO.pr) await startRequest(tab, wt, doc, false);
  else if (action === DO.undo) await undoMerge(wt, doc, failedOn(tab));
  else if (action === DO.keep) keepWorking(tab);
  else if ((action === DO.mergeNew || action === DO.mergeNewClose) && wt.merged) {
    await mergeShown(tab, wt, wt.merged.base, doc, { kind: state.settings.agents.mergeKind, close: action === DO.mergeNewClose });
  }
  else if (action === DO.updateBranch && k.work) await updated(tab, wt, k.work.base, doc);
  else if (action === DO.resolve && k.work) await resolveInGit(wt, k.work.base, chat, doc, failedOn(tab));
  else if (action === DO.discard || action === DO.cleanup) await openCleanup(tab);
}

/**
 * Opens the menu of a field on the card: the merge's target branch, or its kind.
 * @param {Tab} tab
 * @param {string} pick
 * @param {HTMLElement} field
 */
async function openPick(tab, pick, field) {
  const wt = tab.worktree;
  const k = knownOf(tab);
  if (!wt || !k.work || openReviewPick(tab, pick, field, () => redrawOf(tab)())) return;
  const n = k.work.commits;
  const commits = `${n} commit${n === 1 ? '' : 's'}`;
  /** @type {Record<string, string>} */
  const hints = { merge: `The ${commits} as they are, plus a merge commit`, squash: 'One commit named after the task', rebase: `The ${commits} on top, no merge commit` };
  const kind = k.kind ?? state.settings.agents.mergeKind;
  const into = k.into ?? k.work.base;
  // Another merge than the one that was refused: what was said of that one goes.
  const repick = (/** @type {Partial<Known>} */ picked) => Object.assign(k, picked, { failed: null, ...NOTHING_STOPPED });
  const items = pick === PICK.kind
    ? Object.keys(KIND_WORD).map(value => ({ label: KIND_WORD[value], hint: escapeHtml(hints[value]), picked: value === kind, action: () => { repick({ kind: value }); redrawOf(tab)(); } }))
    : (await mergeTargets(wt)).map(name => ({ label: name, picked: name === into, action: () => { repick({ into: name }); lookAtWork(tab); } }));
  if (field.isConnected) showMenu(items, field, { side: SIDE.below });
}

/**
 * Draws the open list of files again, as its filter or a folder changed: only the list, so the filter keeps the keyboard.
 * @param {Tab} tab
 * @param {HTMLElement} el
 * @param {Tab} chat the chat it changed in; another one with the card is drawn whole
 */
function listChanged(tab, el, chat) {
  const k = knownOf(tab);
  // The list of this card, not of a worker's card in the same chat.
  const box = el.closest(`[${WORKER_CARD}]`);
  const list = [...el.querySelectorAll(`.${CARD.list}`)].find(l => l.closest(`[${WORKER_CARD}]`) === box);
  if (list && k.work) list.innerHTML = allFilesListHtml(k.work.files, k.filter, k.folded);
  redrawOf(tab, chat)();
}

/** What holds the card of a worker, or a child terminal, in its starter's chat, naming it (js/workercards.js). */
export const WORKER_CARD = 'data-done-of';

/**
 * Whose card an event in a chat is in, and the card's own part of the chat: a worker's, or the chat's terminal's.
 * @param {Tab} tab the chat's terminal
 * @param {HTMLElement} el the chat
 * @param {Element} target
 * @returns {{ owner: Tab, scope: HTMLElement } | null} null: a worker's card whose worker is gone
 */
function ownerOf(tab, el, target) {
  const box = /** @type {HTMLElement | null} */ (target.closest(`[${WORKER_CARD}]`));
  if (!box) return { owner: tab, scope: el };
  const worker = state.tabs.get(box.getAttribute(WORKER_CARD) ?? '');
  return worker ? { owner: worker, scope: box } : null;
}

/**
 * A click on a card: its own menu, a field's, a file (in Git), a folder of the open list, or a button.
 * @param {Tab} owner
 * @param {HTMLElement} scope
 * @param {Element} target
 * @param {Tab} chat
 */
function clicked(owner, scope, target, chat) {
  const menu = /** @type {HTMLElement | null} */ (target.closest(`[${CARD_MENU}]`));
  if (menu) return void openCardMenu(menu);
  const pick = /** @type {HTMLElement | null} */ (target.closest(`[${CARD.pick}]`));
  if (pick) return void openPick(owner, pick.getAttribute(CARD.pick) ?? '', pick);
  const file = target.closest(`[${CARD.file}]`)?.getAttribute(CARD.file);
  if (file && owner.worktree) return seeChanges(owner.worktree, knownOf(owner).work, file, chat);
  const folder = target.closest(`[${CARD.folder}]`)?.getAttribute(CARD.folder);
  if (folder !== undefined && folder !== null) {
    const folded = knownOf(owner).folded;
    if (!folded.delete(folder)) folded.add(folder);
    return void listChanged(owner, scope, chat);
  }
  const action = target.closest(`[${CARD.action}]`)?.getAttribute(CARD.action);
  if (action) act(owner, action, chat);
}

/**
 * Wires the cards in a terminal's chat, its own and those of what it started, and looks at its worktree. A worker's own chat
 * draws its card only once its starter is gone.
 * @param {Tab} tab
 * @param {HTMLElement} el the chat
 * @param {() => void} draw draws the chat again
 * @param {(text: string) => unknown} type types a prompt to the agent, as the chat box would
 */
export function wireDone(tab, el, draw, type) {
  redraws.set(tab, draw);
  typers.set(tab, type);
  el.addEventListener('click', e => {
    const target = targetOf(e);
    const of = ownerOf(tab, el, target);
    if (of) clicked(of.owner, of.scope, target, tab);
  });
  el.addEventListener('change', e => {
    const target = /** @type {HTMLInputElement} */ (e.target);
    if (target.hasAttribute?.(CARD.always)) return void updateSettings(GROUPS.agents, { updateBeforeMerge: target.checked });
    const route = target.getAttribute?.(CARD.route);
    if (!route) return;
    const of = ownerOf(tab, el, target);
    if (!of) return;
    knownOf(of.owner).route = route;
    redrawOf(of.owner)();
  });
  el.addEventListener('input', e => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (!input.hasAttribute?.(CARD.filter)) return;
    const of = ownerOf(tab, el, input);
    if (!of) return;
    knownOf(of.owner).filter = input.value;
    listChanged(of.owner, of.scope, tab);
  });
  lookAtWork(tab);
}
