// @ts-check
// An order the user changes by dragging (the sidebar's groups, its workspaces): one item taken out and put back before
// another, or last. Pure, so the tests can load it on its own.

/**
 * The order with one item moved before another, or to the end when there is none; the same array when nothing moves.
 * @template T
 * @param {T[]} order @param {T} item @param {T | null} before
 * @returns {T[]}
 */
export function movedBefore(order, item, before) {
  if (item === before || !order.includes(item)) return order;
  const rest = order.filter(x => x !== item);
  const at = before === null ? -1 : rest.indexOf(before);
  rest.splice(at < 0 ? rest.length : at, 0, item);
  return rest.every((x, i) => x === order[i]) ? order : rest;
}
