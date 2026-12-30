// @ts-check
// The done card's Review first (research/mockups/worktrees-finish, 1B; rules: js/worktreereviewrules.js). The reviewer
// picked starts read-only on the branch's work in a terminal of its own, out of the layout (Open the review shows it);
// the card says it's reviewing, then comes back with its notes. They're fixed by the agent picked the same way: the one
// in this terminal gets them as its next prompt, another starts on them in a terminal of its own in the worktree.

import { state, on, EVENTS, runningAgent, wsById, GROUPS } from './store.js';
import { updateSettings } from './preferences.js';
import { repoKey } from './worktreesetuprules.js';
import { newTab, setAsideTab, bringBack, focusTab, focusedTab } from './panes.js';
import { commandLine } from './quoting.js';
import { escapeHtml, ICONS } from './ui.js';
import { agentKind } from './agentkinds.js';
import { agentWords, agentVariables } from './teamagentwords.js';
import { localProfile } from './teamterminals.js';
import { readReview } from './todoplan.js';
import { WORKER_STATE, WORKER_ENV, isLive } from './workerrules.js';
import { PROFILE_ICON } from './constants.js';
import { CARD, PICK, topHtml, fieldHtml } from './worktreedonecard.js';
import { REVIEW_STATE, REVIEWED, pickWords, notesLine, branchReviewPrompt, fixNotesPrompt, firstReviewer } from './worktreereviewrules.js';
import { guideNow } from './guides.js';
import { GUIDE } from './guiderules.js';
import { modelNameOf, openAgentPicker, pickableAgents } from './agentpicker.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {import('./todoplan.js').AgentReview} AgentReview */
/** @typedef {NonNullable<Tab['worktree']>} Worktree */

/**
 * A review of a terminal's branch. reviewer: the reviewer's terminal, a worker whose report comes here (js/workers.js);
 * notes: what it said; fixer: who fixes them; redraw: draws the card again; done: told once it's over (a worker's
 * review, js/workerreview.js).
 * @typedef {{ reviewer: string, pick: AgentPick, base: string, state: string, notes: AgentReview | null, fixer: AgentPick, redraw: () => void,
 *   done?: (review: Review) => void }} Review
 */

/** The card's buttons for a review. */
export const REVIEW_DO = Object.freeze({ open: 'review-open', fix: 'review-fix', skip: 'review-skip' });

/** The reviews going or done, by the terminal whose branch they read. @type {Map<string, Review>} */
const reviews = new Map();
/** The reviewer picked on a terminal's card, until its review starts. @type {Map<string, AgentPick>} */
const picked = new Map();
/** What each picker says it picks, on its top line. */
const PICK_TITLE = Object.freeze({ reviewer: 'Reviewer', fixer: 'Fixes them' });
/** The reviewer's job, as its terminal is named. */
const REVIEW_JOB = 'review';
/** The lines of the notes the card shows; Open the review has them all. */
const SHOWN_NOTE_LINES = 8;

/** @param {Tab} tab */
export const reviewOf = tab => reviews.get(tab.id) ?? null;

/** Whether a terminal's branch is being reviewed now. @param {Tab} tab */
export const isReviewing = tab => reviewOf(tab)?.state === REVIEW_STATE.running;

/** A review is over with: its card goes. @param {Tab} tab */
export const dropReview = tab => void reviews.delete(tab.id);

/** A pick as its field says it. @param {AgentPick} pick */
export const pickLabel = pick => pickWords(pick, modelNameOf(pick));

/**
 * The reviewer on a terminal's card: the one picked there, else the one last picked in the repository, else another
 * agent than this one.
 * @param {Tab} tab
 * @returns {AgentPick}
 */
export function reviewerOf(tab) {
  const repo = tab.worktree?.repo ?? '';
  const last = Object.entries(state.settings.agents.finishReviewer ?? {}).find(([folder]) => repoKey(folder) === repoKey(repo))?.[1];
  return picked.get(tab.id) ?? firstReviewer(last ? { agent: last.agent, model: last.model ?? '', effort: last.effort ?? '' } : null, runningAgent(tab) ?? '', pickableAgents());
}

/**
 * Keeps the reviewer for the repository's next card.
 * @param {string} repo
 * @param {AgentPick} pick
 */
function rememberReviewer(repo, pick) {
  const all = Object.fromEntries(Object.entries(state.settings.agents.finishReviewer ?? {}).filter(([folder]) => repoKey(folder) !== repoKey(repo)));
  updateSettings(GROUPS.agents, { finishReviewer: { ...all, [repo]: pick } });
}

/**
 * Opens the picker of a review's field: the reviewer, or who fixes its notes (the agent in this terminal first).
 * @param {Tab} tab
 * @param {string} pick PICK.reviewer or PICK.fixer
 * @param {HTMLElement} field
 * @param {() => void} redraw
 * @returns {boolean} whether it was one of a review's fields
 */
export function openReviewPick(tab, pick, field, redraw) {
  const review = reviewOf(tab);
  if (pick === PICK.reviewer) {
    void openAgentPicker(field, reviewerOf(tab), p => {
      picked.set(tab.id, p);
      redraw();
    }, { title: PICK_TITLE.reviewer, own: firstReviewer(null, runningAgent(tab) ?? '', pickableAgents()) });
    return true;
  }
  if (pick !== PICK.fixer || !review) return false;
  void openAgentPicker(field, review.fixer, p => pickFixer(tab, p), { title: PICK_TITLE.fixer, here: runningAgent(tab), hereOnly: true });
  return true;
}

/**
 * Starts an agent in a new terminal in the worktree.
 * @param {Tab} tab the terminal whose worktree it is
 * @param {AgentPick} pick
 * @param {{ prompt: string, readOnly: boolean, job: string, env?: Record<string, string> }} start
 */
function startIn(tab, pick, { prompt, readOnly, job, env = {} }) {
  const profile = localProfile();
  if (!profile) throw new Error('There’s no shell on this computer to start the agent in.');
  // The reviewer reports back without asking: nobody watches its terminal.
  const asked = { agent: pick.agent, model: pick.model, effort: pick.effort, reports: readOnly, readOnly, prompt, resume: null };
  const wsId = wsById(tab.wsId) ? tab.wsId : state.activeId;
  return newTab({
    // The user goes to one that fixes, and never to a reviewer.
    behind: readOnly, wsId, profile: profile.id, briefed: true, cwd: tab.worktree?.path ?? null, name: `${agentKind(pick.agent).short} · ${job}`,
    command: commandLine(agentWords(asked), profile.shellIcon ?? profile.icon ?? PROFILE_ICON.powerShell), env: { ...agentVariables(asked), ...env },
  });
}

/**
 * Starts the review: the reviewer's terminal opens out of the layout, and the keyboard stays where it was. Read the
 * worktree's guides first (readGuides).
 * @param {Tab} tab
 * @param {Worktree} wt
 * @param {string} base the branch the work is compared with
 * @param {() => void} redraw
 * @param {{ pick?: AgentPick, done?: (review: Review) => void }} [given] a reviewer set already (a worker's), and what
 *   is told once it's over; none: the card's pick, kept for the repository's next card
 */
export function startReview(tab, wt, base, redraw, given = {}) {
  const pick = given.pick ?? reviewerOf(tab);
  if (!given.pick) rememberReviewer(wt.repo, pick);
  picked.delete(tab.id);
  const inUse = focusedTab();
  const by = runningAgent(tab) ?? '';
  const summary = (tab.agent?.message ?? tab.agentReply?.text ?? '').trim();
  // Its guides as last read: callers read the worktree's guides first (js/guides.js readGuides).
  const guides = [guideNow(GUIDE.every, wt.path), guideNow(GUIDE.reviewer, wt.path)];
  const reviewer = startIn(tab, pick, { prompt: branchReviewPrompt({ branch: wt.branch, base, by: agentKind(by).name, summary, guides }), readOnly: true, job: REVIEW_JOB, env: { [WORKER_ENV]: tab.id } });
  reviewer.worker = { parent: tab.id, agent: pick.agent, job: REVIEW_JOB, state: WORKER_STATE.working, started: false, turnOpen: false, report: null, question: null, toCard: true };
  reviewer.openedBy = tab.id;
  setAsideTab(reviewer);
  if (inUse && inUse !== reviewer) focusTab(inUse);
  reviews.set(tab.id, {
    reviewer: reviewer.id, pick, base, state: REVIEW_STATE.running, notes: null, fixer: { agent: by || (pickableAgents()[0] ?? pick.agent), model: '', effort: '' }, redraw,
    ...(given.done ? { done: given.done } : {}),
  });
}

/**
 * The review is over: its report is its notes; without one, what its last turn said (the hook's copy, cut short); with
 * neither, it stopped without notes.
 * @param {Review} review
 * @param {Tab | undefined} reviewer
 */
function finish(review, reviewer) {
  const reply = (reviewer?.worker?.report ?? reviewer?.agentReply?.text ?? reviewer?.agent?.message ?? '').trim();
  review.notes = reply ? readReview(review.pick.agent, reply) : null;
  review.state = reply ? REVIEW_STATE.reviewed : REVIEW_STATE.stopped;
  review.redraw();
  review.done?.(review);
}

/**
 * A reviewer reported, or stopped (js/workers.js follows it as a worker).
 * @param {Tab} parent the terminal whose branch it reviews
 */
function follow(parent) {
  const review = reviewOf(parent);
  const reviewer = review ? state.tabs.get(review.reviewer) : undefined;
  if (review?.state !== REVIEW_STATE.running || !reviewer?.worker) return;
  if (!isLive(reviewer.worker.state)) return void finish(review, reviewer);
  review.redraw(); // it may wait on the user now, or work again
}


/**
 * The reviewer's terminal or command is gone while it reviewed.
 * @param {Tab} reviewer
 */
function gone(reviewer) {
  for (const review of reviews.values()) if (review.reviewer === reviewer.id && review.state === REVIEW_STATE.running) finish(review, reviewer);
}

/** @param {string} action @param {string} text @param {boolean} [primary] */
const button = (action, text, primary = false) => `<button class="btn small${primary ? ' primary' : ''}" ${CARD.action}="${action}">${escapeHtml(text)}</button>`;

/**
 * The card while a review goes on, and after it.
 * @param {Tab} tab
 */
export function reviewHtml(tab) {
  const review = reviewOf(tab);
  if (!review) return '';
  const name = agentKind(review.pick.agent).short;
  const open = button(REVIEW_DO.open, 'Open the review');
  if (review.state === REVIEW_STATE.running) {
    // Out of sight, it may wait on a question: Open the review shows it.
    const asks = state.tabs.get(review.reviewer)?.worker?.state === WORKER_STATE.needsYou;
    return `<div class="cv-done ${asks ? 'reviewing asks' : 'reviewing'}">${topHtml(ICONS.git, `Review by ${name}`, pickLabel(review.pick), asks ? 'Needs you' : 'Reviewing')}`
      + `<div class="cv-done-acts"><span class="cv-done-gap"></span>${open}${button(REVIEW_DO.skip, 'Go on without')}</div></div>`;
  }
  const notes = review.notes;
  const top = topHtml(ICONS.git, tab.worktree?.branch ?? '', `Review by ${name}`, REVIEWED);
  if (!notes || notes.agrees) {
    const line = notes ? notesLine(name, notes) : `${name} stopped without a review.`;
    return `<div class="cv-done reviewed">${top}<div class="cv-done-note">${escapeHtml(line)}</div>`
      + `<div class="cv-done-acts"><span class="cv-done-gap"></span>${open}${button(REVIEW_DO.skip, notes ? 'Go on' : 'Go on without', !!notes)}</div></div>`;
  }
  const lines = notes.text.split('\n').filter(l => l.trim());
  const shown = lines.slice(0, SHOWN_NOTE_LINES).join('\n') + (lines.length > SHOWN_NOTE_LINES ? '\n…' : '');
  const fixer = review.fixer.agent === runningAgent(tab) ? agentKind(review.fixer.agent).short : pickLabel(review.fixer);
  return `<div class="cv-done reviewed">${top}<div class="cv-done-said">${escapeHtml(notesLine(name, notes))}</div><div class="cv-done-notes">${escapeHtml(shown)}</div>`
    + `<div class="cv-done-acts">${button(REVIEW_DO.fix, 'Fix them with', true)}${fieldHtml(PICK.fixer, fixer, false)}<span class="cv-done-gap"></span>${open}${button(REVIEW_DO.skip, 'Go on without')}</div></div>`;
}

/**
 * The fixer picked on the card.
 * @param {Tab} tab
 * @param {AgentPick} pick
 */
export function pickFixer(tab, pick) {
  const review = reviewOf(tab);
  if (!review) return;
  review.fixer = pick;
  review.redraw();
}

/**
 * Does what a review's button says.
 * @param {Tab} tab
 * @param {string} action
 * @param {(text: string) => unknown} type types a prompt to this terminal's agent
 * @returns {boolean} whether it was a review's button
 */
export function reviewAct(tab, action, type) {
  const review = reviewOf(tab);
  if (!review || !(/** @type {string[]} */ (Object.values(REVIEW_DO))).includes(action)) return false;
  const reviewer = state.tabs.get(review.reviewer);
  if (action === REVIEW_DO.open) {
    // Shown once already, it's still focused again.
    if (reviewer) {
      bringBack(reviewer, true, true);
      focusTab(reviewer);
    }
    return true;
  }
  if (action === REVIEW_DO.fix && review.notes) fix(tab, review, review.notes, type);
  reviews.delete(tab.id);
  review.redraw();
  return true;
}

/**
 * The notes to the fixer: as the next prompt of the agent in this terminal, or to another in a terminal of its own.
 * @param {Tab} tab
 * @param {Review} review
 * @param {AgentReview} notes
 * @param {(text: string) => unknown} type
 */
function fix(tab, review, notes, type) {
  const wt = tab.worktree;
  if (review.fixer.agent === runningAgent(tab) || !wt) return void type(fixNotesPrompt(notes, null));
  const fixer = startIn(tab, review.fixer, { prompt: fixNotesPrompt(notes, { branch: wt.branch, base: review.base }), readOnly: false, job: 'fixes' });
  focusTab(fixer);
}

on(EVENTS.workers, (/** @type {Tab} */ parent) => follow(parent));
on(EVENTS.tabClosed, gone);
on(EVENTS.commandEnding, (/** @type {{ tab: Tab }} */ { tab }) => gone(tab));
// A terminal whose branch was reviewed closes: its review goes with it.
on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => {
  reviews.delete(tab.id);
  picked.delete(tab.id);
});
