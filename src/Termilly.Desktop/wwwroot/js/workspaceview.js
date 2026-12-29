// @ts-check
// A workspace's views: Tiles, all its terminals side by side as its layout has them; Focus, one terminal at a time
// (js/focuslayer.js); and Agentic, one chat, with its agents and what they did in the workspace's item in the sidebar
// (js/agenticpane.js). Picked per workspace with the switch (js/viewswitch.js), and saved with it.

/** A workspace's view, as saved with it; none saved is Tiles. */
export const WORKSPACE_VIEW = Object.freeze({ tiles: 'tiles', focus: 'focus', agentic: 'agentic' });
/** Their names, on the switch and in New workspace. */
export const WORKSPACE_VIEW_LABEL = Object.freeze({ [WORKSPACE_VIEW.tiles]: 'Tiles', [WORKSPACE_VIEW.focus]: 'Focus', [WORKSPACE_VIEW.agentic]: 'Agentic' });

/** @typedef {{ view?: string } | null | undefined} Viewed */

/** Which one a workspace is in. @param {Viewed} ws */
export const viewOf = ws => (ws?.view === WORKSPACE_VIEW.focus || ws?.view === WORKSPACE_VIEW.agentic ? ws.view : WORKSPACE_VIEW.tiles);
/** Whether it shows one terminal at a time: Focus, and Agentic, whose chat is shown the same way. @param {Viewed} ws */
export const isFocusView = ws => viewOf(ws) !== WORKSPACE_VIEW.tiles;
/** @param {Viewed} ws */
export const isAgenticView = ws => viewOf(ws) === WORKSPACE_VIEW.agentic;
/** The views a workspace can be shown in: another computer's terminals have no Agentic, their list is that computer's. @param {{ remote?: string }} ws */
export const viewsFor = ws => Object.values(WORKSPACE_VIEW).filter(view => !ws.remote || view !== WORKSPACE_VIEW.agentic);
