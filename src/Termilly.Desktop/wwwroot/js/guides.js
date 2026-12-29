// @ts-check
// Agent guides in use (rules: js/guiderules.js): the user's from Settings, a repository's own from its
// .termilly/guides (RepoGuides.cs), read again each time an agent is about to start, so a pull or an editor's change
// counts from the next agent. Callers read a folder's guides first (readGuides), then take each kind's text.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, isRemote } from './store.js';
import { GUIDE, guideText, worktreeLine } from './guiderules.js';

/** A repository's guides, by its folder. @type {Map<string, Record<string, string>>} */
const byRoot = new Map();
/** How long after the last key a repository's guide is written. */
const SAVE_DELAY_MS = 500;
/**
 * Repository guides typed but not written yet, by folder and kind: they count over what's read meanwhile (an agent
 * starting gets what the user sees), and each has its own wait, so typing in one doesn't hold another back.
 * @type {Map<string, { root: string, kind: string, text: string, timer?: ReturnType<typeof setTimeout> }>}
 */
const unsaved = new Map();
const unsavedKey = (/** @type {string} */ root, /** @type {string} */ kind) => `${root}\n${kind}`;
/** How many guides were written: a read that started before one was may hold the file from before it. */
let written = 0;
/** The repository a folder is in (null: none), as last read. @type {Map<string, string | null>} */
const rootOf = new Map();

/**
 * Reads the guides of the repository a folder is in; its repository's folder, or null when it's in none.
 * @param {string | null | undefined} folder
 * @returns {Promise<string | null>}
 */
export async function readGuides(folder) {
  if (!folder) return null;
  const before = written;
  const found = await request(PAGE.repoguidesGet, { folder });
  // A guide was written while this read: read again, so a Reset or an edit isn't undone by the file from before it.
  if (written !== before) return readGuides(folder);
  rootOf.set(folder, found.root);
  if (found.root) {
    const typed = [...unsaved.values()].filter(u => u.root === found.root).map(u => [u.kind, u.text]);
    byRoot.set(found.root, { ...found.guides, ...Object.fromEntries(typed) });
  }
  return found.root;
}

/**
 * A repository's own guide of a kind, as last read; null when it has none.
 * @param {string | null} root
 * @param {string} kind
 */
export const repoGuide = (root, kind) => (root && byRoot.get(root)?.[kind]) || null;

/**
 * The text an agent in a folder gets for a kind of guide: the repository's own, else the user's, else ours. Read the
 * folder's guides first (readGuides).
 * @param {string} kind
 * @param {string | null | undefined} folder
 */
export const guideNow = (kind, folder) => guideText({ kind, edit: state.settings.agents.guides?.[kind] ?? null, repo: repoGuide(folder ? rootOf.get(folder) ?? null : null, kind) });

/**
 * The texts for some kinds of guide, for an agent in a folder, read afresh.
 * @param {string | null | undefined} folder
 * @param {readonly string[]} kinds
 */
export async function guidesFor(folder, kinds) {
  await readGuides(folder);
  return kinds.map(kind => guideNow(kind, folder));
}

/**
 * An agent's guides, read afresh: the kinds asked for, and in a worktree that one's and where it is (its folder, its
 * branch, and the branch it was made from).
 * @param {readonly string[]} kinds
 * @param {string | null | undefined} folder
 * @param {{ path: string, branch: string, base?: string | null, unnamed?: boolean, firstWords?: boolean } | null | undefined} wt
 * @returns {Promise<string[]>}
 */
export async function agentGuides(kinds, folder, wt) {
  const texts = await guidesFor(folder, wt ? [...kinds, GUIDE.worktree] : kinds);
  return wt ? [...texts, worktreeLine({ folder: wt.path, branch: wt.branch, base: wt.base ?? null, unnamed: wt.unnamed || wt.firstWords })] : texts;
}

/**
 * Whether a terminal's guides are typed after its agent's first prompt: only where Termilly can't give them as it starts
 * (js/guidesatstart.js), on a server or with the agents' hooks off as its shell
 * started (a change of the setting reaches the terminals started after it). A paired computer's agent has that one's.
 * @param {Tab} tab
 */
export const typesGuides = tab => !tab.virtual && (isRemote(tab) || !!tab.agent?.remote || !(tab.hooksOn ?? state.settings.agents.integration));

/**
 * The guides of an agent in its own terminal: every agent's, and in a worktree that one's.
 * @param {Tab} tab
 */
export const firstGuides = tab => agentGuides([GUIDE.every], tab.worktree?.path ?? tab.agent?.folder ?? tab.cwd ?? tab.startCwd ?? null, tab.worktree);

/** @param {string} root @param {string} kind @param {string} text */
const keepRepoGuide = (root, kind, text) => void byRoot.set(root, { ...byRoot.get(root), [kind]: text });

/**
 * A repository's guide as it's being typed: in use at once, its file written a moment after the last key.
 * @param {string} root
 * @param {string} kind
 * @param {string} text
 * @param {(error: string) => void} failed told when the file couldn't be written
 */
export function saveRepoGuideSoon(root, kind, text, failed) {
  keepRepoGuide(root, kind, text);
  const key = unsavedKey(root, kind);
  clearTimeout(unsaved.get(key)?.timer);
  const timer = setTimeout(() => void saveRepoGuide(root, kind, text).then(error => error && failed(error)), SAVE_DELAY_MS);
  unsaved.set(key, { root, kind, text, timer });
}

/**
 * Writes one of a repository's guides (no text: its file goes); the error's message when it couldn't be written.
 * @param {string} root
 * @param {string} kind
 * @param {string} text
 * @returns {Promise<string | null>}
 */
export async function saveRepoGuide(root, kind, text) {
  // Written now: a wait for an earlier text of it (Reset while typing) would write that one back.
  const key = unsavedKey(root, kind);
  clearTimeout(unsaved.get(key)?.timer);
  const entry = { root, kind, text };
  unsaved.set(key, entry);
  keepRepoGuide(root, kind, text);
  const saved = await request(PAGE.repoguidesSave, { root, kind, text });
  written++;
  if (unsaved.get(key) === entry) unsaved.delete(key);
  return saved.error;
}
