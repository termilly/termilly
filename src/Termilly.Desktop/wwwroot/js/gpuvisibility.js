// @ts-check
// A minimized window can keep the same viewport and report intersecting panes.
// Follow the owning document too, including when a pane moves to another window.
/** @param {HTMLElement} body @param {(visible: boolean) => void} changed */
export function observeVisibility(body, changed) {
  const doc = body.ownerDocument;
  const view = /** @type {typeof window} */ (doc.defaultView ?? window);
  let intersecting = false;
  let visible = false;
  let stopped = false;
  function update() {
    const next = intersecting && !doc.hidden;
    if (stopped || next === visible) return;
    visible = next;
    changed(next);
  }
  const observer = new view.IntersectionObserver(entries => {
    intersecting = entries.at(-1)?.isIntersecting ?? false;
    update();
  });
  doc.addEventListener('visibilitychange', update);
  observer.observe(body);
  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', update);
    observer.disconnect();
  };
}
