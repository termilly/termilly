// @ts-check
// A workspace's two views: Tiles, all its terminals side by side as its layout has them, and Focus, one terminal at a
// time (js/focuslayer.js). Picked per workspace with the switch (js/viewswitch.js), and saved with it.

/** A workspace's view, as saved with it; none saved is Tiles. */
export const WORKSPACE_VIEW = Object.freeze({ tiles: 'tiles', focus: 'focus' });

/** @param {{ view?: string } | null | undefined} ws */
export const isFocusView = ws => ws?.view === WORKSPACE_VIEW.focus;
