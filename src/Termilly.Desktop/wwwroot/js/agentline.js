// @ts-check
// What an agent is up to, in one dim line under its terminal's row in the sidebar ("Editing src/api/routes.ts",
// "Running npm", "Done: added refresh-token rotation"), and a ■ that stops it from anywhere. The line comes from the
// hooks Termilly already gets: the tool, its file or a few words about it, and the reply that ended the turn.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, tabsOf, wsById, tabTitle, handoverProgress, GROUPS } from './store.js';
import { confirmDialog } from './dialogs.js';
import { updateSettings } from './preferences.js';
import { AGENT_STATE, HOOK_EVENT, SETTING_VALUES } from './constants.js';
import { agentKind } from './agentkinds.js';
import { STATE_WORD } from './statewords.js';

/**
 * The parts of an agent event (Host_agent) the activity line reads.
 * @typedef {{ state?: string, event?: string | null, tool?: string | null, message?: string | null,
 *   reason?: string | null, target?: string | null }} AgentEvent
 */

/** The choices of the settings used here (C#'s SettingValues). */
const { agentLine } = SETTING_VALUES;

/** How long a path in the activity line may be, in characters, before its start is cut. */
const MAX_PATH_CHARS = 48;

/** The label of the button that confirms stopping an agent. */
const STOP_LABEL = 'Stop';

/**
 * A path cut from the start, so the file name stays: …/api/routes.ts.
 * @param {string | null | undefined} path
 * @param {number} [max]
 */
export function shortPath(path, max = MAX_PATH_CHARS) {
  const p = String(path ?? '');
  if (p.length <= max) return p;
  const parts = p.split(/[\\/]/);
  let out = /** @type {string} */ (parts.pop());
  while (parts.length && out.length + parts[parts.length - 1].length + 1 <= max - 2) out = `${parts.pop()}/${out}`;
  return `…/${out}`;
}

/** @param {string | null | undefined} text */
const firstLine = text => String(text ?? '').split(/\r?\n/).map(l => l.trim()).find(Boolean) ?? '';

/**
 * The verb for a tool: "Editing", "Running"… and what follows it.
 * @type {Record<string, (t: string | null | undefined) => string>}
 */
const TOOLS = {
  Edit: t => `Editing ${shortPath(t)}`,
  MultiEdit: t => `Editing ${shortPath(t)}`,
  Write: t => `Writing ${shortPath(t)}`,
  NotebookEdit: t => `Editing ${shortPath(t)}`,
  Read: t => `Reading ${shortPath(t)}`,
  NotebookRead: t => `Reading ${shortPath(t)}`,
  Bash: t => (t ? `Running ${t}` : 'Running a command'),
  PowerShell: t => (t ? `Running ${t}` : 'Running a command'),
  Grep: t => (t ? `Searching “${t}”` : 'Searching'),
  Glob: t => (t ? `Finding ${t}` : 'Finding files'),
  WebFetch: () => 'Reading a web page',
  WebSearch: () => 'Searching the web',
  Agent: t => (t ? `Starting a subagent: ${t}` : 'Starting a subagent'),
  Task: t => (t ? `Starting a subagent: ${t}` : 'Starting a subagent'),
  TodoWrite: () => 'Updating its to-do list',
  AskUserQuestion: () => 'Asking you a question',
};

/**
 * A tool's name for the user: an MCP server's as "server: tool".
 * @param {string} tool
 */
export const toolName = tool => tool.replace(/^mcp__([^_]+)__/, '$1: ');

/**
 * The activity line for an agent event (onHost(HOST.agent) in main.js): what it's doing while it works, what it's
 * waiting for when it needs you, the first line of its reply when it stops. Null keeps the line as it was.
 * @param {AgentEvent} m
 */
export function activityLine(m) {
  if (m.state === AGENT_STATE.needsInput) return firstLine(m.message) || (m.tool ? `Allow ${m.tool}?` : 'Needs you');
  if (m.state === AGENT_STATE.error) return `Stopped: ${firstLine(m.reason ?? m.message) || 'an error'}`;
  if (m.state === AGENT_STATE.done) return firstLine(m.message) ? `Done: ${firstLine(m.message)}` : STATE_WORD.done;
  if (m.event === HOOK_EVENT.userPromptSubmit) return 'Thinking…';
  if (m.event === HOOK_EVENT.preToolUse && m.tool) return (TOOLS[m.tool] ?? (() => `Using ${toolName(/** @type {string} */ (m.tool))}`))(m.target);
  if (m.event === HOOK_EVENT.preCompact) return 'Compacting the conversation';
  return null;
}

/** A line about a file, up to its name: what it does, then the folders. */
const FILE_LINE = /^(Editing|Writing|Reading) .*[\\/]/;

/**
 * An activity line for a narrow place: a file by its name alone, so the end that's cut off isn't the name.
 * @param {string} line
 */
export const fileLine = line => line.replace(FILE_LINE, '$1 ');

/**
 * Whether the sidebar shows a terminal's activity line (Settings › Agents › Agent activity line).
 * @param {Tab} tab
 */
export function showsLine(tab) {
  if (handoverProgress(tab)) return false;
  return (state.settings.agents.line ?? agentLine.default) !== agentLine.off && !!tab.agent?.line;
}

/** @param {Tab} tab */
export const isAgentWorking = tab =>
  /** @type {(string | undefined)[]} */ ([AGENT_STATE.working, AGENT_STATE.needsInput]).includes(tab.agent?.state);

/** How long after one key the next may come: two at once are read as one key with Alt. */
const BETWEEN_KEYS_MS = 400;

/**
 * Types what interrupts a terminal's agent. A further key only while it still works: at its prompt it would do something else.
 * @param {Tab} tab
 * @param {(tab: Tab, key: string) => void} press
 * @param {() => Promise<void>} pause
 */
export async function pressInterrupt(
  tab,
  press = ({ id }, data) => send(PAGE.input, { id, data }),
  pause = () => new Promise(resolve => setTimeout(resolve, BETWEEN_KEYS_MS)),
) {
  const [first, ...more] = agentKind(tab.agent?.kind).interrupt.keys;
  press(tab, first);
  for (const key of more) {
    await pause();
    if (!isAgentWorking(tab)) return;
    press(tab, key);
  }
}

/**
 * The Stop button's hint: Stop the agent (Esc).
 * @param {Tab} tab
 */
export const stopTitle = tab => `Stop the agent (${agentKind(tab.agent?.kind).interrupt.name})`;

/**
 * Interrupts a terminal's agent without focusing the terminal. Asks the first time.
 * @param {Tab} tab
 */
export async function stopAgent(tab) {
  if (!(await confirmStop(`Stop ${tabTitle(tab)}?`, [tab]))) return;
  await pressInterrupt(tab);
}

/**
 * Stops every agent working in a workspace.
 * @param {Workspace} [ws]
 */
export async function stopAllAgents(ws = /** @type {Workspace} */ (wsById(state.activeId))) {
  const working = tabsOf(ws).filter(isAgentWorking);
  if (!working.length || !(await confirmStop(`Stop ${working.length} agent${working.length === 1 ? '' : 's'} in ${ws.name}?`, working))) return;
  await Promise.all(working.map(tab => pressInterrupt(tab)));
}

/** What an agent without hooks is asked about: its keys aren't Claude Code's. */
const STOPS_WHERE_IT_IS = 'This interrupts the agent where it is. Termilly won’t ask again.';

/**
 * @param {string} title
 * @param {Tab[]} tabs the terminals whose agents are stopped
 */
async function confirmStop(title, tabs) {
  if (state.settings.uiState.stopAgentConfirmed) return true;
  const ok = await confirmDialog({ title, body: tabs.some(tab => agentKind(tab.agent?.kind).status) ? STOPS_WHERE_IT_IS : 'This presses Esc in the terminal, which interrupts Claude Code or Codex where it is. Termilly won’t ask again.', confirm: STOP_LABEL });
  if (ok) updateSettings(GROUPS.uiState, { stopAgentConfirmed: true });
  return ok;
}
