// @ts-check
// The coding agents Termilly knows (Claude Code, Codex, GitHub Copilot, OpenCode), and what each supports. A new agent added here gets its badge on
// the terminal while it runs (ui.js, its mark there) and its name in the spinner's and the badge's words; everything else
// only where its entry says it has it. What an agent lacks is left out, never done Claude Code's way. The host knows it by
// the same id (AgentDefinitions in ../Shared/AgentDefinitions.cs).

import { AGENT_KIND, CLAUDE_PROMPT_BOX, PROFILE_ICON } from './constants.js';
import { MINUTE_MS } from './util.js';

/**
 * @typedef {object} AgentUsageKind what the status bar shows of a session
 * @property {'claudeUsage' | 'codexUsage' | 'copilotUsage' | 'openCodeUsage'} setting the setting (agents) that shows it
 * @property {boolean} statusLine whether its status line reports its context and cost too
 * @property {boolean} [uncounted] its record of a session in a terminal doesn't say how many turns it took
 * @property {boolean} cacheWritten whether its figures say what went into the cache
 * @property {string} turns what its figures count: Replies
 *
 * @typedef {object} AgentStatusKind what it tells its terminal of its state (agentstatus.js)
 * @property {boolean} idleEndsTurn whether it says idle when its turn is over, never done
 * @property {boolean} saysExit whether it takes its state back as it exits
 * @property {boolean} recordsSession whether its record of a session is named by the session's id, which resumes it
 * @property {RegExp | null} untitled the title it gives a session it hasn't named yet; null when its records carry no
 *   title of its own (then a title is no name for the terminal)
 *
 * @typedef {object} AgentLimitsKind its plan's 5-hour and weekly limits
 * @property {string} command its own command that shows them
 * @property {number} maxAgeMs how old they may get before they're asked for again
 * @property {boolean} byAccount whether terminals can run on different accounts, each with its own (plan.js)
 * @property {string} plans which plans have them, when not all do
 */

/**
 * @typedef {object} AgentKind
 * @property {string} name the product's name: Claude Code
 * @property {string} short what the spinner's words call it: Claude
 * @property {string} icon its badge (PROFILE_ICON; ui.js draws its mark)
 * @property {string} program the command that starts it, which is its program's name too
 * @property {((session: string) => string) | null} resume what resumes one of its sessions; null when it can't
 * @property {((session: string) => string) | null} fork what starts a new session, in any folder, that knows all of one so far; null when it can't
 * @property {string | null} exit what ends its session, typed at its prompt
 * @property {boolean} hookAtStart whether its hooks report in as it starts (Claude Code's SessionStart), so a resumed
 *   session is back when they do; Codex's first hook waits for a prompt, so its input line says it instead
 * @property {boolean} [readyAtInput] whether a stable input mark suffices even while the rest of the screen updates
 * @property {string | null} inputMark what its input line starts with once it reads a prompt (Codex's ›), for an agent
 *   whose hooks don't report its start: until that line shows, a line typed into it can be lost
 * @property {{ marks: string, drawn: RegExp } | null} promptBox its input box, for an agent that draws one: what its row
 *   starts with (any character of marks), and how it looks in the output as it's drawn (ClaudePromptBox in C#): a resumed session is back once that shows, before its hooks report in (seconds later while several agents start)
 * @property {boolean} enterAfterQuiet whether Enter typed after a text must wait for its screen to settle: Codex takes
 *   fast typing for a paste, and an Enter arriving while a long one is still going in becomes a new line in it
 * @property {{ keys: string[], name: string }} interrupt what stops it while it works, typed one key at a time
 * @property {AgentStatusKind | null} status null for one whose hooks report instead
 * @property {AgentUsageKind | null} usage
 * @property {AgentLimitsKind | null} limits
 * @property {boolean} compact whether its sessions can be read for the Compact and Minimal views (the host's AgentSessions)
 * @property {boolean} suggestsPrompts whether its dim text in an empty input line is a prompt to take, not only a hint
 * @property {boolean} reprintsOnResize whether a new size makes it print its screen again, leaving a copy behind (reprint.js)
 * @property {boolean} setsColors whether it asks the terminal for a background of its own, which is left out (agentcolors.js)
 * @property {readonly number[]} fills the colours (0xrrggbb) of the bar it paints behind its input line, which is left out (agentfills.js)
 * @property {boolean} unattended whether it can run with nobody watching (agentcli.js UNATTENDED)
 * @property {boolean} drawsOnResume whether it wipes its terminal and draws its session again as it resumes: its output
 *   isn't kept for the next start (agentoutput.js)
 * @property {boolean} restartsAfterUpdate whether it updates itself and exits, to be started again (codexupdate.js)
 * @property {boolean} permissionModes whether it has Claude Code's permission modes, which its terminal's button switches (compactmode.js)
 * @property {boolean} allowsAll whether its terminal can let it run every command without asking as it works (allowmark.js):
 *   its permission prompts are answered for it (Claude Code's and Copilot's hooks, Codex's approvals)
 * @property {boolean} asksUnattended whether such a run can ask the user, through the host
 * @property {boolean} takesPrompt whether its command starts a session on a prompt given as its argument (To do's Implement)
 * @property {boolean} spacesPictures whether its input line puts a space after each picture pasted in, as Codex does
 * @property {boolean} renumbersPictures whether its input line numbers its pictures again once one is removed ("#2"
 *   becomes "#1"), as Codex does; Claude Code counts on through the session
 * @property {boolean} [namesPictures] whether its input line shows a picture by its file's name ("[image: shot.png]")
 * @property {boolean} panelsUnderRule whether its "/" commands draw a panel without numbers in its input box's place, under
 *   a rule from the screen's left edge (Claude Code's /config, /mcp), which the views open the terminal on (compactdrawer.js)
 * @property {boolean} listsCommands whether "/" typed into its input line lists its commands on its own screen, which
 *   with its own screens after: the Chat view shows its terminal for them (nativecommands.js)
 * @property {boolean} asksOnScreen whether it may ask a permission its hooks don't report (Codex 0.177's code mode,
 *   Copilot for a path outside its folders), so the page reads the approval off its screen (screenapprovals.js)
 * @property {boolean} asksInDialog whether it asks in a dialog that takes its Yes only on that row, and once all of it
 *   was paged through (Copilot): Allow is given through the Chat's reading of it (compact.js approveDialog)
 * @property {boolean} asksToSwitchModel whether its /model may ask "Switch model?" before it switches (Claude Code), which
 *   the model picker answers for it (modelpicker.js)
 */

/** A session id a resume command can carry: Claude Code's and Codex's UUIDs, OpenCode's ses_ ones. */
export const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/;

/** The keys that interrupt an agent where it is, and what they're called. */
const INTERRUPT = Object.freeze({
  esc: { keys: ['\x1b'], name: 'Esc' },
  escTwice: { keys: ['\x1b', '\x1b'], name: 'Esc twice' },
  ctrlC: { keys: ['\x03'], name: 'Ctrl+C' },
});

/** What an agent has when nothing more is written for it: its badge and its name. */
const BASICS = Object.freeze({
  resume: null, fork: null, exit: null, hookAtStart: false, inputMark: null, promptBox: null, enterAfterQuiet: false, interrupt: INTERRUPT.esc, status: null,
  usage: null, limits: null, compact: false, suggestsPrompts: false, reprintsOnResize: false, setsColors: false, fills: [], unattended: false, allowsAll: false, drawsOnResume: false, restartsAfterUpdate: false, permissionModes: false, asksUnattended: false, takesPrompt: false, renumbersPictures: false, spacesPictures: false,
  panelsUnderRule: false, listsCommands: false, asksOnScreen: false, asksInDialog: false, asksToSwitchModel: false,
});

/** @type {Readonly<Record<string, AgentKind>>} */
export const AGENTS = Object.freeze({
  [AGENT_KIND.claude]: {
    name: AGENT_KIND.claudeName, short: 'Claude', icon: PROFILE_ICON.claude, program: AGENT_KIND.claude,
    resume: session => `claude --resume ${session}`, fork: session => `claude --resume ${session} --fork-session`, exit: '/exit', hookAtStart: true, inputMark: null, promptBox: { marks: CLAUDE_PROMPT_BOX.marks, drawn: new RegExp(CLAUDE_PROMPT_BOX.drawn) }, enterAfterQuiet: false,
    interrupt: INTERRUPT.esc, status: null,
    usage: { setting: 'claudeUsage', statusLine: true, cacheWritten: true, turns: 'Replies' },
    // A refresh takes a tiny Haiku prompt, so not often.
    limits: { command: '/usage', maxAgeMs: 15 * MINUTE_MS, byAccount: true, plans: 'Pro and Max plans' },
    compact: true, suggestsPrompts: true, reprintsOnResize: true, setsColors: false, fills: [], unattended: true, allowsAll: true, asksUnattended: true, takesPrompt: true,
    drawsOnResume: true, permissionModes: true, restartsAfterUpdate: false,
    renumbersPictures: false, spacesPictures: false, panelsUnderRule: true, listsCommands: false, asksOnScreen: false, asksInDialog: false,
    asksToSwitchModel: true,
  },
  [AGENT_KIND.codex]: {
    readyAtInput: true,
    name: AGENT_KIND.codexName, short: AGENT_KIND.codexName, icon: PROFILE_ICON.codex, program: AGENT_KIND.codex,
    // Its folder said, or it asks whether to work in the first one's.
    resume: session => `codex resume ${session}`, fork: session => `codex fork -C . ${session}`, exit: '/exit', hookAtStart: false, inputMark: '\u203a', promptBox: null, enterAfterQuiet: true,
    interrupt: INTERRUPT.esc, status: null,
    usage: { setting: 'codexUsage', statusLine: false, cacheWritten: false, turns: 'Requests' },
    limits: { command: '/status', maxAgeMs: 5 * MINUTE_MS, byAccount: false, plans: '' },
    compact: true, suggestsPrompts: false, reprintsOnResize: false, setsColors: false, fills: [], unattended: true, allowsAll: true, asksUnattended: false, takesPrompt: true,
    restartsAfterUpdate: true, drawsOnResume: false, permissionModes: false,
    renumbersPictures: true, spacesPictures: true, panelsUnderRule: false, listsCommands: false, asksOnScreen: true, asksInDialog: false,
    asksToSwitchModel: false,
  },
  [AGENT_KIND.copilot]: {
    ...BASICS, name: AGENT_KIND.copilotName, short: 'Copilot', icon: PROFILE_ICON.copilot, program: AGENT_KIND.copilot,
    // Its hooks (a plugin of Termilly's, CopilotAgent.cs) say its session. A resumed one reports only at its first prompt,
    // as Codex does, so its input line says it's there.
    resume: session => `copilot --resume=${session}`, exit: '/exit', hookAtStart: false, inputMark: '❯', promptBox: null,
    // Its session's events say its model and tokens (CopilotUsage.cs); it counts requests.
    usage: { setting: 'copilotUsage', statusLine: false, cacheWritten: true, turns: 'Requests' },
    // copilot -p runs it out of sight (copilotcli.js); -i starts a session on a prompt (teamagentwords.js).
    unattended: true, takesPrompt: true, allowsAll: true,
    // A path outside its folders is asked for in a dialog, with no hook to say so (Copilot 1.0.128).
    asksOnScreen: true, asksInDialog: true,
    // "/" lists its commands on its own screen, and they open screens of its own: the Chat view shows its terminal.
    listsCommands: true,
    // Its events.jsonl is read for the Chat view (CompactCopilot.cs).
    compact: true,
    // Its line names pictures by file: they're numbered by their place in it (pictureline.js).
    renumbersPictures: true, namesPictures: true,
    // Its GitHub theme's, on a dark background and on a light one.
    setsColors: true, fills: [0x141b22, 0xe8e9eb], interrupt: INTERRUPT.ctrlC, status: { idleEndsTurn: false, saysExit: false, recordsSession: false, untitled: null },
  },
  [AGENT_KIND.openCode]: {
    ...BASICS, name: AGENT_KIND.openCodeName, short: AGENT_KIND.openCodeName, icon: PROFILE_ICON.openCode, program: AGENT_KIND.openCode,
    // Its record of a busy session is named by the session's id (agentstatus.js), which --session resumes.
    resume: session => `opencode --session ${session}`, exit: '/exit',
    // Its own export of a session says its model and tokens (OpenCodeUsage.cs); it says no context window.
    usage: { setting: 'openCodeUsage', statusLine: false, cacheWritten: true, turns: 'Requests', uncounted: true },
    // opencode run runs it out of sight (opencodecli.js); --prompt starts a session on a prompt (teamagentwords.js).
    unattended: true, takesPrompt: true,
    // It names its sessions itself: the terminal takes that name (taskname.js), as it would Termilly's.
    interrupt: INTERRUPT.escTwice, status: { idleEndsTurn: true, saysExit: true, recordsSession: true, untitled: /^(New|Child|Untitled) session\b/ },
  },
});

/**
 * An agent Termilly doesn't know (a newer Termilly saved it): its id for a name, and nothing it supports.
 * @param {string} kind
 * @returns {AgentKind}
 */
const unknownAgent = kind => ({ ...BASICS, name: kind, short: kind, icon: PROFILE_ICON.custom, program: kind });

/**
 * An agent by its id. Claude Code when it isn't said: what was saved before there were others. One Termilly doesn't know is
 * never taken for it.
 * @param {string | null | undefined} kind
 */
export const agentKind = kind => AGENTS[kind || AGENT_KIND.claude] ?? unknownAgent(/** @type {string} */ (kind));

/** The kind of the agent with this short name; undefined for one Termilly doesn't know. @param {string} short */
export const kindNamed = short => Object.keys(AGENTS).find(kind => AGENTS[kind].short === short);

/**
 * The agent whose saved session can be resumed, or null: Claude Code when it isn't said.
 * @param {string | null | undefined} kind
 */
export const resumableKind = kind => (agentKind(kind).resume ? kind || AGENT_KIND.claude : null);

/**
 * Which agent a program is (codex.exe, claude), or null: what the host saw running in a terminal (tab.interactive).
 * @param {string | null | undefined} program
 */
export function agentOfProgram(program) {
  const name = (program ?? '').toLowerCase().replace(/\.exe$/, '');
  return Object.keys(AGENTS).find(kind => AGENTS[kind].program === name) ?? null;
}

/**
 * Which agent a command line starts (opencode --continue), or null.
 * @param {string | null | undefined} command
 */
export const agentOfCommand = command => agentOfProgram((command ?? '').trim().split(/\s+/)[0]);

/** The agents' commands, for a pattern that sees a command line start one. */
export const AGENT_PROGRAMS = Object.values(AGENTS).map(a => a.program);
