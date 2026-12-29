// @ts-check
// The done card's pull request and push (research/mockups/worktrees-finish, 4 and 5): what pushing would publish when
// the branch the agent started from isn't on origin, and the ways out; the commit list folded; the steps; the request
// card after. Rules only: no page.

import { count } from './worktreedonerules.js';

/**
 * A pull request as GitHub says (GitHub.cs GitHubPullRequest): its checks counted, and the review asked for or given.
 * @typedef {{ number: number, url: string, state: string, base?: string | null, passed?: number, failed?: number, pending?: number,
 *   review?: string | null }} Request
 */
/** @typedef {{ hash: string, subject: string }} Commit */
/**
 * What a publish is about: the agent's branch, the branch it started from (not on origin), the request's target, the
 * agent's own commits, and all the commits pushing the branch would publish. baseOnOrigin: origin has the base, only
 * not all of its commits.
 * @typedef {{ branch: string, base: string, into: string, agentCommits: number, total: number, baseOnOrigin?: boolean }} Publish
 */

/** When the base isn't on origin: only the agent's commits, the base with them, or a merge here after all. */
export const PUBLISH = Object.freeze({ only: 'only', withBase: 'with-base', mergeHere: 'merge-here' });

/** GitHub's states of a request, as gh says them. */
export const REQUEST_STATE = Object.freeze({ open: 'OPEN', merged: 'MERGED', closed: 'CLOSED' });

/** What the request card's buttons do. */
export const REQUEST_DO = Object.freeze({
  commit: 'commit', open: 'request-open', keep: 'keep', aside: 'request-aside', push: 'request-push', see: 'see', pullAndClean: 'request-pull', cleanOnly: 'cleanup',
});

/** How many commits the dialog shows before Show all. */
const SHOWN_COMMITS = 6;
/** Folded, the newest this many, then "and N more". */
const FOLDED_COMMITS = 5;

/**
 * The warning over the ways out.
 * @param {Publish} p
 * @param {boolean} pushOnly
 */
export function publishWarning(p, pushOnly) {
  const pushing = `Pushing ${pushOnly ? '' : 'this branch '}would publish`;
  const theirs = p.total - p.agentCommits;
  return p.baseOnOrigin ? `${p.base} has ${theirs} commits origin hasn’t. ${pushing} them too.` : `${p.base} isn’t on origin. ${pushing} its ${theirs} commits too.`;
}

/**
 * The ways out, the first picked.
 * @param {Publish} p
 * @param {boolean} pushOnly the push dialog: no request, so no merge here instead
 * @returns {{ value: string, title: string, small: string }[]}
 */
export function publishChoices(p, pushOnly) {
  const theirs = p.agentCommits === 1 ? 'commit' : `${p.agentCommits} commits`;
  const choices = [
    { value: PUBLISH.only, title: `Only the agent’s ${theirs}, onto ${p.into}`, small: pushOnly ? `Pushed as ${p.branch}.` : `A new branch from origin/${p.into} with just them. Stops if they don’t apply.` },
    { value: PUBLISH.withBase, title: `Push ${p.base} too`, small: pushOnly ? `All ${p.total} commits.` : `The request into ${p.into} holds all ${p.total} commits.` },
  ];
  return pushOnly ? choices : [...choices, { value: PUBLISH.mergeHere, title: `Merge into ${p.base} here instead`, small: 'Nothing is pushed.' }];
}

/**
 * What the dialog's button says: what the way picked does.
 * @param {string | null | undefined} way none when the branch goes as it is
 * @param {boolean} pushOnly
 */
export const requestButton = (way, pushOnly) => (way === PUBLISH.mergeHere ? 'Merge here' : pushOnly ? 'Push' : 'Push and open');

/**
 * The commit list folded: up to six as they are; of more, the newest five and how many more.
 * @param {Commit[]} commits newest first
 */
export const foldCommits = commits => (commits.length <= SHOWN_COMMITS ? { shown: commits, more: 0 }
  : { shown: commits.slice(0, FOLDED_COMMITS), more: commits.length - FOLDED_COMMITS });

/** @param {number} n */
export const pushedStep = n => `Pushed ${count(n, 'commit')} to origin`;
/** @param {number} number */
export const openedStep = number => `Opened pull request #${number}`;

/** What the review GitHub asks for or gave says on the card. @type {Record<string, string>} */
const REVIEW = { REVIEW_REQUIRED: 'review requested', APPROVED: 'approved', CHANGES_REQUESTED: 'changes requested' };

/**
 * The request card's line: its checks and its review; '' when there are neither.
 * @param {Request} pr
 */
export function requestLine(pr) {
  const { passed = 0, failed = 0, pending = 0 } = pr;
  const checks = failed || pending
    ? [failed ? `${count(failed, 'check')} failed` : '', pending ? `${count(pending, 'check')} running` : ''].filter(Boolean)
    : passed ? [`✓ ${count(passed, 'check')} passed`] : [];
  const review = pr.review ? REVIEW[pr.review] ?? '' : '';
  return [...checks, review].filter(Boolean).join(' · ');
}

/**
 * What the request card says it holds: where it goes, what isn't pushed to it yet, or where it was merged.
 * @param {Request} pr
 * @param {number} unpushed the branch's commits the request doesn't have yet
 */
export function requestJob(pr, unpushed) {
  if (pr.state === REQUEST_STATE.merged) return `merged into ${pr.base ?? ''}`;
  return unpushed && pr.state === REQUEST_STATE.open ? `${count(unpushed, 'new commit')} not pushed` : `into ${pr.base ?? ''}`;
}

/**
 * Where a branch stood when its request was first seen merged or closed, kept with its worktree.
 * @typedef {{ number: number, head: string }} RequestEnd
 */

/**
 * Where the branch stood as its request ended, or null while it's open: the end known already, else now.
 * @param {Request | null} pr
 * @param {string} head
 * @param {RequestEnd | null | undefined} before
 * @returns {RequestEnd | null}
 */
export function endOfRequest(pr, head, before) {
  if (!pr || pr.state === REQUEST_STATE.open) return null;
  return before?.number === pr.number ? before : { number: pr.number, head };
}

/**
 * Whether the branch's work is with its request. One merged or closed holds nothing that came after it.
 * @param {Request} pr
 * @param {{ unpushed: number, uncommitted: number, head?: string, end?: RequestEnd | null }} later
 */
export const requestHolds = (pr, { unpushed, uncommitted, head, end }) =>
  pr.state === REQUEST_STATE.open || (!unpushed && !uncommitted && (!end || end.head === head));

/** What the request card says of files that aren't in it; '' without any. @param {number} uncommitted */
export const uncommittedLine = uncommitted => (uncommitted ? `${count(uncommitted, 'file')} changed, not committed` : '');

/**
 * The request card's buttons, the suggested one first.
 * @param {Request} pr
 * @param {number} unpushed
 * @param {number} [uncommitted]
 * @returns {string[]}
 */
export function requestActions(pr, unpushed, uncommitted = 0) {
  if (uncommitted && pr.state === REQUEST_STATE.open) return [REQUEST_DO.commit, ...requestActions(pr, unpushed)];
  if (pr.state === REQUEST_STATE.merged) return [REQUEST_DO.pullAndClean, REQUEST_DO.keep, REQUEST_DO.cleanOnly];
  if (pr.state !== REQUEST_STATE.open) return [REQUEST_DO.open, REQUEST_DO.see, REQUEST_DO.cleanOnly];
  return unpushed ? [REQUEST_DO.push, REQUEST_DO.see, REQUEST_DO.open] : [REQUEST_DO.open, REQUEST_DO.keep, REQUEST_DO.aside];
}

/** Branches a request usually goes into, in this order, when GitHub doesn't say. */
const USUAL_TARGETS = ['main', 'master', 'develop'];
const ORIGIN_REFS = 'refs/remotes/origin/';
/** origin's pointer to its default branch: not a branch of its own. */
const ORIGIN_HEAD = 'HEAD';

/**
 * origin's branches, by name, from the Git window's branch list.
 * @param {{ ref: string, remote: boolean }[]} branches
 */
export const originBranchesOf = branches => branches.filter(b => b.remote && b.ref.startsWith(ORIGIN_REFS))
  .map(b => b.ref.slice(ORIGIN_REFS.length)).filter(name => name !== ORIGIN_HEAD);

/**
 * Where a request goes first: the base when origin has it, else GitHub's default branch when origin has that, else a
 * usual one origin has, else origin's first; null when origin has none.
 * @param {string[]} onOrigin
 * @param {{ defaultBranch: string | null | undefined, base: string, baseOnRemote: boolean }} at
 */
export function targetOf(onOrigin, { defaultBranch, base, baseOnRemote }) {
  if (baseOnRemote) return base;
  if (defaultBranch && onOrigin.includes(defaultBranch)) return defaultBranch;
  return USUAL_TARGETS.find(b => onOrigin.includes(b)) ?? onOrigin[0] ?? null;
}

/**
 * The branches a request can go into: origin's (newest first), without the one it comes from. The target it starts
 * with is always there, also when origin has no branch yet.
 * @param {string[]} onOrigin
 * @param {{ into: string, branch: string }} at
 */
export function intoChoices(onOrigin, { into, branch }) {
  const names = onOrigin.filter(name => name !== branch);
  return names.includes(into) ? names : [into, ...names];
}
