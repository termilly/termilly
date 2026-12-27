// @ts-check
// Copies a chat's conversation to a new chat, whole or up to one of its prompts, in the same folder or a worktree of its
// own; and brings a copy's result back, as a summary put in the first chat's prompt box for the user to send. Words:
// js/handoverrules.js; js/sentlines.js shows the copies in their chat.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, runningAgent, tabTitle } from './store.js';
import { focusTab, focusedTab } from './panes.js';
import { agentKind } from './agentkinds.js';
import { AGENT_STATE } from './constants.js';
import { showToast, TOAST } from './toasts.js';
import { tabFolder, repoOf } from './gitstatus.js';
import { takesAlong } from './nextprompt.js';
import { KNOWS, fromBranch, withoutMergedNote } from './nextpromptrules.js';
import { withoutTasksNote } from './todomention.js';
import { worktreeBeside, openStarted, noteSent, hasStarted, readyForPrompt } from './sentprompts.js';
import { START_WAIT_MS, startsWith, keepPrompt } from './worktreemake.js';
import { SETUP_END } from './worktreesetup.js';
import { putPrompt, boxShows } from './agentbox.js';
import { chatPrompts } from './compact.js';
import { talkOf, writeSummary } from './chatsummary.js';
import { HOW, WORDS, backTask, backText } from './handoverrules.js';

/** @typedef {import('./compactlines.js').CompactLine} CompactLine */
/** @typedef {import('./chatsummary.js').Talk} Talk */

/** The most prompts looked through for the whole of one the chat shows only the start of (C#'s HandOverHandler). */
const MOST_PROMPTS = 50;
/** Who said a turn (C#'s Speaker). */
const YOU = 'you';
/** The summary has no box to go to: the first chat closed, or its agent asks something. */
const NOT_BACK = 'The summary couldn’t be put in the first chat. It is copied: paste it there.';

/** @param {Tab} tab */
const pageOf = tab => tab.view?.el.ownerDocument ?? document;
/** @param {Tab} tab @param {string} text */
const failed = (tab, text) => void showToast({ text, state: TOAST.failed }, pageOf(tab));

/**
 * Copies a chat to a new one, and goes there.
 * @param {Tab} tab
 * @param {{ away: boolean, line?: CompactLine | null }} how away: to a new worktree; line: the prompt it ends before,
 *   which waits in the new chat's box; none for all of it
 */
export async function copyChat(tab, { away, line = null }) {
  const talk = talkOf(tab);
  if (!talk) return;
  const text = line ? await promptText(talk, line) : '';
  const { place, problem: noPlace } = away ? await worktreeBeside(tab, text || tabTitle(tab), takesAlong(tab).copyFiles, text) : { place: null, problem: null };
  if (noPlace) return failed(tab, noPlace);
  if (away && (!place || place.end === SETUP_END.closed)) return;
  const folder = place?.made.path ?? tabFolder(tab);
  const { command, whole, problem } = await commandFor(tab, talk, { folder, away, before: line?.key ?? null });
  if (problem) return failed(tab, problem);
  const how = line ? HOW.earlier : HOW.copy;
  const branch = repoOf(tabFolder(tab))?.branch ?? null;
  const next = openStarted(tab, { profile: tab.profile, cwd: folder, command, place, goes: true }, { branch: fromBranch(place ? place.base : branch), knows: whole ? KNOWS.conversation : KNOWS.prompt, how });
  // A copy of an earlier part stands before the prompt it ends at.
  noteSent(tab, next, { prompt: line ? WORDS.copiedEarlier : WORDS.copied, agent: talk.agent, how, branch: branch ?? '', ...(line?.at ? { at: line.at - 1 } : {}) });
  await settle(tab, next, text);
}

/**
 * What starts the new chat: the agent's own command that copies, or, where it can't, a copy the host makes, resumed.
 * @param {Tab} tab
 * @param {Talk} talk
 * @param {{ folder: string | null, away: boolean, before: string | null }} where
 * @returns {Promise<{ command: string | null, whole: boolean, problem: string | null }>} whole: it has a conversation
 */
async function commandFor(tab, talk, { folder, away, before }) {
  const { fork, resume } = agentKind(talk.agent);
  if (!before && fork) return { command: fork(talk.session), whole: true, problem: null };
  const copied = await request(PAGE.handoverCopy, { agent: talk.agent, session: talk.session, folder, before });
  if (copied.problem) return { command: null, whole: false, problem: copied.problem };
  // Nothing came before that prompt: a new agent.
  if (!copied.session) return { command: startsWith(tab.profile, talk.agent), whole: false, problem: null };
  // Resumed in another folder an agent asks which one to work in; copied there it doesn't.
  return { command: (away && fork ? fork : resume)?.(copied.session) ?? null, whole: true, problem: null };
}

/**
 * Once the copy's agent is there: what was said before is the conversation it was given, and the prompt goes in its box.
 * @param {Tab} tab
 * @param {Tab} next
 * @param {string} text
 */
async function settle(tab, next, text) {
  const ready = await readyForPrompt(next, Date.now() + START_WAIT_MS);
  if (ready && next.startedFrom && !next.startedFrom.session) next.startedFrom.at = Date.now();
  hasStarted(tab, next);
  if (text && ready) putAside(next, text);
}

/** Puts a text in a chat's box; the keyboard stays where the user is. @param {Tab} tab @param {string} text */
function putAside(tab, text) {
  const inUse = focusedTab();
  putPrompt(tab, text, false);
  if (inUse && inUse !== tab) focusTab(inUse);
}

/**
 * A prompt as the user wrote it, whole where the chat shows only its start.
 * @param {Talk} talk
 * @param {CompactLine} line
 */
async function promptText(talk, line) {
  const own = (/** @type {string} */ text) => withoutTasksNote(withoutMergedNote(text));
  if (!line.cut) return own(line.text);
  const { turns } = await request(PAGE.handoverRecent, { ...talk, prompts: MOST_PROMPTS });
  return own(turns.find((/** @type {import('./handoverrules.js').Turn} */ turn) => turn.who === YOU && turn.text.startsWith(line.text))?.text ?? line.text);
}

/** The chat a copy came from, while its agent is there; null for a chat that isn't a copy. @param {Tab} tab */
export function firstChatOf(tab) {
  const from = tab.startedFrom;
  if (!from?.how || from.how === HOW.hand) return null;
  const first = state.tabs.get(from.parent);
  return first && runningAgent(first) ? first : null;
}

/** The copies whose summary is being written. @type {WeakSet<Tab>} */
const writing = new WeakSet();
/** @param {Tab} tab */
export const isWritingBack = tab => writing.has(tab);

/**
 * Brings a copy's result back: its agent sums it up out of sight, and that goes in the first chat's box.
 * @param {Tab} tab the copy
 */
export async function bringBack(tab) {
  const talk = talkOf(tab);
  if (!talk || !firstChatOf(tab) || writing.has(tab)) return;
  writing.add(tab);
  const note = showToast({ text: WORDS.writing, state: TOAST.running }, pageOf(tab));
  try {
    const summary = await writeSummary(talk, backTask(chatPrompts(tab)[0]?.line.text ?? ''));
    note.close();
    putBack(tab, backText(tabTitle(tab), summary));
  } catch (e) {
    note.update({ text: /** @type {Error} */ (e).message, state: TOAST.failed });
  } finally {
    writing.delete(tab);
  }
}

/** @param {Tab} tab the copy @param {string} text */
function putBack(tab, text) {
  const first = firstChatOf(tab);
  // Typed into its terminal while it asks something, it would answer that.
  if (!first || (!boxShows(first) && first.agent?.state === AGENT_STATE.needsInput)) return keepPrompt(text, NOT_BACK, pageOf(tab));
  // Still in the copy: they go where the summary is, to check it.
  if (focusedTab() === tab) {
    focusTab(first);
    putPrompt(first, text, false);
  } else putAside(first, text);
}
