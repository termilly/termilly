// @ts-check
// The events an agent run out of sight prints, one JSON object a line (Codex's, Copilot's, OpenCode's).

/** What each event line starts with: a JSON object whose first key is its type. */
const EVENT_START = '{"type"';

/**
 * The events in a run's output; lines that aren't one are left out.
 * @param {string} output as text
 * @returns {any[]}
 */
export function eventsIn(output) {
  const events = [];
  for (const line of output.split(/\r?\n/)) {
    const text = line.trim();
    if (!text.startsWith(EVENT_START)) continue;
    try {
      events.push(JSON.parse(text));
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
    }
  }
  return events;
}
