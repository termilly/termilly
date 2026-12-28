// @ts-check
// The Git window's Pull requests tab: a GitHub repository's pull requests, newest first, by filter (open, merged, closed,
// the user's own, those waiting for the user's review), and the window's search box searches them on GitHub. The one
// picked shows on the right (js/gitpullview.js); js/gitpulltab.js loads the tab, gitlist.js draws the rows made here.

import { PAGE } from './protocol.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { askGitHub } from './github.js';
import { GITHUB_PULL_FILTER, GITHUB_LINK_STATE, GITHUB_CHECK_STATE } from './constants.js';
import { findIssueTask } from './todo.js';
import { agentKind } from './agentkinds.js';
import { LOADING } from './gitissues.js';
import { ALL_TOGETHER, issueName } from './pulltext.js';

/**
 * A pull request in the list, as the host sends it (GitHubPulls.cs, GitHubPullRow).
 * @typedef {{ number: number, title: string, state: string, author: string, createdAt: string, url: string, head: string, base: string,
 *   fork: boolean, comments: number, needsReview: boolean, checks: string | null, closes: ClosedIssue[] }} PullRow
 */
/** @typedef {{ number: number, repo: string, url: string }} ClosedIssue an issue a pull request closes, maybe another repository's */
/** @typedef {{ total: number, next: string | null, pulls: PullRow[] }} PullPage */
/** @typedef {{ kind: 'pull', pull: PullRow } | { kind: 'more-pulls' }} PullItem the tab's rows */

export const PULL_ITEM = Object.freeze({ pull: 'pull', more: 'more-pulls' });
/** The filters, in order, and what an empty list says. */
const FILTERS = [
  [GITHUB_PULL_FILTER.open, 'Open', 'No open pull requests.'],
  [GITHUB_PULL_FILTER.merged, 'Merged', 'No merged pull requests.'],
  [GITHUB_PULL_FILTER.closed, 'Closed', 'No pull requests closed without a merge.'],
  [GITHUB_PULL_FILTER.mine, 'Mine', 'You have no open pull requests.'],
  [GITHUB_PULL_FILTER.review, 'Needs my review', 'No pull request is waiting for your review.'],
];
/** GitHub's icons for a pull request and a merged one, and a check's three, drawn on the pixel grid at 16 px. */
const svg = (/** @type {string} */ body) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const PULL_ICON = svg('<circle cx="4" cy="3.5" r="1.5"/><circle cx="4" cy="12.5" r="1.5"/><circle cx="12" cy="12.5" r="1.5"/><path d="M4 5v6M12 11V6.5a2 2 0 0 0-2-2H7.5M9.5 2.5l-2 2 2 2"/>');
const MERGED_ICON = svg('<circle cx="4" cy="3.5" r="1.5"/><circle cx="4" cy="12.5" r="1.5"/><circle cx="12" cy="8.5" r="1.5"/><path d="M4 5v6M4 5c0 2.5 2 3.5 6.5 3.5"/>');
/** @type {Readonly<Record<string, string>>} */
const CHECK_ICON = Object.freeze({
  [GITHUB_CHECK_STATE.passing]: svg('<path d="M3.5 8.5l3 3 6-7" stroke-width="1.5"/>'),
  [GITHUB_CHECK_STATE.failing]: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke-width="1.5"/>'),
  [GITHUB_CHECK_STATE.running]: svg('<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.5h2.5"/>'),
  [GITHUB_CHECK_STATE.other]: svg('<path d="M4.5 8.5h7" stroke-width="1.5"/>'),
});

/** The tab's state: the ones loaded so far, how many GitHub has, how to ask for more, the filter and the search's words. */
export const pulls = {
  /** @type {PullRow[]} */
  list: [],
  total: 0,
  /** @type {string | null} */
  next: null,
  /** @type {string} */
  show: GITHUB_PULL_FILTER.open,
  filter: '',
  loaded: false,
  /** @type {string | null} */
  error: null,
};

/** Which loading is the newest: an answer to an older one is dropped. */
let listAsked = 0;

/** @param {{ state: string }} pull */
export const isOpenPull = pull => pull.state === GITHUB_LINK_STATE.open || pull.state === GITHUB_LINK_STATE.draft;
/** @param {string} state */
export const pullIconHtml = state => (state === GITHUB_LINK_STATE.merged ? MERGED_ICON : PULL_ICON);
/** @param {string} state one of GITHUB_CHECK_STATE */
export const checkIconHtml = state => `<span class="gh-check" data-check="${escapeHtml(state)}">${CHECK_ICON[state] ?? ''}</span>`;

/**
 * Loads the pull requests from the first, or (`more`) those after the ones shown. False when a newer loading came
 * meanwhile, and this one's answer was dropped.
 * @param {{ root: string }} ctx
 * @param {{ more?: boolean }} [options]
 */
export async function loadPulls(ctx, { more = false } = {}) {
  const asked = ++listAsked;
  /** @type {PullPage} */
  let page = { total: 0, next: null, pulls: [] };
  /** @type {string | null} */
  let error = null;
  try {
    page = await askGitHub(PAGE.githubPulls, { root: ctx.root, filter: pulls.show, search: pulls.filter.trim() || null, after: more ? pulls.next : null });
  } catch (e) {
    error = /** @type {Error} */ (e).message;
  }
  if (asked !== listAsked) return false;
  if (more && error) throw new Error(error); // the ones shown stay
  Object.assign(pulls, { list: more ? [...pulls.list, ...page.pulls] : page.pulls, total: page.total, next: page.next, error, loaded: true });
  return true;
}

/** Why there are none: GitHub can't be used for the repository. @param {string} why */
export function cantLoadPulls(why) {
  emptyPulls();
  Object.assign(pulls, { error: why, loaded: true });
}

/** Empties the list, to be loaded again with the same filter and words: an answer on its way is dropped. */
export function emptyPulls() {
  listAsked++;
  Object.assign(pulls, { list: [], total: 0, next: null, loaded: false, error: null });
}

/** Turns to the list a pull request is in. @param {{ state: string }} pull */
export function showListOf({ state }) {
  pulls.show = state === GITHUB_LINK_STATE.merged ? GITHUB_PULL_FILTER.merged : state === GITHUB_LINK_STATE.closed ? GITHUB_PULL_FILTER.closed : GITHUB_PULL_FILTER.open;
}

/** Forgets them (another repository, the window closed). */
export function resetPulls() {
  emptyPulls();
  pulls.filter = '';
}

/** @returns {PullItem[]} */
export const pullItems = () => [
  ...pulls.list.map(pull => ({ kind: /** @type {const} */ ('pull'), pull })),
  ...(pulls.next ? [{ kind: /** @type {const} */ ('more-pulls') }] : []),
];

export function pullsEmptyText() {
  if (pulls.error) return pulls.error;
  if (!pulls.loaded) return LOADING;
  if (pulls.filter.trim()) return 'No pull request matches the search.';
  return FILTERS.find(([value]) => value === pulls.show)?.[2] ?? '';
}

/** The filters over the list; the one picked says how many GitHub has. */
export function pullBarHtml() {
  const buttons = FILTERS.map(([value, label]) => {
    const on = pulls.show === value;
    const count = on && pulls.loaded && !pulls.error ? ` ${pulls.total.toLocaleString()}` : '';
    return `<button data-pull-filter="${value}" class="${on ? 'on' : ''}" aria-pressed="${on}">${label}${count}</button>`;
  });
  return `<span class="seg gw-issue-states">${buttons.join('')}</span>`;
}

/**
 * Picks a filter; true when it was a click on one (the caller loads and draws again).
 * @param {MouseEvent} e
 */
export function pullFilterClicked(e) {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-pull-filter]'));
  if (!button?.dataset.pullFilter) return false;
  pulls.show = button.dataset.pullFilter;
  return true;
}

/**
 * What agents said of the work in Termilly: the reviews of the To do tasks of the issues a pull request closes.
 * @param {ClosedIssue[]} closes
 */
export const agentReviewsOf = closes => closes.flatMap(({ repo, number }) => findIssueTask(repo, number)?.task.review?.reviews ?? []);

/**
 * A pull request's row: its state and title, then its number, branches and issues; to the right, what it waits for.
 * @param {PullRow} pull
 * @param {number} i
 * @param {boolean} selected
 * @param {string} repo
 */
export function pullRowHtml(pull, i, selected, repo) {
  const reviewers = [...new Set(agentReviewsOf(pull.closes).map(r => agentKind(r.kind).short))];
  const meta = [`#${pull.number}`, `${pull.head} → ${pull.base}`, ...pull.closes.map(i => `closes ${issueName(i, repo)}`), pull.fork ? 'from a fork' : ''].filter(Boolean).join(' · ');
  const side = [
    pull.needsReview && isOpenPull(pull) ? '<span class="gh-needs">needs your review</span>' : '',
    pull.checks ? `<span class="gh-row-checks" title="${ALL_TOGETHER[pull.checks] ?? ''}">${checkIconHtml(pull.checks)}checks</span>` : '',
    reviewers.length ? `<span>${escapeHtml(reviewers.join(', '))} reviewed</span>` : '',
    pull.comments ? `<span>${pull.comments} ${pull.comments === 1 ? 'comment' : 'comments'}</span>` : '',
  ].join('');
  return `<div class="cw-row gw-issue-row gw-pull-row${selected ? ' selected' : ''}" data-i="${i}" role="option">`
    + `<span class="gh-state-icon" data-state="${escapeHtml(pull.state)}">${pullIconHtml(pull.state)}</span>`
    + `<span class="gh-row-text"><span class="gh-row-title">${escapeHtml(pull.title)}</span>`
    + `<span class="gh-row-meta" title="${escapeHtml(meta)}">${escapeHtml(meta)}</span></span>`
    + `${side ? `<span class="gh-row-side">${side}</span>` : ''}</div>`;
}
