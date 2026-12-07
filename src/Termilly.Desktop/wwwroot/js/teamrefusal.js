// @ts-check
// The field of a refused save that Settings › Teams still has to show (js/teamform.js keeps one): it's focused when the
// form is next drawn.

import { SPECIALIST_FIELD } from './constants.js';

/** @typedef {import('./teamstate.js').SpecialistRefusal} SpecialistRefusal */

export function refusedField() {
  /** @type {SpecialistRefusal | null} */
  let waiting = null;
  return {
    /** @param {SpecialistRefusal} at the row as the form has it now */
    keep(at) { waiting = at; },
    drop() { waiting = null; },
    waits: () => waiting !== null,
    /** Once the form is drawn in `main`. @param {HTMLElement} main */
    focus(main) {
      if (!waiting) return;
      const { row, field } = waiting;
      waiting = null;
      const cls = field === SPECIALIST_FIELD.name ? `tm-spec-${field}` : `tm-${field}`;
      /** @type {HTMLElement | null} */ (main.querySelector(`.tm-editor[data-row="${row}"] .${cls}`))?.focus();
    },
  };
}
