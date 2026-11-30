// @ts-check
// A folder's open GitHub issues for a new run's start page (js/teamstart.js), apart from the Git window's own list
// (js/gitissues.js), which shows another repository, state and page.

import { PAGE } from './protocol.js';
import { askGitHub, gitHubOf, whyNoGitHub } from './github.js';
import { GITHUB_ISSUE_STATE } from './constants.js';

/** The issues to pick from: the first page of the open ones matching the search, or why there are none. */
export const pickIssues = {
  /** @type {import('./github.js').IssueRow[]} */ list: [],
  loaded: false,
  /** @type {string | null} */ error: null,
};

/** Which loading is the newest: an answer to an older one (another folder or search) is dropped. */
let asked = 0;

/** Forgets the issues listed (another folder was typed): an answer on its way is dropped. */
export function forgetPickIssues() {
  asked++;
  Object.assign(pickIssues, { list: [], loaded: false, error: null });
}

/**
 * Loads a repository's open issues that match the search. False when a newer loading came meanwhile and this one's
 * answer was dropped.
 * @param {string} root
 * @param {string} search
 */
export async function loadPickIssues(root, search) {
  const mine = ++asked;
  Object.assign(pickIssues, { list: [], loaded: false, error: null });
  /** @type {Partial<typeof pickIssues>} */
  let now;
  try {
    const github = root ? await gitHubOf(root) : null;
    if (!github?.available) now = { error: github ? whyNoGitHub(github) : 'Pick the folder first.' };
    else now = { list: (await askGitHub(PAGE.githubIssues, { root, state: GITHUB_ISSUE_STATE.open, search: search.trim() || null, page: 1 })).issues };
  } catch (e) {
    now = { error: /** @type {Error} */ (e).message };
  }
  if (mine !== asked) return false;
  Object.assign(pickIssues, { list: [], error: null, ...now, loaded: true });
  return true;
}
