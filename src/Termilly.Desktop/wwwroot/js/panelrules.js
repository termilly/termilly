// @ts-check
// Whether the panels (the sidebar, terminals and tools beside them) are joined: Settings › Appearance › Layout › Gaps
// between panels, turned off. Pure, so it is tested without a page (tests/js/panelgaps.test.mjs).

/** What the body's data-panels says when the panels are joined (css/joined.css, css/minimal.css). */
export const PANELS_JOINED = 'joined';

/**
 * What the body says of its panels: joined, or nothing while they keep their gaps.
 * @param {{ panelGaps?: boolean }} look the interface settings
 */
export const panelsOf = look => (look.panelGaps === false ? PANELS_JOINED : undefined);
