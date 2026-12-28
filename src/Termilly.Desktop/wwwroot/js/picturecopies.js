// @ts-check
// Copies of the pictures pasted into a prompt box (js/compactpictures.js), under the numbers the agent gave them. The
// agent's input line holds the pictures themselves, but only that agent can read them there: a prompt that goes to a new
// agent takes these along (js/picturecarry.js). No DOM.

/** A picture's bytes, or null when they couldn't be read. @typedef {Blob | null | Promise<Blob | null>} Copy */
/**
 * A picture asked for that hasn't shown in the line yet: before: the numbers there when it was; waiting: whether the
 * box still waits for it; batch: shared by those asked for while another was awaited, as the agent doesn't say which
 * of them a mark is.
 * @typedef {{ copy: Copy, before: ReadonlySet<number>, at: number, waiting: boolean, batch: object }} Expected
 */

export class PictureCopies {
  #now;
  /** @type {Map<number, { copy: Copy, at: number, batch?: object }>} */
  #kept = new Map();
  /** @type {Expected[]} */
  #coming = [];

  /** @param {() => number} now the clock */
  constructor(now) {
    this.#now = now;
  }

  /**
   * A picture was asked for; `settle` gives it its number.
   * @param {Copy} copy
   * @param {number[]} shown the pictures in the line now
   * @returns {Expected}
   */
  expect(copy, shown) {
    for (const n of this.#kept.keys()) if (!shown.includes(n)) this.#kept.delete(n);
    // An empty line starts anew: what never came is of no more use.
    if (!shown.length) this.#coming = this.#coming.filter(c => c.waiting);
    const expected = { copy, before: new Set(shown), at: this.#now(), waiting: true, batch: this.#coming.find(c => c.waiting)?.batch ?? {} };
    this.#coming.push(expected);
    return expected;
  }

  /** The line shows these pictures now: the new ones are those asked for, in that order. @param {number[]} shown */
  settle(shown) {
    for (const n of shown) {
      if (this.#kept.has(n)) continue;
      const at = this.#coming.findIndex(c => !c.before.has(n));
      if (at >= 0) this.#kept.set(n, this.#coming.splice(at, 1)[0]);
    }
  }

  /** Whether a picture asked for has its number. @param {Expected} expected */
  came(expected) {
    return !this.#coming.includes(expected);
  }

  /**
   * A picture asked for didn't come. Which one of its batch that was isn't known, so none of their copies is trusted.
   * @param {Expected} expected
   */
  missed(expected) {
    this.#coming = this.#coming.filter(c => c !== expected);
    for (const c of this.#coming) if (c.batch === expected.batch) c.copy = null;
    for (const [n, kept] of this.#kept) if (kept.batch === expected.batch) this.#kept.delete(n);
  }

  /** The numbers may change unseen: no copy is trusted any more. */
  doubt() {
    this.#kept.clear();
    for (const c of this.#coming) c.copy = null;
  }

  /** The copy of a picture in the line, to show; null without one, when it's from before `since` (as `of`), or while others pasted with it are awaited, as it may be of one of those. @param {number} number @param {number} since */
  copyOf(number, since) {
    const kept = this.#kept.get(number);
    const unsure = !!kept?.batch && this.#coming.some(c => c.batch === kept.batch);
    return kept && !unsure && kept.at > since ? kept.copy : null;
  }

  /** Whether a picture asked for may still show in the line. */
  get arriving() {
    return this.#coming.some(c => c.waiting);
  }

  /** @param {number} number @param {Copy} copy */
  keep(number, copy) {
    this.#kept.set(number, { copy, at: this.#now() });
  }

  /**
   * A picture was removed from the line.
   * @param {number} number
   * @param {boolean} renumbers whether the agent numbers the later ones again (Codex)
   */
  removed(number, renumbers) {
    const now = (/** @type {number} */ n) => (renumbers && n > number ? n - 1 : n);
    this.#kept = new Map([...this.#kept].filter(([n]) => n !== number).map(([n, kept]) => [now(n), kept]));
    for (const c of this.#coming) c.before = new Set([...c.before].filter(n => n !== number).map(now));
  }

  /** The pictures went with a prompt. */
  clear() {
    this.#kept.clear();
    this.#coming = [];
  }

  /**
   * The copies of the pictures in the line. One from before `since` may be of another picture by now, and while one asked
   * for never came, which picture got which number isn't known: these are missing.
   * @param {number[]} numbers
   * @param {number} since ms since the epoch
   * @returns {Promise<{ pictures: Map<number, Blob>, missing: number[] }>}
   */
  async of(numbers, since) {
    this.settle(numbers);
    const known = !this.#coming.length;
    const found = await Promise.all(numbers.map(async n => {
      const kept = this.#kept.get(n);
      return { n, copy: known && kept && kept.at > since ? await kept.copy : null };
    }));
    return {
      pictures: new Map(found.flatMap(({ n, copy }) => (copy ? [[n, copy]] : []))),
      missing: found.flatMap(({ n, copy }) => (copy ? [] : [n])),
    };
  }
}
