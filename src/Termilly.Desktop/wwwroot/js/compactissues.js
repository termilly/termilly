// @ts-check
// The open GitHub issues gitissue: offers in the Chat view's box (js/issuemention.js). The picker shows at once with
// the list kept from the last time (per folder), while GitHub's newest page loads behind it, so typing never waits
// on GitHub. What's typed after the colon is also asked of GitHub once typing pauses (a number opens that issue, words
// search), because with many open issues the one you want may be past the newest page.

import { PAGE } from './protocol.js';
import { askGitHub, whyNoGitHub } from './github.js';
import { readGuides } from './guides.js';
import { GITHUB_ISSUE_STATE } from './constants.js';
import { issueChoice } from './issuemention.js';
import { NO_MATCHES } from './mentionpicker.js';
import { matchingChoices } from './todomention.js';

const TITLE = 'GitHub issues';
const LOADING = 'Loading issues…';
const NO_FOLDER = 'This terminal has no folder on this computer.';
const NO_REPO = 'This folder isn\'t in a git repository.';
const UPDATING = 'Updating…';
const SEARCHING = 'Searching GitHub…';
const FIRST_PAGE = 1;
/** How long typing pauses (ms) before GitHub is asked, so each key isn't a request. */
export const SEARCH_WAIT_MS = 400;
const NUMBER = /^#?(\d+)$/;
const STORE_KEY = 'termilly.gitissues:';

/**
 * @typedef {import('./mentionpicker.js').Choice} Choice
 * What reaches GitHub for one folder: its open issues' newest page, and what GitHub finds for the words typed.
 * @typedef {{ list: () => Promise<Choice[]>, find: (typed: string) => Promise<Choice[]> }} IssueSession
 * @typedef {{ open: (folder: string) => IssueSession }} IssueBackend
 * The lists kept from the last time, by folder.
 * @typedef {{ read: (folder: string) => Choice[] | null, write: (folder: string, rows: Choice[]) => void }} IssueStore
 */

/** @type {IssueStore} */
export const localIssueStore = {
  read(folder) {
    try {
      const rows = JSON.parse(localStorage.getItem(STORE_KEY + folder) ?? 'null');
      return Array.isArray(rows) ? rows : null;
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof DOMException) return null;
      throw e;
    }
  },
  write(folder, rows) {
    try {
      localStorage.setItem(STORE_KEY + folder, JSON.stringify(rows));
    } catch (e) {
      // A full store only costs the next time its head start.
      if (!(e instanceof DOMException)) throw e;
    }
  },
};

/**
 * The repository a folder is in, once GitHub is usable there (asked each time the word is typed, so signing in to gh
 * meanwhile counts). Rejects with the reason in words.
 * @param {string} folder
 */
async function connect(folder) {
  const root = await readGuides(folder);
  if (!root) throw new Error(NO_REPO);
  /** @type {import('./github.js').GitHubStatus} */
  const status = await askGitHub(PAGE.githubStatus, { root });
  if (!status.available) throw new Error(whyNoGitHub(status));
  return root;
}

/** @type {IssueBackend} */
export const githubIssues = {
  open(folder) {
    const root = connect(folder);
    root.catch(() => {}); // each ask below reports it; this only keeps an unasked one from being an unhandled rejection
    /** @param {string | null} search */
    const page = async search => {
      /** @type {import('./github.js').IssuePage} */
      const answer = await askGitHub(PAGE.githubIssues, { root: await root, state: GITHUB_ISSUE_STATE.open, search, page: FIRST_PAGE });
      return answer.issues.map(issueChoice);
    };
    return {
      list: () => page(null),
      async find(typed) {
        const number = NUMBER.exec(typed.trim());
        if (!number) return page(typed.trim());
        return [issueChoice(await askGitHub(PAGE.githubIssue, { root: await root, number: Number(number[1]) }))];
      },
    };
  },
};

/** The gitissue: word's issues for one prompt box. */
export class IssueMentions {
  /** Which folder and word the issues are for; null when the word is gone. @type {string | null} */
  key = null;
  /** The kept or loaded list of the folder's newest issues. @type {Choice[] | null} */
  rows = null;
  empty = LOADING;
  /** What GitHub found for the words typed so far. @type {Choice[]} */
  found = [];
  typed = '';
  refreshing = false;
  searching = false;
  /** Why the last ask failed, while there are rows to show anyway. @type {string | null} */
  problem = null;
  timer = 0;
  /** The asks of this word; an answer of an older one is dropped, even for the same word typed again. @type {IssueSession | null} */
  session = null;

  /**
   * @param {import('./mentionpicker.js').MentionPicker} picker
   * @param {IssueBackend} [backend]
   * @param {IssueStore} [store]
   * @param {(run: () => void, ms: number) => number} [later]
   * @param {(timer: number) => void} [cancel]
   */
  constructor(picker, backend = githubIssues, store = localIssueStore, later = (run, ms) => window.setTimeout(run, ms), cancel = timer => clearTimeout(timer)) {
    this.picker = picker;
    this.backend = backend;
    this.store = store;
    this.later = later;
    this.cancel = cancel;
  }

  /**
   * Shows the issues for gitissue: at start, narrowed by what's typed after it. The list kept from last time shows
   * at once; the newest are loaded behind it, and what's typed is asked of GitHub when typing pauses.
   * @param {string | null} folder null when the terminal has none on this computer
   * @param {number} start
   * @param {string} typed
   */
  offer(folder, start, typed) {
    const key = `${folder}\n${start}`;
    if (this.key !== key) {
      this.reset();
      this.key = key;
      this.empty = folder ? LOADING : NO_FOLDER;
      if (folder) {
        this.rows = this.store.read(folder);
        this.session = this.backend.open(folder);
        this.refresh(folder, this.session);
      }
    }
    if (typed !== this.typed) this.typedNew(typed);
    // The picker shows all of these: narrowing by what's typed is done here, with what GitHub found added.
    this.picker.show(TITLE, this.visible(), start, '', this.empty, !this.rows && !!this.session, this.note());
  }

  /** The word is gone: typed again, the issues load anew. */
  forget() {
    this.key = null;
    this.reset();
  }

  reset() {
    this.cancel(this.timer);
    this.rows = null;
    this.found = [];
    this.session = null;
    this.typed = '';
    this.refreshing = this.searching = false;
    this.problem = null;
  }

  /** What GitHub found for the old words no longer counts; the new ones are asked once typing pauses. @param {string} typed */
  typedNew(typed) {
    this.cancel(this.timer);
    this.typed = typed;
    this.found = [];
    this.searching = false;
    const session = this.session;
    if (!typed.trim() || !session) return;
    this.searching = true;
    this.timer = this.later(() => this.search(session, typed), SEARCH_WAIT_MS);
  }

  /** The kept or loaded issues the typed words fit, then what GitHub found that they don't already hold. */
  visible() {
    const mine = matchingChoices(this.rows ?? [], this.typed);
    const known = new Set(mine.map(c => c.value));
    return [...mine, ...this.found.filter(c => !known.has(c.value))];
  }

  /** What the list says about what's still coming, or what went wrong. */
  note() {
    if (this.problem) return this.problem;
    if (this.searching) return SEARCHING;
    return this.refreshing && this.rows ? UPDATING : '';
  }

  fill() {
    this.picker.fill(this.visible(), this.empty, this.note());
  }

  /** @param {string} folder @param {IssueSession} session */
  async refresh(folder, session) {
    this.refreshing = true;
    try {
      const rows = await session.list();
      if (this.session !== session) return;
      this.rows = rows;
      this.store.write(folder, rows);
      this.empty = NO_MATCHES;
    } catch (e) {
      // The host's answers and the reasons above are plain Errors; a TypeError or the like is a bug, not a reason.
      if (!(e instanceof Error) || e.constructor !== Error) throw e;
      if (this.session !== session) return;
      if (this.rows) {
        this.problem = e.message;
      } else {
        this.rows = [];
        this.empty = e.message;
      }
    }
    this.refreshing = false;
    this.fill();
  }

  /** @param {IssueSession} session @param {string} typed */
  async search(session, typed) {
    /** @type {Choice[]} */
    let rows = [];
    let problem = null;
    try {
      rows = await session.find(typed);
    } catch (e) {
      if (!(e instanceof Error) || e.constructor !== Error) throw e;
      problem = e.message;
    }
    if (this.session !== session || typed !== this.typed) return;
    this.searching = false;
    this.problem = problem;
    this.found = rows;
    this.fill();
  }
}
