// @ts-check
// To do's "Follow selected sources": the list shown goes along with the terminal or workspace selected. Only a change of
// selection moves it, so a list picked by hand stays until another terminal or workspace is selected.

/**
 * @template T
 * @param {{ enabled: () => boolean, source: () => string, front: () => T | null, show: (ref: T) => void }} deps source: which
 * terminal of which workspace is selected; front: its list; show: puts a list in To do.
 */
export function sourceFollower({ enabled, source, front, show }) {
  /** @type {string | null} */
  let last = null;
  /** The selected one's list, whether or not it has just changed: as the setting is turned on. */
  const now = () => {
    const ref = enabled() ? front() : null;
    if (ref) show(ref);
  };
  return {
    now,
    changed() {
      const selected = source();
      if (selected === last) return;
      last = selected;
      now();
    },
  };
}
