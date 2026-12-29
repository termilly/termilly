// @ts-check
// The Git window's History rows (js/gitwindow.js): each commit beside its piece of the graph (js/gitgraph.js), with
// its branches and tags, and what it's of: the checked-out branch, every branch (All branches, the repository's
// whole history) or one file or folder (its history, from a file's menu).

import { escapeHtml } from './ui.js';
import { graphRows, graphSvg, graphWidth, isMerge, withoutMerges } from './gitgraph.js';
import { ago } from './gitsearch.js';

/** @typedef {import('./gitsearch.js').Commit} Commit */

/** A History row's height: the graph's pieces meet from one row to the next (git.css .gw-graph-row). */
export const HISTORY_ROW_PX = 40;
/** The refs git marks the checked-out commit with. */
const HEAD_PREFIX = 'HEAD -> ';
export const HEAD_REF = 'HEAD';

/**
 * What History shows: every branch or the checked-out one, and a path's history when one is picked (null: all of
 * the repository's), and whether merges are listed. The rows and their graph are worked out again from the commits
 * loaded whenever they change.
 */
export const history = {
  all: false,
  /** @type {string | null} */
  path: null,
  merges: false,
  /** @type {{ listed: Commit[], rows: import('./gitgraph.js').GraphRow[], width: number, of: Commit[] | null, count: number, merges: boolean }} */
  graph: { listed: [], rows: [], width: 0, of: null, count: 0, merges: false },
};

/**
 * The commits listed of these and their graph, worked out once for each set (more loaded, new ones, merges shown or not).
 * @param {Commit[]} commits
 */
function graphOf(commits) {
  const g = history.graph;
  const { merges } = history;
  if (g.of !== commits || g.count !== commits.length || g.merges !== merges) {
    const rows = graphRows(merges ? commits : withoutMerges(commits));
    const listed = merges ? commits.slice() : commits.filter(c => !isMerge(c));
    history.graph = { listed, rows, width: graphWidth(rows), of: commits, count: commits.length, merges };
  }
  return history.graph;
}

/** The commits History lists, of those loaded. @param {Commit[]} commits */
export const listedCommits = commits => graphOf(commits).listed;

/** What a commit's row says when pointed at: all of its message's first line, its hash, author and time. @param {Commit} c */
const rowTitle = c => `${c.subject}\n${c.short}  ${c.author}  ${new Date(c.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;

/** @param {string[] | null | undefined} refs */
export const isHead = refs => !!refs?.some(r => r === HEAD_REF || r.startsWith(HEAD_PREFIX));

/**
 * Branch and tag chips on a commit: HEAD first and marked; its branch's name is in the title bar already.
 * @param {string[] | null | undefined} refs
 */
export function refChips(refs) {
  if (!refs?.length) return '';
  return refs.map(r => {
    if (r.startsWith(HEAD_PREFIX)) return `<span class="gw-ref head" title="The checked-out branch, ${escapeHtml(r.slice(HEAD_PREFIX.length))}">${HEAD_REF}</span>`;
    if (r === HEAD_REF) return '<span class="gw-ref head">HEAD</span>';
    if (r.startsWith('tag: ')) return `<span class="gw-ref is-tag">${escapeHtml(r.slice(5))}</span>`;
    if (r.startsWith('remote: ')) return `<span class="gw-ref remote">${escapeHtml(r.slice(8))}</span>`;
    return `<span class="gw-ref">${escapeHtml(r)}</span>`;
  }).join('');
}

/**
 * A commit's row in History, with the graph beside it; `at` is its place in the commits listed, `extra` what goes
 * after its subject (its checks' dot).
 * @param {Commit[]} commits the ones loaded
 * @param {number} at
 * @param {number} i the list's row index
 * @param {boolean} selected
 * @param {string} [extra]
 */
export function historyRowHtml(commits, at, i, selected, extra = '') {
  const g = graphOf(commits);
  const c = g.listed[at];
  const row = g.rows[at];
  const graph = row ? graphSvg(row, c.hash, g.width, HISTORY_ROW_PX, isHead(c.refs)) : '';
  return `<div class="cw-row gw-commit gw-graph-row${selected ? ' selected' : ''}" data-i="${i}" role="option" title="${escapeHtml(rowTitle(c))}" style="height:${HISTORY_ROW_PX}px">${graph}`
    + `<span class="gw-commit-text"><span class="gw-commit-main">${extra}<span class="gw-subject">${escapeHtml(c.subject || '(no message)')}</span>${refChips(c.refs)}</span>`
    + `<span class="gw-commit-meta"><span>${escapeHtml(c.author)}</span><span>${ago(c.date)}</span></span></span></div>`;
}

/** Which commits History lists: what its button's menu says (js/gitloaders.js), and its value of `all`. */
export const HISTORY_SCOPES = Object.freeze([
  Object.freeze({ label: 'Current branch', all: false }),
  Object.freeze({ label: 'All branches', all: true }),
]);
/** What turns merges on and off in the same menu. */
export const MERGES_LABEL = 'Show merges';
/** The choice made. */
export const historyScope = () => /** @type {typeof HISTORY_SCOPES[number]} */ (HISTORY_SCOPES.find(s => s.all === history.all));

/** What History's bar says, when it's one path's history: which one, and the way back. */
export const historyBarHtml = () => (history.path
  ? `<span class="gw-history-path" title="${escapeHtml(history.path)}">History of ${escapeHtml(history.path)}</span><button class="link-btn" data-history-whole>Whole repository</button>`
  : '');
