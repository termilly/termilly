// @ts-check
// Copying a chat and handing it to another agent, as rules (research/mockups/copy-hand-over): the words, a hand-over's
// steps, what goes along and what doesn't, and the text the new agent is given. js/chatcopy.js makes copies,
// js/handover.js hands over, js/chatpicker.js picks to whom. No DOM.

import { AGENT_KIND } from './constants.js';

/** How a chat came from another one: a copy of it, a copy up to one of its prompts, or its work handed over. */
/** hand: chats an older Termilly opened beside the first one; now the work goes on in the same chat. */
export const HOW = Object.freeze({ copy: 'copy', earlier: 'earlier', hand: 'hand' });

/** Set in the terminal of an agent that took over: its MCP server offers read_handover (Mcp.HandOver.cs). */
export const HANDED_ENV = 'TERMILLY_HANDED';
/** The API's method behind read_handover (C#'s ApiMethods.HandOverRead). */
export const HANDOVER_METHOD = 'handover_read';

/** A hand-over's steps in order, and what it is at besides: waiting for the turn to end, going back to the first agent. */
export const STEP = Object.freeze({ waits: 'waits', writing: 'writing', starting: 'starting', giving: 'giving', working: 'working', back: 'back' });

/**
 * The steps one goes through: without a conversation there's nothing to sum up, and without typed text either, nothing to give.
 * @param {{ talk: boolean, text: boolean }} has
 * @returns {string[]}
 */
export const stepsFor = ({ talk, text }) => [...(talk ? [STEP.writing] : []), STEP.starting, ...(talk || text ? [STEP.giving, STEP.working] : [])];

/**
 * How far it is: which step of how many, and the part of them that is over; null for what isn't one of them.
 * @param {string[]} steps
 * @param {string} step
 */
export function progressOf(steps, step) {
  const over = steps.indexOf(step);
  return over < 0 ? null : { at: over + 1, of: steps.length, done: over / steps.length };
}

/**
 * Whether the chat keeps the terminal covered while another agent takes it: what Termilly types there isn't the user's.
 * Not once the new agent asks something or shows a screen of its own, nor once the user has pressed Enter in it; covered
 * again as the brief is typed, unless it asks.
 * @param {{ to: string, runs: string | null, giving: boolean, asks: boolean, ownScreen: boolean, entered: boolean }} now
 *   to: the agent taking over; runs: the one running now; giving: the brief is being typed
 */
export const staysCovered = ({ to, runs, giving, asks, ownScreen, entered }) => !asks && (giving || runs !== to || (!ownScreen && !entered));

/** The words (approved 2026-12-27). */
export const WORDS = Object.freeze({
  copy: 'Copy to a new chat',
  folderDetail: 'Both agents change the same files',
  worktreeDetail: 'On a branch of its own',
  hand: 'Hand over to',
  handDetail: 'Another agent, with a summary',
  here: 'Copy to a new chat from here',
  hereDetail: 'What came before this prompt, with the prompt in the box',
  copied: 'Copied to a new chat',
  copiedEarlier: 'Copied from an earlier prompt',
  from: 'Copied from',
  backDetail: 'You check it there before it goes',
  writing: 'Writing the summary…',
  goAfter: 'Hand over after this turn',
  cancel: 'Cancel',
  again: 'Try again',
  close: 'Close',
  got: 'Handed over from',
  show: 'Show what it was given',
});

/** @param {string} agent its short name */
export const copyDetail = agent => `${agent}, with all of it so far`;
/** @param {string} agent */
export const cantCopy = agent => `${agent} can’t copy a conversation`;
/** @param {string} chat */
export const backLabel = chat => `Send a summary to “${chat}”`;
/** @param {string} agent */
export const goLabel = agent => `Hand over to ${agent}`;
/** What the balloon and the box say meanwhile. @param {string} agent */
export const handingTo = agent => `Handing over to ${agent}`;
/** @param {string} copy @param {string} summary */
export const backText = (copy, summary) => `From the copy “${copy}”:\n${summary}`;

/**
 * What the balloon says: a line in bold, and one under it.
 * @param {string} step one of STEP
 * @param {string | null} problem why it stopped; null while it goes on
 * @param {string} here the agent handing over
 * @param {string} to the one taking over
 * @returns {{ title: string, detail: string }}
 */
export function balloonWords(step, problem, here, to) {
  if (problem !== null) return { title: `Couldn’t hand over to ${to}`, detail: problem };
  const title = handingTo(to);
  switch (step) {
    case STEP.waits: return { title: `Hands over to ${to} when this turn ends`, detail: `${here} is still working` };
    case STEP.writing: return { title, detail: `${here} is writing the summary` };
    case STEP.back: return { title: `Going back to ${here}`, detail: `The work stays with ${here}` };
    case STEP.starting: return { title, detail: `Starting ${to}` };
    case STEP.working: return { title, detail: `${to} is working` };
    default: return { title, detail: `Giving ${to} the summary` };
  }
}

/** Why the new agent isn't there to take over. @param {string} agent */
export const didntStart = agent => `${agent} didn’t start`;
/** Why the first agent is still there. @param {string} agent */
export const didntClose = agent => `${agent} didn’t close`;

/** How many of the newest prompts go along whole. */
export const RECENT_PROMPTS = 6;

/**
 * What a chat has that goes along, or doesn't.
 * @typedef {{ typed: boolean, prompts: number, files: number, pictures: number, running: number }} Along prompts: all the
 *   chat has; running: commands still running
 */

const PICTURE = 'picture';
/** @param {number} count @param {string} one */
const counted = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;
/** @param {string[]} parts "a, b and c" */
const listed = parts => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '');

/**
 * What goes along and what doesn't, over the picker's button.
 * @param {Along} along
 */
export function alongText({ typed, prompts, files, pictures, running }) {
  const last = Math.min(prompts, RECENT_PROMPTS);
  const goes = [
    ...(typed ? ['what you typed'] : []), 'a summary',
    ...(last ? [last === 1 ? 'the last prompt' : `the last ${last} prompts`] : []),
    ...(files ? [counted(files, 'changed file')] : []),
  ];
  const stays = [...(pictures ? [counted(pictures, PICTURE)] : []), 'private reasoning', ...(running ? [counted(running, 'running command')] : [])];
  return `Goes along: ${listed(goes)}. Not: ${listed(stays)}.`;
}

/** What the agent that hands over is asked. On one line, with no double quote: it goes on a command line. */
export const HANDOVER_TASK = 'Another coding agent takes over this work from you now, and knows nothing of this conversation. Write the hand-over for it. '
  + 'Plain text of at most 500 words under four headings: Goal (what the user wants), Decisions (what was decided and why, and what the user ruled out), '
  + 'Changed files (each with what changed in it), What is left (the next steps, open questions, checks not run yet). '
  + 'Name files, branches and commands exactly. Say what is known and what is only assumed. Change nothing and ask nothing. Answer with the hand-over only.';

/** How much of a copy's first own prompt its summary's request names. */
const SINCE_LENGTH = 200;

/**
 * What a copy's agent is asked for the chat it was copied from.
 * @param {string} first the first prompt after the copy was made; '' when it isn't known
 */
export function backTask(first) {
  const since = first.replace(/\s+/g, ' ').replaceAll('"', '\'').trim().slice(0, SINCE_LENGTH);
  return `This chat is a copy of another one, which doesn't know what happened here since. ${since ? `The first prompt since the copy was: '${since}'. ` : ''}`
    + 'Tell that first chat what came out of this one: the result, what was changed and on which branch, and what is left or has to be decided. '
    + 'At most 120 words of plain sentences, with files and branches named exactly. Change nothing and ask nothing. Answer with that text only.';
}

/** @param {string} task @param {string} talk the conversation as text, for an agent that can't be asked in a copy of it */
export const taskOnText = (task, talk) => `${task}\n\nThis is the conversation, its newest part last:\n\n${talk}`;

/** How the text a new agent is given starts: its chat shows a line in its place. */
const BRIEF_START = '[Termilly] Handed over from ';
const BRIEF_FROM_END = '. ';

/** Whether a prompt is that text. @param {string} text */
export const isBrief = text => text.startsWith(BRIEF_START);

/** The agent such a text is from, by its short name. @param {string} text */
export const briefFrom = text => text.slice(BRIEF_START.length).split(BRIEF_FROM_END, 1)[0];

/** The most of a prompt, of the newest reply and of the replies before it that go along word for word. */
const PROMPT_LENGTH = 3000;
const LAST_REPLY_LENGTH = 6000;
const REPLY_LENGTH = 1500;
const LEFT_OUT = '[…]';

/** @typedef {{ who: string, text: string, at?: number | null }} Turn a turn as the host gives it (C#'s ConversationTurn) */
/** Who said a turn (C#'s Speaker): anything else is the agent. */
const YOU = 'you';

/**
 * The newest turns as text: each prompt, and the end of what the agent answered, where its conclusion is.
 * @param {Turn[]} turns from a prompt on
 */
export function recentText(turns) {
  /** @type {{ prompt: string, reply: string[] }[]} */
  const asked = [];
  for (const turn of turns) {
    if (turn.who === YOU || !asked.length) asked.push({ prompt: turn.who === YOU ? turn.text : '', reply: turn.who === YOU ? [] : [turn.text] });
    else asked[asked.length - 1].reply.push(turn.text);
  }
  return asked.map(({ prompt, reply }, i) => {
    const most = i === asked.length - 1 ? LAST_REPLY_LENGTH : REPLY_LENGTH;
    const said = reply.join('\n\n');
    return `User:\n${prompt.length > PROMPT_LENGTH ? `${prompt.slice(0, PROMPT_LENGTH)} ${LEFT_OUT}` : prompt}`
      + (said ? `\n\nAgent:\n${said.length > most ? `${LEFT_OUT} ${said.slice(-most)}` : said}` : '');
  }).join('\n\n');
}

/**
 * The text a new agent is given.
 * @param {object} given
 * @param {string} given.agent the agent it takes over from
 * @param {string} given.summary
 * @param {Turn[]} given.turns the newest ones
 * @param {string[]} given.files the files changed so far
 * @param {Along} given.along
 * @param {string} given.text what the user typed; '' to go on with what is left
 */
export function briefText({ agent, summary, turns, files, along, text }) {
  const stays = [...(along.pictures ? [counted(along.pictures, PICTURE)] : []), `${agent}'s private reasoning`,
    ...(along.running ? [`${counted(along.running, 'command')} still running in its terminal`] : [])];
  return [
    `${BRIEF_START}${agent}${BRIEF_FROM_END}You go on with the work of another coding agent, in the files as they are now. Read them before you change them.`,
    `Summary, written by ${agent}:\n${summary}`,
    ...(files.length ? [`Files changed so far:\n${files.join('\n')}`] : []),
    `The newest part of the conversation, word for word (${LEFT_OUT} marks what was cut):\n\n${recentText(turns)}`,
    `Not handed over: ${listed(stays)}. If you need more of the conversation, Termilly's read_handover tool has all of it in parts.`,
    `What the user asks of you now:\n${text || 'Go on with what is left.'}`,
  ].join('\n\n');
}

/**
 * Whether a chat's agent can copy its conversation: with its own command, or the host does it (C#'s IConversationCopier).
 * @param {string | null} kind
 */
export const copies = kind => !!kind && COPIES.has(kind);
/** @type {ReadonlySet<string>} */
const COPIES = new Set([AGENT_KIND.claude, AGENT_KIND.codex, AGENT_KIND.openCode]);
