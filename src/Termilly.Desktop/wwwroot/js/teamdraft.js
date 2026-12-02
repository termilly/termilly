// @ts-check
// Whether the team shown in Settings › Teams has changes that aren't saved (js/teamform.js keeps one). A save keeps
// them until the host says the team was written: the host sends the teams before that answer, and Settings drops a
// draft with no changes when the teams come (js/settings/teams.js), so a save that then fails would lose what you made.

/**
 * @typedef {{
 *   hasChanges: () => boolean,
 *   reset: (changed: boolean) => void,
 *   edited: () => void,
 *   saving: () => (written: boolean) => boolean,
 * }} TeamDraft
 */

/** @returns {TeamDraft} */
export function teamDraft() {
  let changed = false;
  /** Goes up with every edit and every other team shown, so a save's answer knows whether the draft is still what it sent. */
  let version = 0;
  return {
    hasChanges: () => changed,
    /** Another team shown, or none: changed for a new one, else not. */
    reset(isNew) {
      changed = isNew;
      version++;
    },
    edited() {
      changed = true;
      version++;
    },
    /**
     * A save sent. The draft keeps its changes till the answer: written, and nothing edited or shown since, it has none.
     * Returns whether the answer is what saved it.
     */
    saving() {
      changed = true;
      const sent = version;
      return written => {
        if (!written || version !== sent) return false;
        changed = false;
        return true;
      };
    },
  };
}
