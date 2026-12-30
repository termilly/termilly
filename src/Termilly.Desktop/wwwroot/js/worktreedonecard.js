// @ts-check
// How the done card of an agent's worktree looks (research/mockups/worktrees-finish, B): what the branch holds, the
// files (one line, which opens them; many by folder with a filter), where the work goes as a list of ways, and the picked way's button (a merge's two). Markup only:
// worktreedone.js keeps the state and does what the buttons say.

import { escapeHtml, ICONS } from './ui.js';
import { thousands } from './util.js';
import { CHEVRON_DOWN } from './popups.js';
import { plainWordsHtml } from './markdown.js';
import { DONE, summary, stateWord, labelOf, behindLine, mergingLine, count, placeOf, DO, ALWAYS_UPDATE } from './worktreedonerules.js';
import { ROUTE, KIND_WORD, rowOf, buttonOf, closeButtonOf, foldFiles, filesByFolder } from './worktreeroutes.js';

/** @typedef {import('./worktreedonerules.js').Work} Work */
/** @typedef {import('./worktreeroutes.js').WorkFile} WorkFile */
/** @typedef {import('./worktreedoneacts.js').InTheWay} InTheWay */

/** What the card's controls say they do (worktreedone.js reads these). */
export const CARD = Object.freeze({
  /** A button of the card: its action (DO or a route's button). */
  action: 'data-done',
  /** A way picked in the list. */
  route: 'data-done-route',
  /** A field that opens a menu: which one. */
  pick: 'data-done-pick',
  /** A folder of the open list that folds. */
  folder: 'data-done-folder',
  /** A file, opened in Git: its path. */
  file: 'data-done-file',
  /** The filter of the open list. */
  filter: 'data-done-filter',
  /** The checkbox that has every merge update the branch first. */
  always: 'data-done-always',
  /** The open list by folder, drawn again as the filter changes. */
  list: 'cv-done-list',
});

/** The card's own buttons, beside the ways'. */
export const CARD_DO = Object.freeze({ go: 'go', goClose: 'go-close', files: 'files', lookAgain: 'look-again', openRepo: 'open-repo', stashMerge: 'stash-merge', commitMerge: 'commit-merge', updateFirst: 'update-first', mergeAsIs: 'merge-as-is' });
/** What opens Git, on a page of the workspace, says so. */
const OPEN_IN_GIT = 'Open in Git';
/** The fields that open a menu. */
export const PICK = Object.freeze({ into: 'into', kind: 'kind', reviewer: 'reviewer', fixer: 'fixer' });


/**
 * What the card is drawn from. route: the way picked; filesOpen: the files show, with the filter and the folders
 * folded; summary: what a child terminal did, in its parent's chat; into, kind: the merge's target and kind; behind: how far the base moved on, for Update the branch; reviewer:
 * the reviewer picked, in words; id: the card's own, as one terminal's may be in two chats; asksUpdate: Merge was pressed and the base has moved on, so it asks what to do first; alwaysUpdate: it won't ask next time.
 * @typedef {{ id?: string, state: string, work: Work, branch: string, agent: string, acting: boolean, warn: string, behind?: string, failed?: string | null, inTheWay?: InTheWay | null, asksUpdate?: boolean, alwaysUpdate?: boolean,
 *   routes: string[], route: string, summary?: string, filesOpen: boolean, filter: string, folded: Set<string>, into: string, kind: string, reviewer: string }} CardView
 */

/**
 * A way on from a merge that stopped: what it does, and its button.
 * @param {string} action
 * @param {string} button
 * @param {string} title
 * @param {string} small
 * @param {boolean} off
 * @param {string} [beside] what stands before its button, as markup
 */
const wayHtml = (action, button, title, small, off, beside = '') => `<div class="cv-stop-way"><span class="cv-route-text"><span>${title}</span>`
  + `<span class="cv-route-small">${small}</span></span><span class="cv-stop-do">${beside}<button class="btn small" ${CARD.action}="${action}"${off ? ' disabled' : ''}>${button}</button></span></div>`;

/**
 * Merge was pressed and the base has commits the branch doesn't: brought in first (Merge is pressed again after), or merged as it is.
 * @param {Work} work
 * @param {boolean} off
 * @param {boolean} always the setting's checkbox is ticked
 */
const asksUpdateHtml = (work, off, always) => `<div class="cv-stop" role="alert"><div class="cv-stop-title">${escapeHtml(behindLine(work))}</div>`
  + wayHtml(CARD_DO.updateFirst, 'Update', 'Update the branch first', 'The new commits come into it. Nothing is merged yet.', off,
    `<label class="cv-stop-always"><input type="checkbox" ${CARD.always}${always ? ' checked' : ''}> ${ALWAYS_UPDATE}</label>`)
  + `${wayHtml(CARD_DO.mergeAsIs, 'Merge', 'Merge without updating', 'The branch stays as the agent left it.', off)}</div>`;

/**
 * A merge refused over uncommitted files in the repository's folder: why, the files, and each way on with its button.
 * @param {string} why
 * @param {InTheWay} inTheWay
 * @param {boolean} off
 */
function inTheWayHtml(why, { files, canStash }, off) {
  const { shown, more } = foldFiles(files.map(path => ({ path, added: 0, removed: 0 })));
  return `<div class="cv-stop" role="alert"><div class="cv-stop-title">Uncommitted changes are in the way</div><div class="cv-stop-why">${escapeHtml(why.trim())}</div>`
    + `<div class="cv-done-files">${shown.map(f => fileRow(f)).join('')}</div>${more ? `<div class="cv-stop-why">and ${count(more, 'more file')}</div>` : ''}`
    + wayHtml(CARD_DO.commitMerge, 'Commit and merge', 'Commit them for the merge', 'Only these files, in one commit.', off)
    + (canStash ? wayHtml(CARD_DO.stashMerge, 'Stash and merge', 'Stash them for the merge', 'They are put back after it, still uncommitted.', off) : '')
    + `${wayHtml(CARD_DO.openRepo, OPEN_IN_GIT, 'Commit them first', 'Then merge again.', off)}</div>`;
}

/**
 * Why the card's last button couldn't do what it says (git's or GitHub's own words): on the card, over its buttons,
 * until the next one is pressed. inTheWay: uncommitted files a merge was refused over, shown with what to do about them.
 * @param {string | null | undefined} failed
 * @param {InTheWay | null} [inTheWay]
 * @param {boolean} [off] another button's work is under way
 */
export function failedHtml(failed, inTheWay = null, off = false) {
  if (!failed) return '';
  return inTheWay ? inTheWayHtml(failed, inTheWay, off) : `<div class="cv-done-failed" role="alert">${escapeHtml(failed.trim())}</div>`;
}

/**
 * The card's first line: the mark, who, what, and how it stands.
 * @param {string} icon
 * @param {string} who
 * @param {string} job
 * @param {string} says
 */
export const topHtml = (icon, who, job, says) => `<div class="cv-done-top">${icon}<span class="cv-done-who">${escapeHtml(who)}</span><span class="cv-done-job">${escapeHtml(job)}</span>`
  + `<span class="cv-done-state">${escapeHtml(says)}</span></div>`;

/** @param {WorkFile} f */
const linesHtml = f => `<span class="cv-done-lines">${f.added ? `<span class="cv-done-add">+${f.added}</span>` : ''}${f.removed ? ` <span class="cv-done-del">-${f.removed}</span>` : ''}</span>`;

/** A file named only. @param {WorkFile} f */
const fileRow = f => `<span class="cv-done-file" title="${escapeHtml(f.path)}">${escapeHtml(f.path)}</span>${linesHtml(f)}`;

/** A file of the branch: a click shows its changes in Git. @param {WorkFile} f @param {string} [name] */
const fileLink = (f, name = f.path) => `<button class="cv-done-file" ${CARD.file}="${escapeHtml(placeOf(f.path))}" title="${escapeHtml(f.path)}\n${OPEN_IN_GIT}">${escapeHtml(name)}</button>${linesHtml(f)}`;

/** Every file's changes in Git, beside the list. */
const OPEN_ALL = `<button class="link-btn" ${CARD.action}="${DO.see}">${OPEN_IN_GIT}</button>`;

/** The lines of every file together. @param {{ added: number, removed: number }} totals */
const totalsHtml = ({ added, removed }) => `<span class="cv-done-lines"><span class="cv-done-add">+${thousands(added)}</span>${removed ? ` <span class="cv-done-del">-${thousands(removed)}</span>` : ''}</span>`;

/**
 * The open list by folder, a folder folds; only the files whose path has the filter.
 * @param {WorkFile[]} files
 * @param {string} filter
 * @param {Set<string>} folded
 */
export function allFilesListHtml(files, filter, folded) {
  const groups = filesByFolder(files, filter);
  if (!groups.length) return '<div class="cv-done-none">No file matches.</div>';
  return groups.map(g => {
    const open = !folded.has(g.folder);
    const head = g.folder ? `<button class="cv-done-folder${open ? ' open' : ''}" ${CARD.folder}="${escapeHtml(g.folder)}">${CHEVRON_DOWN}`
      + `<span class="cv-done-file">${escapeHtml(g.folder)}</span><span class="cv-done-count">${g.files.length} file${g.files.length === 1 ? '' : 's'}</span></button>` : '';
    return `${head}${open ? `<div class="cv-done-files${g.folder ? ' in' : ''}">${g.files.map(f => fileLink(f, f.name)).join('')}</div>` : ''}`;
  }).join('');
}

/**
 * The branch's files: a line with how many and the Git window beside it, which opens the list. A long one has a filter,
 * and scrolls inside the card.
 * @param {CardView} v
 */
function filesHtml({ work: { files }, filesOpen, filter, folded }) {
  if (!files.length) return '';
  const { more, ...totals } = foldFiles(files);
  const head = `<div class="cv-done-changed"><button class="cv-done-toggle" ${CARD.action}="${CARD_DO.files}" aria-expanded="${filesOpen}">${ICONS.rowChevron}<span>${count(files.length, 'changed file')}</span></button>`
    + `${totalsHtml(totals)}${OPEN_ALL}</div>`;
  if (!filesOpen) return head;
  if (!more) return `${head}<div class="cv-done-files in">${files.map(f => fileLink(f)).join('')}</div>`;
  return `${head}<input class="field small" ${CARD.filter} value="${escapeHtml(filter)}" placeholder="Filter files" spellcheck="false" aria-label="Filter files">`
    + `<div class="${CARD.list}">${allFilesListHtml(files, filter, folded)}</div>`;
}

/**
 * A field that opens a menu, in the app's dropdown look.
 * @param {string} pick
 * @param {string} text
 * @param {boolean} off
 */
export const fieldHtml = (pick, text, off) => `<button type="button" class="field dropdown small" ${CARD.pick}="${pick}"${off ? ' disabled' : ''}>`
  + `<span class="dropdown-label">${escapeHtml(text)}</span><span class="dropdown-chevron">${CHEVRON_DOWN}</span></button>`;

/**
 * A way in the list: its mark, what it is and means, and its own fields when it has them.
 * @param {CardView} v
 * @param {string} route
 */
function routeHtml(v, route) {
  const picked = route === v.route;
  const row = rowOf(route, v.into);
  const into = route === ROUTE.merge ? ` ${fieldHtml(PICK.into, v.into, v.acting)}` : '';
  const field = route === ROUTE.merge ? fieldHtml(PICK.kind, KIND_WORD[v.kind] ?? v.kind, v.acting) : route === ROUTE.review ? fieldHtml(PICK.reviewer, v.reviewer, v.acting) : '';
  const options = field ? `<span class="cv-route-opt">${field}</span>` : '';
  return `<label class="cv-route${picked ? ' on' : ''}"><input type="radio" name="cv-route-${escapeHtml(v.id ?? '')}" ${CARD.route}="${route}"${picked ? ' checked' : ''}${v.acting ? ' disabled' : ''}>`
    + `<span class="cv-route-text"><span class="cv-route-title">${escapeHtml(row.title)}${into}</span><span class="cv-route-small">${escapeHtml(row.small)}</span></span>${options}</label>`;
}

/**
 * The card's buttons: See the changes and Discard on the left, the picked way's on the right (a merge's two: Merge and
 * close, and Merge, which keeps the terminal); asking the agent to commit first when files aren't committed.
 * @param {CardView} v
 */
function buttonsHtml(v) {
  const off = v.acting ? ' disabled' : '';
  const button = (/** @type {string} */ action, /** @type {string} */ text, primary = false) =>
    `<button class="btn small${primary ? ' primary' : ''}" ${CARD.action}="${action}"${off}>${escapeHtml(text)}</button>`;
  const at = { state: v.state, base: v.into, agent: v.agent };
  const commit = v.state === DONE.uncommitted ? button(DO.commit, labelOf(DO.commit, at)) : '';
  const close = v.routes.length ? closeButtonOf(v.route, at) : '';
  const goClose = close ? button(CARD_DO.goClose, close) : '';
  const go = v.routes.length ? button(CARD_DO.go, buttonOf(v.route, at), true) : '';
  return `<div class="cv-done-acts">${button(DO.see, labelOf(DO.see, at))}${button(DO.discard, 'Discard')}<span class="cv-done-gap"></span>${commit}${goClose}${go}</div>`;
}

/**
 * The card while a merge runs: the ways and buttons give way to its steps, the one under way with a spinner.
 * @param {string} branch
 * @param {string} job what the branch holds
 * @param {{ steps: string[], at: number }} progress
 * @param {string} [says] the word at its end
 */
export function progressHtml(branch, job, { steps, at }, says = '') {
  const mark = (/** @type {number} */ i) => i < at ? ICONS.tick : i === at ? '<span class="cv-step-spin"></span>' : '<span class="cv-step-dot"></span>';
  const rows = steps.map((step, i) => `<div class="cv-step${i < at ? ' done' : i === at ? ' now' : ''}">${mark(i)}<span>${escapeHtml(step)}</span></div>`).join('');
  return `<div class="cv-done working">${topHtml(ICONS.git, branch, job, says)}<div class="cv-steps">${rows}</div></div>`;
}

/**
 * The card while the merge that brings the base in is under way in the worktree (Resolve in Git), until it's committed
 * or aborted: the way back to it, or the agent goes on with it.
 * @param {{ work: Work, branch: string, agent: string, acting: boolean, failed: string | null }} v
 */
export function mergingHtml({ work, branch, agent, acting, failed }) {
  const button = (/** @type {string} */ action, primary = '') => `<button class="btn small${primary}" ${CARD.action}="${action}"${acting ? ' disabled' : ''}>`
    + `${escapeHtml(labelOf(action, { state: DONE.conflicts, base: work.base, agent }))}</button>`;
  return `<div class="cv-done conflicts">${topHtml(ICONS.git, branch, summary(work), 'Merging')}<div class="cv-done-said">${escapeHtml(mergingLine(work.base))}</div>${failedHtml(failed)}`
    + `<div class="cv-done-acts"><span class="cv-done-gap"></span>${button(DO.finishMerge)}${button(DO.resolve, ' primary')}</div></div>`;
}

/**
 * The card when git couldn't say what the branch holds: why, and another look.
 * @param {string} branch
 * @param {string} message git's own words
 * @param {boolean} acting
 */
export function lostHtml(branch, message, acting) {
  const button = (/** @type {string} */ action, /** @type {string} */ text, primary = '') => `<button class="btn small${primary}" ${CARD.action}="${action}"${acting ? ' disabled' : ''}>${text}</button>`;
  return `<div class="cv-done lost">${topHtml(ICONS.git, branch, 'Couldn’t read what it holds', '')}${failedHtml(message)}`
    + `<div class="cv-done-acts">${button(CARD_DO.lookAgain, 'Try again', ' primary')}${button(DO.keep, 'Keep working')}</div></div>`;
}

/**
 * The card while it asks where the work goes.
 * @param {CardView} v
 */
export function askingHtml(v) {
  const top = topHtml(ICONS.git, v.branch, summary(v.work), stateWord(v.state));
  const said = v.summary ? `<div class="cv-done-summary">${plainWordsHtml(v.summary)}</div>` : '';
  const link = (/** @type {string} */ action, look = 'link-btn') => `<button class="${look}" ${CARD.action}="${action}"${v.acting ? ' disabled' : ''}>`
    + `${escapeHtml(labelOf(action, { state: v.state, base: v.into, agent: v.agent }))}</button>`;
  // A merge that would conflict: Resolve in Git starts it in the worktree, for the Git window's resolver.
  const resolve = v.state === DONE.conflicts ? link(DO.resolve, 'btn small') : '';
  const warn = v.warn ? `<div class="cv-done-warn"><span>${escapeHtml(v.warn)}</span>${resolve}</div>` : '';
  const asks = v.asksUpdate ? asksUpdateHtml(v.work, v.acting, !!v.alwaysUpdate) : '';
  const behind = v.behind && !asks ? `<div class="cv-done-behind">${escapeHtml(v.behind)}${link(DO.updateBranch)}</div>` : '';
  const routes = v.routes.length ? `<div class="cv-done-ask">Where does the work go?</div><div class="cv-routes">${v.routes.map(r => routeHtml(v, r)).join('')}</div>` : '';
  return `<div class="cv-done ${v.state}">${top}${said}${filesHtml(v)}${warn}${behind}${routes}${asks}${failedHtml(v.failed, v.inTheWay, v.acting)}${buttonsHtml(v)}</div>`;
}
