// @ts-check
// A button while what its click asked for is being done: a spinner in its label's place, which keeps its width, and no
// more clicks (css/menus.css .btn.busy).

const BUSY = 'busy';
const ARIA_BUSY = 'aria-busy';

/** A busy button's inside. @param {string} label its markup */
export const busyInside = label => `<span class="btn-label">${label}</span><span class="activity spin"></span>`;

/**
 * Makes a button busy, until the function it gives back is called.
 * @param {HTMLButtonElement} button
 * @returns {() => void}
 */
export function makeBusy(button) {
  const label = button.innerHTML;
  button.innerHTML = busyInside(label);
  button.classList.add(BUSY);
  button.disabled = true;
  button.setAttribute(ARIA_BUSY, String(true));
  return () => {
    button.innerHTML = label;
    button.classList.remove(BUSY);
    button.disabled = false;
    button.removeAttribute(ARIA_BUSY);
  };
}
