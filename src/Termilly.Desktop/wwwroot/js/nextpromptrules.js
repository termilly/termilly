// @ts-check
// Where a chat's next prompt goes, as rules: to the agent here, or to a new one in a worktree of its own, started from
// this chat (js/nextprompt.js draws the choice, js/sentprompts.js sends, js/sentlines.js shows what was sent). When the
// box offers it, what each choice says, how a sent prompt stands, and what the agent here is told of a merge. No DOM.

import { SETTING_VALUES, AGENT_STATE } from './constants.js';
import { STATE_WORD } from './statewords.js';

/** What happens once a prompt went to a new agent (C#'s SettingValues.AfterSending), in the menu's order. */
export const AFTER = SETTING_VALUES.afterSending;
export const AFTER_ROWS = Object.freeze([
  { value: AFTER.stay, label: 'Stay here', detail: 'Back to This folder' },
  { value: AFTER.keep, label: 'Stay here, keep New worktree on', detail: 'The next prompt opens another agent' },
  { value: AFTER.go, label: 'Go to the new agent', detail: 'Its chat opens' },
]);

/** What the new agent knows: this chat's conversation, or only its prompt. */
export const KNOWS = Object.freeze({ conversation: 'conversation', prompt: 'prompt' });

/** The new place's name; the folder's is worksinrules.js's. */
export const NEW_WORKTREE = 'New worktree';
/** The branch a repository is on when none is checked out. */
const NO_BRANCH = 'this commit';

/**
 * Whether a chat's next prompt can go to a new agent: once its own agent had a prompt (the first one places the agent
 * itself, js/worksin.js), in a repository on this computer. Not in a team run or a worker, which work for another agent.
 * @param {{ agent: string | null, remote: boolean, team: boolean, worker: boolean, inRepo: boolean, prompted: boolean }} at
 */
export const nextOffered = at => !!at.agent && at.prompted && at.inRepo && !at.remote && !at.team && !at.worker;

/**
 * What the new agent knows: as picked, the conversation unless said otherwise, where the agent can copy it.
 * @param {string | null | undefined} picked
 * @param {boolean} canCopy
 */
export const knowsOf = (picked, canCopy) => (canCopy && picked !== KNOWS.prompt ? KNOWS.conversation : KNOWS.prompt);

/** What the box says over the text while its prompt goes to a new agent. @param {string} knows */
export const goesText = knows => (knows === KNOWS.conversation ? 'Opens a new agent that knows this conversation' : 'Opens a new agent that starts fresh');

/** @param {number} count */
export const copyText = count => `Copy ${count} uncommitted file${count === 1 ? '' : 's'}`;

/**
 * The uncommitted files by kind, as the Git window tells them apart; empty for none.
 * @param {{ changed?: number, untracked?: number, newFolders?: number, conflicted?: number }} repo changed: all of them;
 *   newFolders: untracked ones, each counted once however many files it has
 */
export function kindsText({ changed = 0, untracked = 0, newFolders = 0, conflicted = 0 }) {
  const kinds = [[changed - untracked - newFolders - conflicted, 'changed'], [untracked, 'untracked'],
    [newFolders, `new folder${newFolders === 1 ? '' : 's'}`], [conflicted, 'in conflict']];
  return kinds.filter(([count]) => Number(count) > 0).map(([count, kind]) => `${count} ${kind}`).join(', ');
}

/** The branch a new worktree starts from, as said. @param {string | null | undefined} branch */
export const fromBranch = branch => branch || NO_BRANCH;

/** How a sent prompt's agent stands. */
export const SENT = Object.freeze({ starting: 'starting', working: 'working', needs: 'needs', done: 'done', merged: 'merged', stopped: 'stopped', failed: 'failed', closed: 'closed' });

/** The states of an agent that isn't at it, nor failed. @type {ReadonlySet<string | undefined>} */
const RESTS = new Set([AGENT_STATE.idle, AGENT_STATE.done, AGENT_STATE.attention]);

/**
 * How a sent prompt's agent stands. open: its terminal is there; starting: it hasn't got the prompt yet; asks: a question
 * shows on its screen; state: its agent's (none: no agent runs there).
 * @param {{ open: boolean, starting: boolean, failed: boolean, asks: boolean, state: string | null, merged: boolean }} at
 */
export function sentState({ open, starting, failed, asks, state, merged }) {
  if (!open) return merged ? SENT.merged : SENT.closed;
  if (state === AGENT_STATE.needsInput || (starting && asks)) return SENT.needs;
  if (starting) return SENT.starting;
  if (state === AGENT_STATE.working) return SENT.working;
  if (merged) return SENT.merged;
  if (failed) return SENT.failed;
  return state && RESTS.has(state) ? SENT.done : SENT.stopped;
}

/** @type {Readonly<Record<string, string>>} */
const SENT_WORD = Object.freeze({ ...STATE_WORD, [SENT.starting]: 'Starting', [SENT.needs]: 'Needs you', [SENT.failed]: 'Prompt not sent' });

/**
 * That state in words; how long it has worked is counted beside it.
 * @param {string} state
 * @param {string | null | undefined} into the branch it was merged into
 */
export function sentText(state, into) {
  if (state === SENT.merged) return `Merged into ${into || 'its branch'}`;
  return SENT_WORD[state] ?? STATE_WORD.stopped;
}

/**
 * Where sent prompts stand in their chat: each before the first line written after it, of those drawn. In one pass, as
 * the chat is drawn several times a second while its agent works.
 * @template {{ at: number }} T
 * @param {{ key: string, at?: number | null }[]} lines
 * @param {T[]} sent oldest first
 * @param {(key: string) => string | undefined} partOf the drawn part a line is, by its key
 * @returns {{ before: Map<string, T[]>, end: T[] }} before: by the part's key; end: those after every line
 */
export function placesOf(lines, sent, partOf) {
  /** @type {Map<string, T[]>} */
  const before = new Map();
  /** @type {T[]} */
  let waiting = [];
  let next = 0;
  for (const line of lines) {
    if (next === sent.length && !waiting.length) break;
    while (line.at != null && next < sent.length && sent[next].at < line.at) waiting.push(sent[next++]);
    const part = waiting.length ? partOf(line.key) : undefined;
    if (part === undefined) continue;
    before.set(part, [...(before.get(part) ?? []), ...waiting]);
    waiting = [];
  }
  return { before, end: [...waiting, ...sent.slice(next)] };
}

/**
 * The lines of a new agent's own chat: from its first prompt on. Those of the conversation it was given come before,
 * with the times they had (Claude Code copies them into its session file).
 * @template {{ at?: number | null }} T
 * @param {T[]} lines
 * @param {number} from
 * @returns {T[]}
 */
export function ownLines(lines, from) {
  const first = lines.findIndex(line => line.at != null && line.at >= from);
  return first < 0 ? [] : first ? lines.slice(first) : lines;
}

/**
 * The same for the chat of a new agent that was given a conversation: another one resumed there later shows whole. Notes
 * the session its own chat is in, once it has a line.
 * @template {{ at?: number | null }} T
 * @param {{ knows: string, at: number, session?: string }} from
 * @param {string | null | undefined} session the one the lines are of
 * @param {T[]} lines
 */
export function ownChat(from, session, lines) {
  if (from.knows !== KNOWS.conversation || (from.session && from.session !== session)) return lines;
  const own = ownLines(lines, from.at);
  if (own.length && session) from.session = session;
  return own;
}

/** What the agent here is told with the next prompt, and how it is found there to leave it out of the chat. */
const MERGED_START = '[Termilly] Merged since your last message: ';
const MERGED_END = '. Files here may have changed: read them again before you edit them.';
const APART = '\n\n';

/**
 * A prompt with a note on what was merged since the last one; the prompt itself when nothing was.
 * @param {string} text
 * @param {{ branch: string, base: string, commits: number }[]} merges
 */
export function withMergedNote(text, merges) {
  if (!merges.length) return text;
  const each = merges.map(m => `${m.branch} into ${m.base} (${m.commits} commit${m.commits === 1 ? '' : 's'})`);
  return `${text}${APART}${MERGED_START}${each.join(', ')}${MERGED_END}`;
}

/** A prompt as the chat shows it: without that note. @param {string} text */
export function withoutMergedNote(text) {
  const at = text.lastIndexOf(APART + MERGED_START);
  const end = at < 0 ? -1 : text.indexOf(MERGED_END, at);
  return end < 0 ? text : text.slice(0, at) + text.slice(end + MERGED_END.length);
}
