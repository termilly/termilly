// @ts-check
// What the page waits for before it shows at a start (main.js; the host shows the start-up screen until then).

/** nothing: it shows at once. paint: once what's there is painted. prompt: once the terminal in focus prints. */
export const READY_WAIT = Object.freeze({ nothing: 'nothing', paint: 'paint', prompt: 'prompt' });

/**
 * What a start waits for. Not for agents that resume: each one's terminal has its own cover until it's back
 * (agentstart.js), so the rest of the window can be used meanwhile.
 * @param {Tab | null | undefined} focused the terminal in focus
 */
export function readyWait(focused) {
  if (!focused) return READY_WAIT.nothing;
  return focused.resuming ? READY_WAIT.paint : READY_WAIT.prompt;
}
