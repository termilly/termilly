// @ts-check
// Whether the team shown in Settings › Teams has changes that aren't saved (js/teamform.js keeps one). A save keeps
// them until the host says the team was written: the host sends the teams before that answer, and Settings drops a
// draft with no changes when the teams come (js/settings/teams.js), so a save that then fails would lose what you made.

/**
 * @typedef {{
 *   hasChanges: () => boolean,
 *   isSaving: () => boolean,
 *   reset: (changed: boolean) => void,
 *   edited: () => void,
 *   saving: () => (written: boolean) => boolean,
 * }} TeamDraft
 */

/**
 * @param {() => boolean} [differs] whether the team shown differs from the one that's saved: an edit taken back by hand
 *   leaves no changes
 * @returns {TeamDraft}
 */
export function teamDraft(differs = () => true) {
  let changed = false;
  /** Goes up with every edit and every other team shown, so a save's answer knows whether the draft is still what it sent. */
  let version = 0;
  /** The save waiting for its answer. @type {{ version: number } | null} */
  let waiting = null;
  return {
    hasChanges: () => changed,
    /** Whether all of it is on its way to the host. */
    isSaving: () => waiting?.version === version,
    /** Another team shown, or none: changed for a new one, else not. */
    reset(isNew) {
      changed = isNew;
      version++;
      waiting = null;
    },
    edited() {
      version++;
      // What's saved isn't known while a save waits.
      changed = waiting !== null || differs();
    },
    /**
     * A save sent. The draft keeps its changes till the answer: written, and nothing edited or shown since, it has none.
     * Returns whether the answer is what saved it.
     */
    saving() {
      changed = true;
      const sent = { version };
      waiting = sent;
      return written => {
        if (waiting !== sent) return false;
        waiting = null;
        if (!written) return false;
        changed = version !== sent.version && differs();
        return !changed;
      };
    },
  };
}
