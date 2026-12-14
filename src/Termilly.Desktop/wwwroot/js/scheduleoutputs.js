// @ts-check
// Schedule runs' kept output, for their rows in the notification center (js/inboxschedule.js): each read once, as text,
// and the panel told when it's here so it draws it.

/**
 * @param {(runId: string) => Promise<string | null>} read a run's output as text; null when none was kept
 * @param {() => void} changed called when an output has been read
 */
export function scheduleOutputs(read, changed) {
  /** Read: the text, or null when none was kept. @type {Map<string, string | null>} */
  const texts = new Map();
  /** @type {Set<string>} */
  const reading = new Set();
  return {
    /**
     * A run's output; undefined while it's being read (asked for on the first call).
     * @param {string} runId
     * @returns {string | null | undefined}
     */
    get(runId) {
      if (texts.has(runId)) return texts.get(runId);
      if (reading.has(runId)) return undefined;
      reading.add(runId);
      read(runId).then(text => {
        if (!reading.delete(runId)) return;
        texts.set(runId, text);
        changed();
      });
      return undefined;
    },
    /**
     * Forgets the outputs of runs whose rows are gone.
     * @param {Set<string>} runIds
     */
    keep(runIds) {
      for (const id of [...texts.keys(), ...reading]) {
        if (runIds.has(id)) continue;
        texts.delete(id);
        reading.delete(id);
      }
    },
  };
}
