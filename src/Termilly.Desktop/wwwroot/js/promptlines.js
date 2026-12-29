// @ts-check
// A prompt in a few words, for the lists that have no room for it: Contents beside a chat (js/focussides.js) and the
// steps of a closed agent (js/closedsteps.js). Its own first words at once; for a long one the agent it went to says it
// shorter (Features/PromptLines.cs), asked only once such a list shows it. The host keeps those, so each is asked once.

import { state, emit, EVENTS } from './store.js';
import { send, onHost } from './host.js';
import { PAGE, HOST } from './protocol.js';
import { AGENT_KIND } from './constants.js';
import { pastFiller } from './taskname.js';

/** A prompt is known by its first line's start: a closed agent's step has no more of it (ConversationSteps.cs). */
const MAX_PROMPT = 200;
/** One this short fits as it is. */
const SHORT_ENOUGH = 24;
/** At most this many in one question (Features/PromptLines.cs). */
const MAX_ASKED = 20;
/** A prompt with no words of its own. */
const PICTURE = 'A picture';
/** What stands for a picture or around pasted text, and isn't the user's words. */
const MARKS = /\[Image #\d+\]|\[Image: source: [^\]]*\]|<\/?pasted_content[^>]*>/g;
/** The agents that are asked (Features/QuietAgent.cs). @type {readonly string[]} */
const ASKED = [AGENT_KIND.claude, AGENT_KIND.codex, AGENT_KIND.copilot];

/** A prompt's line, and whether it's final: made shorter, asked for already, or short enough. @typedef {{ line: string, settled: boolean }} Known */
/** Each is a line at most, and one forgotten would be asked for again: they stay until Termilly closes. @type {Map<string, Known>} */
const known = new Map();
/** The prompts to ask for, with the agent each went to. @type {Map<string, string>} */
const wanted = new Map();
/** The question on its way: one at a time, so a long chat starts one agent, not many. @type {{ request: number, prompts: string[] } | null} */
let asking = null;
let requests = 0;
let soon = false;

/** The first line of a prompt with words of the user's. @param {string} text */
const firstLine = text => (text.replace(MARKS, ' ').split('\n').map(line => line.replace(/\s+/g, ' ').trim()).find(Boolean) ?? '').slice(0, MAX_PROMPT);

/** A prompt's own words from where they say something. @param {string} line */
function ownWords(line) {
  const words = pastFiller(line.split(' ')).join(' ') || line;
  return words && words[0].toUpperCase() + words.slice(1);
}

/** @param {string} prompt @param {Known} what */
function remember(prompt, what) {
  known.set(prompt, what);
  return what;
}

/**
 * A prompt as a short line. While its agent hasn't made one, it's the prompt's own words; EVENTS.sidebar tells of a new one.
 * @param {string} text
 * @param {string | null | undefined} agent who may be asked: none for a prompt that went to a server's agent, or that isn't to be kept
 */
export function shortLine(text, agent) {
  const prompt = firstLine(text);
  if (!prompt) return PICTURE;
  const now = known.get(prompt) ?? remember(prompt, { line: ownWords(prompt), settled: false });
  if (!now.settled && now.line.length <= SHORT_ENOUGH) now.settled = true;
  if (!now.settled && agent && ASKED.includes(agent) && state.settings.agents.nameByTask) want(prompt, agent, now);
  return now.line;
}

/** @param {string} prompt @param {string} agent @param {Known} now */
function want(prompt, agent, now) {
  now.settled = true;
  wanted.set(prompt, agent);
  if (soon) return;
  soon = true;
  // All that one drawing of a list needs goes together.
  queueMicrotask(() => {
    soon = false;
    askNext();
  });
}

function askNext() {
  if (asking || !wanted.size) return;
  if (!state.settings.agents.nameByTask) {
    // Turned off meanwhile: asked for when a list shows them with it on again.
    for (const prompt of wanted.keys()) known.delete(prompt);
    wanted.clear();
    return;
  }
  const agent = /** @type {string} */ (wanted.values().next().value);
  const prompts = [...wanted].filter(([, of]) => of === agent).slice(0, MAX_ASKED).map(([prompt]) => prompt);
  for (const prompt of prompts) wanted.delete(prompt);
  asking = { request: ++requests, prompts };
  send(PAGE.promptlinesAsk, { request: requests, agent, prompts });
}

onHost(HOST.promptlinesFound, m => {
  if (m.request !== asking?.request) return;
  let news = false;
  for (const [i, prompt] of asking.prompts.entries()) {
    const line = m.lines[i];
    if (!line || known.get(prompt)?.line === line) continue;
    remember(prompt, { line, settled: true });
    news = true;
  }
  if (m.done) {
    asking = null;
    askNext();
  }
  if (news) emit(EVENTS.sidebar);
});
