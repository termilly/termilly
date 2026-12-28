// @ts-check
// What Git, To do and the Notepad give so a workspace can show them (js/workspacetools.js).

/**
 * A tool sent to a workspace: its kind (js/workspacetoolrules.js TOOL), the Notepad page it is, the worktree Git shows
 * (none: the workspace's own folder), and whether its page is as wide as the workspace (none: as that kind starts).
 * @typedef {{ kind: string, page?: string, folder?: string, full?: boolean }} WorkspaceTool
 */

/**
 * One of the tools: there's one Git, one To do and one Notepad, and the workspace in front borrows it.
 * @typedef {object} ToolHost
 * @property {string} label its own name
 * @property {string} icon markup, 16px
 * @property {(ws: Workspace, tool: WorkspaceTool) => string} name what its row says
 * @property {(ws: Workspace, tool: WorkspaceTool) => number} [count] what its row counts
 * @property {(ws: Workspace, tool: WorkspaceTool, under: boolean) => { name: string, what: string }} [listed] its name and what it belongs to in the
 *   sidebar's Windows, or with `under` below its workspace's name there (none: its row's name, and the workspace)
 * @property {(tool: WorkspaceTool, ws: Workspace) => WorkspaceTool} [forWorkspace] what of it a workspace it's sent to takes
 * @property {(place: HTMLElement, ws: Workspace, tool: WorkspaceTool) => void} lend shows itself in a workspace's place for it
 * @property {() => void} giveBack back to where it was: docked, or put away
 * @property {(tool: WorkspaceTool) => void} [resized] its page's width was changed
 * @property {() => void} focus the keyboard into it
 * @property {() => boolean} isOut whether it's in a window of its own
 * @property {() => void} putAway closes its window or its dock, so a workspace can show it
 * @property {(ws: Workspace, tool: WorkspaceTool, at?: { x: number, y: number }, place?: { x: number, y: number }) => boolean} openOut
 *   opens it in a window of its own, where it was dragged to; false when none could be opened
 * @property {(ws: Workspace, tool: WorkspaceTool) => boolean} [canOpenOut] whether it has something to show in a window (none: always)
 * @property {() => Iterable<Element>} scrollers what scrolls in it: moved on the page, it would be at its top again
 * @property {(tool: WorkspaceTool) => string} [still] what stands for one that isn't shown itself: another page of the Notepad
 */

export {};
