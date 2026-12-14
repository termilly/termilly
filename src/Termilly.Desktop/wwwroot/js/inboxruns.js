// @ts-check
// The notification center's schedule rows (js/inboxschedule.js), with what they keep between redraws: which ones show
// their whole output, and the outputs read so far (js/scheduleoutputs.js). Its buttons open, fold and copy an output.

import { scheduleEntry, OUTPUT_DATA, COPY_OUTPUT_DATA } from './inboxschedule.js';
import { scheduleOutputs } from './scheduleoutputs.js';
import { SETTING_VALUES } from './constants.js';

/** The buttons it answers, for the panel's click. */
export const RUN_OUTPUT_BUTTONS = `[${OUTPUT_DATA}], [${COPY_OUTPUT_DATA}]`;

/**
 * @param {{ read: (runId: string) => Promise<string | null>, copy: (text: string) => void, style: () => string, changed: () => void }} deps
 *   a run's output as text, the clipboard, the setting (SETTING_VALUES.scheduleOutput), and the panel's redraw
 */
export function inboxRuns({ read, copy, style, changed }) {
  const outputs = scheduleOutputs(read, changed);
  /** Rows whose whole output is open. @type {Set<string>} */
  const open = new Set();

  /** @param {import('./inbox.js').ScheduleNote} n */
  function viewOf(n) {
    const picked = style();
    const shown = open.has(n.id);
    // The output is read only when it's shown: always with Last lines, once opened with Last line.
    const needed = n.ran && (shown || picked === SETTING_VALUES.scheduleOutput.lastLines);
    return { style: picked, open: shown, output: needed ? outputs.get(n.id) : undefined };
  }

  return {
    /** @param {import('./inbox.js').ScheduleNote[]} notes */
    entries: notes => notes.map(n => scheduleEntry(n, viewOf(n))),
    /**
     * Forgets what rows that are gone kept.
     * @param {import('./inbox.js').ScheduleNote[]} notes
     */
    keep(notes) {
      const ids = new Set(notes.map(n => n.id));
      outputs.keep(ids);
      for (const id of open) if (!ids.has(id)) open.delete(id);
    },
    /**
     * A click on one of its buttons; true when it was one.
     * @param {HTMLElement} el
     */
    click(el) {
      const toggled = el.getAttribute(OUTPUT_DATA);
      const copied = el.getAttribute(COPY_OUTPUT_DATA);
      if (toggled) {
        if (!open.delete(toggled)) open.add(toggled);
        changed();
      } else if (copied) {
        const text = outputs.get(copied);
        if (text) copy(text.trimEnd());
      }
      return Boolean(toggled || copied);
    },
  };
}
