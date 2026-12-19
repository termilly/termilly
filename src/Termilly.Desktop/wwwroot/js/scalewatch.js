// @ts-check
// A window moved to a screen with another scale (or zoomed): what is drawn in whole screen pixels must be drawn again.

/**
 * Calls back after each change of the window's scale.
 * @param {Pick<Window, 'matchMedia' | 'devicePixelRatio'>} win
 * @param {() => void} changed
 */
export function onScaleChange(win, changed) {
  // A resolution query matches only the scale it names: a new one is asked for after each change.
  const watch = () => win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`).addEventListener('change', () => {
    changed();
    watch();
  }, { once: true });
  watch();
}
