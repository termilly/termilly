// @ts-check
// What the search window (js/palette.js) reads and lists: types only.

/**
 * A closed terminal the host keeps (Host_history's entries), as panes.js recordHistory sent it.
 * @typedef {{ id: string, name: string, customName?: string | null, profile: string, tags?: string[] | null,
 *   note?: Note | null, wsId?: string | null, wsName?: string | null, cwd?: string | null, closedAt: number, closedBy?: string | null, noHistory?: boolean,
 *   outputCount?: number, lines?: string[] | null, earlier?: string | null, tasks?: TodoTask[], agentSession?: string, agentKind?: string,
 *   agentFolder?: string | null, worktree?: import('./worksinrules.js').SavedWorktree | null,
 *   startedAt?: number, startedBy?: import('./closedorigin.js').StartedBy | null, terminals?: string[], ended?: string | null }} HistoryEntry
 */
/**
 * A command a terminal ran (Host_historyCommands' entries), as commands.js sent it; host is the PC it ran on, when
 * it came from another one.
 * @typedef {{ command: string, exitCode?: number | null, durationMs?: number | null, at: number, cwd?: string | null,
 *   terminal?: string | null, workspace?: string | null, host?: string | null }} RanEntry
 */
/**
 * An app command the palette can run (setCommands).
 * @typedef {{ label: string, hint?: string, keywords?: string, icon?: string, run: () => unknown }} PaletteCommand
 */
/**
 * A search: the free text and the tag:, ws: and shell: filters (all lower-case).
 * @typedef {{ text: string, tag: string | null, ws: string | null, shell: string | null }} Query
 */
/**
 * A terminal's output lines; rows[i] is the buffer row line i starts on (open terminals only, see bufferLines).
 * @typedef {string[] & { rows?: number[] }} Lines
 */
/**
 * The output lines a search matched: their indexes, the one shown (at) and its index (line).
 * @typedef {{ hits: number[], at: number, line: number, count: number, inOutput: true }} OutputHit
 */
/** @typedef {{ hits?: undefined, at?: undefined, line?: undefined, count?: undefined, inOutput?: undefined }} NoHit */
/**
 * How a terminal matched: its rank (lower is better), what matched, and the output lines that did.
 * @typedef {{ rank: number, on?: string } & (OutputHit | NoHit)} TextMatch
 */
/** A terminal's row; hit marks the row of one of its matching lines, listed under it. */
/** @typedef {{ kind: 'open', tab: Tab, ws: Workspace, lines: Lines, match: TextMatch, rank: number, hit?: boolean }} OpenResult */
/**
 * @typedef {{ kind: 'closed', entry: HistoryEntry, profile: SessionProfile | undefined, lines: Lines,
 *   match: TextMatch, rank: number, hit?: boolean, chat?: import('./closedchats.js').ClosedChat | null }} ClosedResult
 *   chat: its agent's conversation, when it kept one
 */
/** @typedef {{ kind: 'workspaces', ws: Workspace }} WorkspaceResult */
/** @typedef {{ kind: 'commands', cmd: PaletteCommand }} CommandResult */
/** @typedef {{ kind: 'ran', entry: RanEntry, words: string[] }} RanResult */
/**
 * A place "Go to" offers: a workspace, a recent folder, an SSH host or a closed terminal.
 * @typedef {{ label: string, sub: string } & ({ type: 'workspace', ws: Workspace } | { type: 'folder', dir: string }
 *   | { type: 'ssh', profile: SessionProfile } | { type: 'closed', entry: HistoryEntry })} Place
 */
/**
 * A "Go to" row: a place, scored, with its label's matched characters; or the row that makes a new workspace.
 * @typedef {{ kind: 'go', positions: number[], score?: number }
 *   & (Place | { type: 'new', label: string, sub: string })} GoResult
 */
/**
 * A row the palette shows.
 * @typedef {OpenResult | ClosedResult | WorkspaceResult | CommandResult | RanResult | GoResult | import('./palettefiles.js').FileResult
 *   | import('./paletteconversations.js').ConversationResult} PaletteResult
 */

export {};
