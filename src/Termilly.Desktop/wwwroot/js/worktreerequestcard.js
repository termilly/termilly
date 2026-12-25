// @ts-check
// The done card once the branch has a pull request (research/mockups/worktrees-finish, 5; rules: js/worktreerequestrules.js):
// its checks and review from GitHub, new commits pushed to it with one click, and after it was merged on GitHub,
// the base pulled and the worktree cleaned up.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { escapeHtml, ICONS } from './ui.js';
import { showToast } from './toasts.js';
import { askOn } from './gitwindowstate.js';
import { openCleanup } from './worktree.js';
import { setAside } from './worktreeaside.js';
import { stateWord, labelOf as cardLabelOf, DO, DONE } from './worktreedonerules.js';
import { topHtml, failedHtml, CARD } from './worktreedonecard.js';
import { REQUEST_DO, REQUEST_STATE, requestLine, requestJob, requestActions, uncommittedLine } from './worktreerequestrules.js';

/** @typedef {import('./worktreerequestrules.js').Request} Request */
/** @typedef {NonNullable<Tab['worktree']>} Worktree */

/**
 * The branch's commits its request doesn't have: what the branch's upstream lacks; none without one.
 * @param {Worktree} wt
 * @param {Request | null} pr
 */
export async function unpushedOf(wt, pr) {
  if (!pr) return 0;
  try {
    const repo = await askOn(null, PAGE.gitviewStatus, { folder: wt.path });
    return repo.upstream ? repo.ahead ?? 0 : 0;
  } catch {
    return 0; // only a count on the card: without it the card says where the request goes
  }
}

/**
 * A button's words.
 * @param {string} action
 * @param {Request} pr
 * @param {string} agent the agent's short name
 */
function labelOf(action, pr, agent) {
  switch (action) {
    case REQUEST_DO.commit: return cardLabelOf(DO.commit, { state: DONE.pr, base: pr.base ?? '', agent });
    case REQUEST_DO.open: return 'Open on GitHub';
    case REQUEST_DO.keep: return 'Keep working';
    case REQUEST_DO.aside: return 'Set aside';
    case REQUEST_DO.push: return 'Push to the request';
    case REQUEST_DO.pullAndClean: return `Pull ${pr.base ?? ''} and clean up`;
    case REQUEST_DO.cleanOnly: return 'Clean up only';
    default: return 'See the changes';
  }
}

/**
 * The request card.
 * @param {{ pr: Request, unpushed: number, uncommitted?: number, agent?: string, acting: boolean, failed?: string | null }} v
 *   failed: why its last button couldn't do what it says
 */
export function requestCardHtml({ pr, unpushed, uncommitted = 0, agent = '', acting, failed = null }) {
  const merged = pr.state === REQUEST_STATE.merged;
  const top = topHtml(merged ? ICONS.tick : ICONS.git, `Pull request #${pr.number}`, requestJob(pr, unpushed), stateWord(DONE.pr, pr));
  const lines = [requestLine(pr), uncommittedLine(uncommitted)].filter(Boolean);
  const buttons = requestActions(pr, unpushed, uncommitted).map((action, i) =>
    `<button class="btn small${i === 0 ? ' primary' : ''}" ${CARD.action}="${action}"${acting ? ' disabled' : ''}>${escapeHtml(labelOf(action, pr, agent))}</button>`).join('');
  return `<div class="cv-done ${DONE.pr}">${top}${lines.map(line => `<div class="cv-done-note">${escapeHtml(line)}</div>`).join('')}${failedHtml(failed)}<div class="cv-done-acts">${buttons}</div></div>`;
}

/**
 * Does a request card's button; false for one that isn't the request card's own.
 * @param {Tab} tab
 * @param {string} action
 * @param {{ pr: Request | null, work: import('./worktreedonerules.js').Work | null, doc: Document, failed?: (message: string) => void }} at
 */
export async function requestAct(tab, action, { pr, work, doc, failed = message => showToast({ text: message }, doc) }) {
  const wt = tab.worktree;
  if (!wt || !pr) return false;
  switch (action) {
    case REQUEST_DO.open: send(PAGE.openUrl, { url: pr.url }); return true;
    case REQUEST_DO.aside: setAside(tab, work); return true;
    case REQUEST_DO.push: await pushToRequest(wt, pr, doc, failed); return true;
    case REQUEST_DO.pullAndClean: await pullAndClean(tab, wt, pr, failed); return true;
    default: return false;
  }
}

/**
 * Push to the request: the branch's new commits to its upstream.
 * @param {Worktree} wt
 * @param {Request} pr
 * @param {Document} doc
 * @param {(message: string) => void} failed
 */
async function pushToRequest(wt, pr, doc, failed) {
  try {
    await askOn(null, PAGE.gitviewPush, { root: wt.path });
    showToast({ text: `Pushed to pull request #${pr.number}` }, doc);
  } catch (e) {
    failed(/** @type {Error} */ (e).message);
  }
}

/**
 * After the request was merged on GitHub: its base brought up to origin's here, then Clean up worktree.
 * @param {Tab} tab
 * @param {Worktree} wt
 * @param {Request} pr
 * @param {(message: string) => void} failed
 */
async function pullAndClean(tab, wt, pr, failed) {
  const pulled = await request(PAGE.worktreePullBase, { repo: wt.repo, branch: pr.base ?? '' });
  if (!pulled.ok) return void failed(pulled.message);
  await openCleanup(tab);
}
