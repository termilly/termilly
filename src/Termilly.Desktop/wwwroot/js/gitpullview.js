// @ts-check
// The pull request picked in the Git window's Pull requests tab (js/gitpulls.js lists them), on the right: its title and
// where it goes, then its conversation (its checks, what agents said of it in Termilly, its text, comments and reviews,
// and a box to comment), its commits, its files with their diffs, and its checks. While it's open and on show it's asked
// for again now and then, so its checks and comments are GitHub's of now.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { escapeHtml } from './ui.js';
import { find, targetOf } from './dom.js';
import { toastHere, TOAST } from './toasts.js';
import { askGitHub } from './github.js';
import { ago } from './gitsearch.js';
import { agentKind } from './agentkinds.js';
import { LINK_HREF } from './markdown.js';
import { GITHUB_LINK_STATE, GITHUB_REVIEW_STATE } from './constants.js';
import { elapsedText } from './compactsteps.js';
import { issueName } from './pulltext.js';
import { postHtml, DELETED_ACCOUNT } from './gitposts.js';
import { LOADING } from './gitissues.js';
import { agentReviewsOf, checkIconHtml, isOpenPull, pullIconHtml } from './gitpulls.js';
import { cantMerge, checkOut, fetchPull, openMerge } from './gitpullacts.js';
import { showChangesIn } from './gitdetails.js';

/** @typedef {import('./gitpullacts.js').Pull} Pull */
/** @typedef {import('./github.js').IssueContext} IssueContext */

/** How often an open pull request on show is asked for again. */
const WATCH_MS = 30_000;
const SECOND_MS = 1000;
const VIEW = Object.freeze({ conversation: 'conversation', commits: 'commits', files: 'files', checks: 'checks' });
/** What the buttons do (data-pull). */
const PULL_ACT = Object.freeze({ checkOut: 'check-out', merge: 'merge', open: 'open', comment: 'comment', allCommits: 'all-commits' });
/** @type {Readonly<Record<string, string>>} */
const STATE_NAME = Object.freeze({
  [GITHUB_LINK_STATE.open]: 'Open', [GITHUB_LINK_STATE.draft]: 'Draft', [GITHUB_LINK_STATE.closed]: 'Closed', [GITHUB_LINK_STATE.merged]: 'Merged',
});
/** @type {Readonly<Record<string, string>>} */
const REVIEW_WORDS = Object.freeze({ [GITHUB_REVIEW_STATE.approved]: 'approved this', [GITHUB_REVIEW_STATE.changesRequested]: 'asked for changes' });
const BODY = '[data-pull-body]';
const COMMENT_BOX = '[data-pull-comment]';

/**
 * The pull request on show, which of its views, and the commit opened in Commits.
 * @type {{ pull: Pull, ctx: IssueContext, el: HTMLElement, view: string, commit: string | null, fresh: (pull: Pull) => void } | null}
 */
let shown = null;
/** Which showing is the newest: an older one's answer is dropped. */
let pullAsked = 0;
let watching = 0;
/** Comments being written, by pull request, so another row or Refresh doesn't lose one. @type {Map<string, string>} */
const drafts = new Map();

/** @param {{ pull: Pull, ctx: IssueContext }} at */
const draftKey = ({ pull, ctx }) => `${ctx.repo}#${pull.number}`;

/** @param {Pull} pull @param {IssueContext} ctx */
function headHtml(pull, ctx) {
  const closes = pull.closes.map(i => `<button class="gw-link" data-pull-url="${escapeHtml(i.url)}">${escapeHtml(issueName(i, ctx.repo))}</button>`).join(', ');
  const facts = [
    `<span><b>${escapeHtml(pull.author || DELETED_ACCOUNT)}</b> opened this ${escapeHtml(ago(pull.createdAt))}</span>`,
    `<span><code>${escapeHtml(pull.head)}</code> → <code>${escapeHtml(pull.base)}</code></span>`,
    closes ? `<span>closes ${closes}</span>` : '', pull.fork ? '<span>from a fork</span>' : '',
  ].join('');
  return `<div class="gh-issue-title">${escapeHtml(pull.title)} <span class="gh-issue-num">#${pull.number}</span></div>
    <div class="gh-issue-sub"><span class="gh-state" data-state="${escapeHtml(pull.state)}">${pullIconHtml(pull.state)}${STATE_NAME[pull.state] ?? escapeHtml(pull.state)}</span>${facts}</div>`;
}

/** The views, and what can be done with it. @param {Pull} pull @param {string} view */
function barHtml(pull, view) {
  const views = [[VIEW.conversation, 'Conversation'], [VIEW.commits, `Commits ${pull.commitCount}`], [VIEW.files, `Files ${pull.files}`], [VIEW.checks, `Checks ${pull.checkCount}`]];
  const why = cantMerge(pull);
  const merge = isOpenPull(pull) && pull.mergeWays.length
    ? `<button class="btn small primary" data-pull="${PULL_ACT.merge}"${why ? ` disabled title="${escapeHtml(why)}"` : ''}>Merge</button>` : '';
  return `<span class="seg gh-pull-views">${views.map(([value, label]) => `<button data-pull-view="${value}" class="${view === value ? 'on' : ''}" aria-pressed="${view === value}">${label}</button>`).join('')}</span>
    <span class="gh-pull-actions"><button class="btn small" data-pull="${PULL_ACT.checkOut}" title="Open it in a worktree to try it">Check out</button>${merge}
    <button class="btn small" data-pull="${PULL_ACT.open}">Open on GitHub</button></span>`;
}

/** GitHub's answer has the first hundred. @param {Pull} pull */
const checksHtml = ({ checks, checkCount }) => `<div class="gh-checks">${checks.map(c => `<div class="gh-check-row">${checkIconHtml(c.state)}`
  + `${c.url ? `<button class="gw-link" data-pull-url="${escapeHtml(c.url)}">${escapeHtml(c.name)}</button>` : `<span>${escapeHtml(c.name)}</span>`}`
  + `<span class="gh-check-time">${c.seconds === null ? '' : elapsedText(c.seconds * SECOND_MS)}</span></div>`).join('')}
  ${checkCount > checks.length ? `<div class="gh-check-time">The first ${checks.length} of ${checkCount.toLocaleString()} checks</div>` : ''}</div>`;

/** What an agent said of it in Termilly. @param {ReturnType<typeof agentReviewsOf>[number]} review */
const agentPostHtml = review => postHtml({
  author: agentKind(review.kind).name, when: 'reviewed in Termilly', body: review.text,
  badge: review.agrees ? 'No problems found' : review.count ? `${review.count} ${review.count === 1 ? 'finding' : 'findings'}` : 'Not agreed',
});

/** @param {Pull} pull */
function conversationHtml(pull) {
  return `<div class="gh-thread">${pull.checks.length ? checksHtml(pull) : ''}
    ${agentReviewsOf(pull.closes).map(agentPostHtml).join('')}
    ${postHtml({ author: pull.author, when: `opened this ${ago(pull.createdAt)}`, body: pull.body })}
    ${pull.posts.map(p => postHtml({
    author: p.author, when: `${REVIEW_WORDS[p.review ?? ''] ?? 'commented'} ${ago(p.createdAt)}`, body: p.body, bare: !!p.review,
    badge: p.author && p.author === pull.author ? 'Author' : '',
  })).join('')}</div>`;
}

/** Newest first; GitHub's answer has the last hundred. @param {Pull} pull */
function commitsHtml(pull) {
  const rows = [...pull.commits].reverse().map(c => `<div class="cw-row gw-commit" data-pull-commit="${escapeHtml(c.hash)}">`
    + `<span class="gw-commit-main"><span class="gw-subject">${escapeHtml(c.subject || '(no message)')}</span></span>`
    + `<span class="gw-commit-meta"><span class="gw-hash">${escapeHtml(c.hash.slice(0, 7))}</span><span>${escapeHtml(c.author)}</span><span>${escapeHtml(ago(c.date))}</span></span></div>`);
  const cut = pull.commitCount > pull.commits.length ? `<div class="gw-empty">The newest ${pull.commits.length} of ${pull.commitCount.toLocaleString()} commits.</div>` : '';
  return `<div class="gw-branch-log">${rows.join('')}${cut}</div>`;
}

/**
 * The files changed, with the diff of the one picked: the whole pull request's, or a commit's. Its commits come first.
 * @param {HTMLElement} body
 * @param {string | null} commit
 */
async function showFiles(body, commit) {
  const { pull, ctx } = /** @type {NonNullable<typeof shown>} */ (shown);
  const subject = commit ? pull.commits.find(c => c.hash === commit)?.subject ?? '' : '';
  body.innerHTML = `${commit ? `<div class="gh-pull-commit"><button class="btn small" data-pull="${PULL_ACT.allCommits}">All commits</button><span>${escapeHtml(subject)}</span></div>` : ''}
    <div class="gh-pull-files"><div class="gw-message">${LOADING}</div></div>`;
  const slot = find(body, '.gh-pull-files');
  try {
    const range = await fetchPull(pull, ctx);
    if (slot.isConnected) await showChangesIn(slot, commit ?? range.head, commit ? undefined : range.since);
  } catch (e) {
    slot.innerHTML = `<div class="gw-message">${escapeHtml(/** @type {Error} */ (e).message)}</div>`;
  }
}

/** Draws the head and the views again, and the view itself unless it's the files (GitHub's answer doesn't carry those). */
function drawFresh() {
  if (!shown) return;
  const { pull, ctx, el, view } = shown;
  find(el, '[data-pull-head]').innerHTML = headHtml(pull, ctx);
  find(el, '[data-pull-bar]').innerHTML = barHtml(pull, view);
  if (view === VIEW.files || shown.commit) return;
  const body = find(el, BODY);
  const scroll = body.firstElementChild?.scrollTop ?? 0;
  body.innerHTML = view === VIEW.commits ? commitsHtml(pull)
    : view === VIEW.checks ? `<div class="gh-thread">${pull.checks.length ? checksHtml(pull) : '<div class="gw-message">No checks ran.</div>'}</div>`
      : conversationHtml(pull);
  if (body.firstElementChild) body.firstElementChild.scrollTop = scroll;
}

/** @param {string} view @param {string | null} [commit] */
function showView(view, commit = null) {
  if (!shown) return;
  Object.assign(shown, { view, commit });
  const body = find(shown.el, BODY);
  body.innerHTML = '';
  find(shown.el, '.gh-compose').hidden = view !== VIEW.conversation;
  drawFresh();
  if (view === VIEW.files || commit) showFiles(body, commit);
}

/** @param {IssueContext} ctx @param {number} number @returns {Promise<Pull>} */
const askPull = (ctx, number) => askGitHub(PAGE.githubPull, { root: ctx.root, number });

/** Asks for the pull request on show again, now and then, while it's open; not while its window is hidden. */
function watch() {
  clearTimeout(watching);
  if (!shown || !isOpenPull(shown.pull)) return;
  const asked = pullAsked;
  watching = window.setTimeout(async () => {
    const at = shown;
    if (!at || asked !== pullAsked) return;
    // A miss (GitHub away for a moment) keeps what's shown: the next one asks again.
    const pull = at.el.ownerDocument.hidden ? null : await askPull(at.ctx, at.pull.number).catch(() => null);
    if (asked !== pullAsked) return;
    if (pull && JSON.stringify(pull) !== JSON.stringify(at.pull)) {
      const pushed = pull.headCommit !== at.pull.headCommit;
      at.pull = pull;
      // Merge takes the newest commit: the changes on show must be that one's too.
      if (pushed && at.view === VIEW.files) showView(VIEW.files); else drawFresh();
      if (pushed) toastHere({ text: `#${pull.number} has new commits` });
      at.fresh(pull);
    }
    watch();
  }, WATCH_MS);
}

/**
 * Shows a pull request on the right. `fresh` gets it again each time GitHub says something new of it.
 * @param {HTMLElement} el
 * @param {number} number
 * @param {IssueContext} ctx
 * @param {(pull: Pull) => void} fresh
 */
export async function showPull(el, number, ctx, fresh) {
  forgetPull();
  const asked = pullAsked;
  el.innerHTML = `<div class="gw-message">${LOADING}</div>`;
  /** @type {Pull} */
  let pull;
  try {
    pull = await askPull(ctx, number);
  } catch (e) {
    if (asked === pullAsked) el.innerHTML = `<div class="gw-message">${escapeHtml(/** @type {Error} */ (e).message)}</div>`;
    return;
  }
  if (asked !== pullAsked) return; // another one was picked meanwhile, or the tab or window changed
  shown = { pull, ctx, el, view: VIEW.conversation, commit: null, fresh };
  el.innerHTML = `<div class="gh-issue-head" data-pull-head></div><div class="gh-pull-bar" data-pull-bar></div><div class="gh-pull-body" data-pull-body></div>
    <div class="gh-compose"><textarea class="field" rows="2" data-pull-comment placeholder="Comment on #${number}" aria-label="Comment on #${number}"></textarea><button class="btn small" data-pull="${PULL_ACT.comment}">Comment</button></div>`;
  wireComment(/** @type {HTMLTextAreaElement} */ (find(el, COMMENT_BOX)), draftKey(shown));
  showView(VIEW.conversation);
  watch();
}

/** The pull request shown is gone from the right side, and one on its way won't be shown. */
export function forgetPull() {
  shown = null;
  pullAsked++;
  clearTimeout(watching);
}

/** @param {HTMLTextAreaElement} box @param {string} key */
function wireComment(box, key) {
  box.value = drafts.get(key) ?? '';
  box.addEventListener('input', () => { drafts.set(key, box.value); });
  // Escape leaves the box, rather than closing the window with a comment half written.
  box.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    box.blur();
  });
}

/** Sends the comment in the box; true when GitHub has it. @param {HTMLButtonElement} button */
async function sendComment(button) {
  const at = shown;
  if (!at) return false;
  const box = /** @type {HTMLTextAreaElement} */ (find(at.el, COMMENT_BOX));
  if (!box.value.trim()) return box.focus(), false;
  button.disabled = true;
  box.readOnly = true; // what's typed after would go with the comment sent
  try {
    await askGitHub(PAGE.githubPullComment, { root: at.ctx.root, number: at.pull.number, body: box.value });
    drafts.delete(draftKey(at));
    return true;
  } catch (e) {
    toastHere({ text: /** @type {Error} */ (e).message, state: TOAST.failed });
    return false;
  } finally {
    box.readOnly = false;
    button.disabled = false;
  }
}

/** A button over or under the pull request. @param {HTMLButtonElement} button @param {() => void} changed */
async function actClicked(button, changed) {
  if (!shown) return;
  const { pull, ctx } = shown;
  const act = button.dataset.pull;
  if (act === PULL_ACT.open) send(PAGE.openUrl, { url: pull.url });
  else if (act === PULL_ACT.allCommits) showView(VIEW.commits);
  else if (act === PULL_ACT.merge) { if (await openMerge(pull, ctx)) changed(); }
  else if (act === PULL_ACT.comment) { if (await sendComment(button)) changed(); }
  else if (act === PULL_ACT.checkOut) {
    button.disabled = true;
    await checkOut(pull, ctx);
    button.disabled = false;
  }
}

/**
 * A click on the pull request. `changed` loads the list and the pull request again after GitHub changed.
 * @param {MouseEvent} e
 * @param {() => void} changed
 */
export function pullClicked(e, changed) {
  const at = (/** @type {string} */ selector) => /** @type {HTMLButtonElement | null} */ (targetOf(e).closest(selector));
  const url = at(`[${LINK_HREF}]`)?.getAttribute(LINK_HREF) ?? at('[data-pull-url]')?.dataset.pullUrl;
  if (url) return void send(PAGE.openUrl, { url });
  const view = at('[data-pull-view]')?.dataset.pullView;
  if (view) return showView(view);
  const commit = at('[data-pull-commit]')?.dataset.pullCommit;
  if (commit) return showView(VIEW.commits, commit);
  const button = at('[data-pull]');
  if (button) actClicked(button, changed);
}
