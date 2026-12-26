// @ts-check
// A workspace's two views: Tiles, all its terminals side by side as its layout has them, and Focus, one terminal at a
// time (js/focuslayer.js). Picked per workspace with the switch (js/viewswitch.js), and saved with it.

/** A workspace's view, as saved with it; none saved is Tiles. */
export const WORKSPACE_VIEW = Object.freeze({ tiles: 'tiles', focus: 'focus' });
/** Their names, on the switch and in New workspace. */
export const WORKSPACE_VIEW_LABEL = Object.freeze({ [WORKSPACE_VIEW.tiles]: 'Tiles', [WORKSPACE_VIEW.focus]: 'Focus' });

/** @param {{ view?: string } | null | undefined} ws */
export const isFocusView = ws => ws?.view === WORKSPACE_VIEW.focus;
