// @ts-check
// The open GitHub issues gitissue: offers in the Chat view's box (js/issuemention.js): loaded through gh once each
// time the word is typed, while the picker already shows, so typing never waits on GitHub. GitHub's first page of
// them (its newest 50) is what's offered.

import { PAGE } from './protocol.js';
import { askGitHub, whyNoGitHub } from './github.js';
import { readGuides } from './guides.js';
import { GITHUB_ISSUE_STATE } from './constants.js';
import { issueChoice } from './issuemention.js';
import { NO_MATCHES } from './mentionpicker.js';

const TITLE = 'GitHub issues';
const LOADING = 'Loading issues…';
const NO_FOLDER = 'This terminal has no folder on this computer.';
const NO_REPO = 'This folder isn\'t in a git repository.';
const FIRST_PAGE = 1;

/**
 * The open issues of the repository a folder is in, as the picker lists them. GitHub's status is asked each time
 * (not the Git window's kept one), so signing in to gh meanwhile counts.
 * @param {string} folder
 * @returns {Promise<import('./mentionpicker.js').Choice[]>}
 */
async function openIssues(folder) {
  const root = await readGuides(folder);
  if (!root) throw new Error(NO_REPO);
  /** @type {import('./github.js').GitHubStatus} */
  const status = await askGitHub(PAGE.githubStatus, { root });
  if (!status.available) throw new Error(whyNoGitHub(status));
  /** @type {import('./github.js').IssuePage} */
  const page = await askGitHub(PAGE.githubIssues, { root, state: GITHUB_ISSUE_STATE.open, search: null, page: FIRST_PAGE });
  return page.issues.map(issueChoice);
}

/** The gitissue: word's issues for one prompt box. */
export class IssueMentions {
  /** Which folder and word the issues are for; null when the word is gone. @type {string | null} */
  key = null;
  /** Which loading is the newest: an answer to an older one is dropped, even for the same word typed again. */
  asked = 0;
  /** @type {import('./mentionpicker.js').Choice[] | null} */
  rows = null;
  empty = LOADING;

  /**
   * @param {import('./mentionpicker.js').MentionPicker} picker
   * @param {(folder: string) => Promise<import('./mentionpicker.js').Choice[]>} [load]
   */
  constructor(picker, load = openIssues) {
    this.picker = picker;
    this.load = load;
  }

  /**
   * Shows the issues for gitissue: at start, narrowed by what's typed after it; loads them the first time.
   * @param {string | null} folder null when the terminal has none on this computer
   * @param {number} start
   * @param {string} typed
   */
  offer(folder, start, typed) {
    const key = `${folder}\n${start}`;
    if (this.key !== key) {
      this.key = key;
      this.rows = null;
      this.empty = folder ? LOADING : NO_FOLDER;
      if (folder) this.fetch(folder, ++this.asked);
    }
    this.picker.show(TITLE, this.rows ?? [], start, typed, this.empty, !this.rows && !!folder);
  }

  /** The word is gone: typed again, the issues load anew. */
  forget() {
    this.key = null;
    this.asked++;
  }

  /** @param {string} folder @param {number} asked */
  async fetch(folder, asked) {
    /** @type {import('./mentionpicker.js').Choice[]} */
    let rows = [];
    let empty = NO_MATCHES;
    try {
      rows = await this.load(folder);
    } catch (e) {
      // The host's answers and the reasons above are plain Errors; a TypeError or the like is a bug, not a reason.
      if (!(e instanceof Error) || e.constructor !== Error) throw e;
      empty = e.message;
    }
    if (asked !== this.asked) return;
    this.rows = rows;
    this.empty = empty;
    this.picker.fill(rows, empty);
  }
}
