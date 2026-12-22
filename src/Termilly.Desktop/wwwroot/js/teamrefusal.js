// @ts-check
// The field of a refused save that Settings › Teams › Team members still has to show (js/memberform.js keeps one):
// it's focused when the form is next drawn. Each field says which it is by data-mf-field (SPECIALIST_FIELD).

export function refusedField() {
  /** @type {string | null} */
  let waiting = null;
  return {
    /** @param {string} field one of SPECIALIST_FIELD */
    keep(field) { waiting = field; },
    drop() { waiting = null; },
    waits: () => waiting !== null,
    /** Once the form is drawn in `main`. @param {ParentNode} main */
    focus(main) {
      if (!waiting) return;
      const field = waiting;
      waiting = null;
      /** @type {HTMLElement | null} */ (main.querySelector(`[data-mf-field="${field}"]`))?.focus();
    },
  };
}
