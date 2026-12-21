// @ts-check
// An agent's session coming back after a restart (snapshot.js types `claude --resume <session>`, or `codex resume
// <session>`, at the shell's first prompt): until the agent runs (its program is there, or its hooks report in), an overlay covers the terminal with a spinner, what's typed is held (typed into
// the shell around the command, it spoiled it), and phones don't open it (js/phone.js). If the shell is still at its
// prompt a while after the command went (a size change or a key took it), the command goes once more. An agent that
// exits at once (its session is gone) ends it, as does a second try that leaves the shell at its prompt. Esc cancels:
// the command isn't typed (or typed again), and the terminal is the user's.

import { send } from './host.js';
import { PAGE } from './protocol.js';
import { state, on, emit, runningAgent, EVENTS } from './store.js';
import { agentKind } from './agentkinds.js';
import { CLAUDE_PROMPT_BOX } from './constants.js';
import { startingAgent, coverTitle, drawCover, removeCover, showDidntStart } from './agentstart.js';
import { atPrompt, showsInputMark, showsPromptBox } from './buffer.js';
import { resumeStep } from './startuplog.js';

/** Typed this long ago and still at a prompt: once more. */
const RETRY_AFTER_MS = 15_000;
/** A new agent's cover goes after this long whatever happened (a shell that doesn't mark its commands can't say one failed). */
const FRESH_MAX_MS = 60_000;
/** The key that cancels, as the terminal sends it. */
export const CANCEL_KEY = '\x1b';

/**
 * A terminal's agent session is resuming (snapshot.js): from now until the agent runs, or Esc.
 * @param {Tab} tab
 * @param {string} session
 * @param {string} kind which agent (AGENT_KIND)
 * @param {boolean} [early] its shell started before the page was up (EarlyAgents.cs), the command typed already
 */
export function startResuming(tab, session, kind, early = false) {
  tab.resuming = { session, kind, command: null, retried: false, timer: 0, early };
  resumeStep(tab.id, `${kind} waits for its terminal`);
  drawCover(tab);
}

/**
 * A new agent is starting in a terminal (its first command, as resuming does for a saved session): until it runs, or
 * Esc, which shows the terminal and lets it go on starting.
 * @param {Tab} tab
 * @param {string} kind which agent (AGENT_KIND)
 */
function startStarting(tab, kind) {
  const r = { session: null, kind, command: null, retried: false, timer: 0, fresh: true };
  tab.resuming = r;
  r.timer = window.setTimeout(() => { if (tab.resuming === r && !settling.has(tab)) done(tab, false, 'still not running, the terminal shown'); }, FRESH_MAX_MS);
  resumeStep(tab.id, `${kind} starts`);
  drawCover(tab);
}

/** @param {Tab | null | undefined} tab */
export const isResuming = tab => !!tab?.resuming;

/**
 * The resume command went to the shell: if the shell's still at its prompt a while later, it goes once more.
 * @param {Tab} tab
 * @param {string} command
 */
export function resumeTyped(tab, command) {
  const r = tab.resuming;
  if (!r) return;
  r.command = command;
  // A new agent's command isn't typed again: one that doesn't start says so (commandEnding).
  if (r.fresh) return void watchScreen(tab, r);
  // Whether the shell has left its prompt for it at a check.
  let took = false;
  const check = () => {
    const term = tab.view?.term;
    // An agent that runs has taken the command: its own input line can look like a shell prompt.
    if (tab.resuming !== r || !term || tab.exited || runningAgent(tab)) return;
    // So has a command the shell says runs (the host may not report the agent: Show activity off), unless it's one a
    // key spoiled: looked at again later, in case it ends at the prompt.
    if (shellTookIt(tab, term)) {
      took = true;
      r.timer = window.setTimeout(check, RETRY_AFTER_MS);
      return;
    }
    // Back at what looks like a prompt after leaving it, with no marks to say the command ended: an agent's own input
    // line can look like one, so nothing is typed into it.
    if (took && !tab.shellMarks) return;
    // Typed twice and still at the prompt (a shell that doesn't mark its commands' ends): the agent didn't start.
    if (r.retried) return void gaveUp(tab);
    r.retried = true;
    // The command still on the line (its Enter didn't get through) only needs the Enter.
    send(PAGE.input, { id: tab.id, data: `${typedLine(term).endsWith(command) ? '' : command}\r` });
    resumeStep(tab.id, 'command typed again, the first one did not take');
    r.timer = window.setTimeout(check, RETRY_AFTER_MS);
  };
  r.timer = window.setTimeout(check, RETRY_AFTER_MS);
  watchScreen(tab, r);
}

/** How often, with Show activity off, a resuming terminal is looked at for its agent having taken over. */
const SCREEN_LOOK_MS = 1000;

/** Whether the host reports what each terminal runs (Settings › Terminal › Activity spinner): off, it reports nothing. */
const activityShown = () => state.settings.interface.showActivity !== false;

/**
 * Whether the shell took the resume command: it says a command runs (a shell that marks them; a command typed and not
 * run yet isn't), or, a shell that doesn't mark them, it has left its prompt.
 * @param {Tab} tab
 * @param {any} term
 */
const shellTookIt = (tab, term) => (tab.shellMarks ? !!tab.running : !atPrompt(term));

/**
 * The line the cursor is on, with the rows it wrapped from, trimmed at its end.
 * @param {any} term
 */
const typedLine = term => {
  const buffer = term.buffer.active;
  let y = buffer.baseY + buffer.cursorY;
  let text = buffer.getLine(y)?.translateToString(true) ?? '';
  while (y > 0 && buffer.getLine(y)?.isWrapped) text = (buffer.getLine(--y)?.translateToString(false) ?? '') + text;
  return text.trimEnd();
};

/** Whether the agents report through their hooks (Settings › Agents › Agent integration): off, Claude's don't. */
const hooksOn = () => state.settings.agents.integration !== false;

/**
 * Whether a resume waits for the agent's program to be seen, its screen drawn: Codex's (its first hook waits for a
 * prompt), one started early, one whose hooks are off, and a new agent (its hook may not come: a hook left out).
 * A hook that reports first ends it all the same.
 * @param {NonNullable<Tab['resuming']>} r
 */
const waitsForScreen = r => !!r.fresh || !agentKind(r.kind).hookAtStart || r.early || !hooksOn();

/**
 * With Show activity off (now, or turned off while it resumes) the host never says the agent runs, which ends a resume
 * that waits for that (Codex's, and one started early): once the shell has taken the command, the agent drawing its
 * screen, and that going quiet, ends it instead. The screen's text against what it showed as the command began is
 * what counts (a shell's own control sequences change none of it), so an agent that loads silently isn't taken for one
 * that's drawn, and one drawn before a look still counts; one that changes nothing for SILENT_MAX_MS ends it all the
 * same, so a shell that doesn't mark its commands can't leave it up for good.
 * @param {Tab} tab
 * @param {NonNullable<Tab['resuming']>} r
 */
function watchScreen(tab, r) {
  if (!waitsForScreen(r)) return;
  let tookAt = 0;
  /** @type {string | null} what the screen showed at the first look after the shell took it, with no mark of its start */
  let firstSeen = null;
  const look = window.setInterval(() => {
    const term = tab.view?.term;
    if (tab.resuming !== r || tab.exited) return void clearInterval(look);
    if (!term || activityShown() || settling.has(tab)) return;
    if (!shellTookIt(tab, term)) {
      tookAt = 0;
      firstSeen = null;
      return;
    }
    tookAt ||= Date.now();
    const before = startScreens.get(tab) ?? (firstSeen ??= screenText(term));
    const drawn = changedSince(term, before);
    if (!drawn && Date.now() - tookAt < SILENT_MAX_MS) return;
    clearInterval(look);
    // Silent all along: its screen going quiet is all there is to wait for.
    settle(tab, { anyScreen: !drawn });
  }, SCREEN_LOOK_MS);
}

/** The longest an agent's command may change nothing on screen before its resume counts as done anyway. */
const SILENT_MAX_MS = 10_000;

/**
 * The text at the end of a terminal, without its spacing: what a resize or a reflow leaves as it was, and what an
 * agent drawing changes. Its last TAIL_ROWS rows, wherever it's scrolled to.
 * @param {any} term
 */
const screenText = term => {
  const buffer = term.buffer.active;
  const from = Math.max(0, buffer.length - TAIL_ROWS);
  // Only the suffix is compared. Stop as soon as we have it, even during a long conversation redraw.
  let tail = '';
  for (let y = buffer.length - 1; y >= from && tail.length < TAIL_CHARS; y--) {
    const line = buffer.getLine(y)?.translateToString(true) ?? '';
    tail = line.replace(/\s+/g, '') + tail;
  }
  return tail.slice(-TAIL_CHARS);
};

/** How many rows at a terminal's end are compared, and how much of the text at its end. */
const TAIL_ROWS = 200;
const TAIL_CHARS = 400;

/**
 * Whether the terminal's text has changed since `before` (screenText): what was at its end isn't any more.
 * @param {any} term
 * @param {string} before
 */
const changedSince = (term, before) => {
  const now = screenText(term);
  // As much of the end as both have: a reflow may leave fewer characters in the rows compared.
  const k = Math.min(TAIL_CHARS, now.length, before.length);
  return before ? now.slice(-k) !== before.slice(-k) : now.length > 0;
};

/**
 * What a resuming terminal's screen showed as its shell began the resume command: the latest try's, so a retry isn't
 * measured against a first try that went wrong.
 * @type {WeakMap<Tab, string>}
 */
const startScreens = new WeakMap();
on(EVENTS.commandStarted, (/** @type {Tab} */ tab) => {
  const term = tab.view?.term;
  if (tab.resuming && term) startScreens.set(tab, screenText(term));
});

/**
 * The agent didn't come back (its session is gone, it failed to start): the terminal is the user's again, with the
 * agent's own words on why, and the session isn't tried again at the next start.
 * @param {Tab} tab
 */
function gaveUp(tab) {
  const r = tab.resuming;
  if (tab.start) tab.start.resumeSession = null;
  tab.resumingSession = null;
  done(tab, false, 'gave up, the shell still at its prompt');
  if (r?.fresh && r.command) didntStart(tab, r.kind, r.command);
}

/**
 * A new agent didn't start: a bar says so, and its Try again types the command once more, under the cover again.
 * @param {Tab} tab
 * @param {string} kind
 * @param {string} command
 */
function didntStart(tab, kind, command) {
  showDidntStart(tab, kind, () => {
    startStarting(tab, kind);
    send(PAGE.input, { id: tab.id, data: `${command}\r` });
    resumeTyped(tab, command);
  });
}

/**
 * Esc while it resumes: the resume is called off (a command still waiting for the prompt isn't typed). One already
 * typed has resumed the session, which stays known for the next start where the shell start kept it (Codex, which
 * says which session it is only after a prompt; see terminals.js runPendingCommand).
 * @param {Tab} tab
 */
export function cancelResume(tab) {
  const typed = !!tab.resuming?.command;
  // A new agent goes on starting, in sight.
  if (tab.start && !tab.resuming?.fresh) {
    tab.start.command = null;
    if (!typed) tab.start.resumeSession = null;
  }
  if (!typed) tab.resumingSession = null;
  done(tab, false, 'cancelled with Esc');
}

/**
 * The background host kept the terminal's shell running, agent and all: there's nothing to resume, and the terminal
 * goes on as it was, without the overlay.
 * @param {Tab} tab
 */
export const keptAgent = tab => done(tab, false, 'kept running by the background host');

/**
 * Resuming is over: the session is back (resumed), or Esc. A session that's back is at the terminal's end, where its
 * view goes; the restart put the view where it was before (terminals.js scrollRestored), above what the agent drew.
 * @param {Tab} tab
 * @param {boolean} [resumed]
 * @param {string} [how] how it ended, for startup.log
 */
function done(tab, resumed = false, how = resumed ? 'agent back' : 'over without the agent') {
  settling.get(tab)?.();
  if (!tab.resuming) return;
  clearTimeout(tab.resuming.timer);
  tab.resuming = null;
  removeCover(tab);
  if (resumed) {
    resumedTabs.add(tab);
    tab.view?.term?.scrollToBottom();
  }
  resumeStep(tab.id, how);
  shownBack(tab);
  emit(EVENTS.tab, tab);
}

/** Resuming terminals whose shell has drawn its agent's prompt box since the page opened them. @type {WeakSet<Tab>} */
const heard = new WeakSet();
/** The end of what a resuming terminal's shell wrote, kept with the next part: a box can come in several. @type {WeakMap<Tab, string>} */
const lastWritten = new WeakMap();

/**
 * Its shell wrote to the terminal (main.js: its output, or what it wrote before the page had it). With its agent's
 * prompt box drawn in it, the box on screen is this session's, not the saved output's (which a cursor move or a colour
 * alone leaves there).
 * @param {Tab} tab
 * @param {string} data
 */
export function heardFromShell(tab, data) {
  const box = tab.resuming && agentKind(tab.resuming.kind).promptBox;
  if (!box || heard.has(tab)) return;
  const written = (lastWritten.get(tab) ?? '') + data;
  lastWritten.set(tab, written.slice(-CLAUDE_PROMPT_BOX.keptLength));
  if (box.drawn.test(written)) heard.add(tab);
}

/** Resumed terminals startup.log has noted on screen. @type {WeakSet<Tab>} */
const noted = new WeakSet();
/** Terminals opened and still writing their saved output: not on screen until it's in. @type {WeakSet<Tab>} */
const writing = new WeakSet();

/**
 * A terminal opened with saved output to write (terminals.js openTerminal): it's on screen once that's in.
 * @param {Tab} tab
 */
export const outputComing = tab => void writing.add(tab);

/**
 * Notes in startup.log when a resumed agent's terminal is on screen: its agent back and its terminal open with its saved
 * output in, whichever came last (after a restart some open in turns, terminals.js openHeld). Once per terminal.
 * @param {Tab} tab
 * @param {boolean} [written] its saved output has just been written
 */
export function shownBack(tab, written = false) {
  if (written) writing.delete(tab);
  const open = state.tabs.get(tab.id) === tab && !!tab.view?.term;
  if (tab.resuming || !resumedTabs.has(tab) || !open || writing.has(tab) || noted.has(tab)) return;
  noted.add(tab);
  resumeStep(tab.id, 'on screen');
}

/** Terminals whose agent session came back after a restart (not called off with Esc). @type {WeakSet<Tab>} */
const resumedTabs = new WeakSet();

/**
 * Whether a terminal's agent session came back after a restart, so its view belongs at the end rather than where it
 * was.
 * @param {Tab} tab
 */
export const wasResumed = tab => resumedTabs.has(tab);

// Its view is made after the snapshot is read: the overlay goes on once it's there. A new agent's terminal is covered
// from the start too.
on(EVENTS.terminalOpened, tab => {
  const kind = startingAgent(tab);
  if (kind) startStarting(tab, kind);
  else drawCover(tab);
});
// The session is back. Claude Code's hooks report in once it has loaded it (SessionStart). Codex's first hook waits
// for a prompt, which the overlay holds back: once its program runs (the host sees it), the session is back when its
// screen goes quiet, the conversation drawn.
on(EVENTS.agent, tab => { if (tab.resuming && tab.agent) done(tab, true); });
// The resume command itself ended before the agent reported in: it exited at once (`claude --resume` of a session
// that's gone says "No conversation found"). A command that only got spoiled on its way doesn't name the session,
// and is typed again (resumeTyped).
on(EVENTS.commandEnding, (/** @type {{ tab: Tab }} */ { tab }) => {
  const r = tab.resuming;
  // The resume command itself, not one a key typed before it spoiled (that one goes again: resumeTyped).
  if (r?.command && !tab.agent && tab.running?.command.trim().startsWith(r.command)) gaveUp(tab);
});
on(EVENTS.tab, tab => {
  // One started before the page was up has run for a while: its screen settling says it's back, hooks or not. One that
  // draws a prompt box is back once that shows, before its hooks report in.
  const r = tab.resuming;
  if (r && !settling.has(tab) && runningAgent(tab) && (waitsForScreen(r) || (agentKind(r.kind).promptBox && tab.view?.term))) settle(tab);
});

// A terminal closed while it waits: its timers and watching stop with it.
on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => {
  settling.get(tab)?.();
  if (tab.resuming) clearTimeout(tab.resuming.timer);
  tab.resuming = null;
});

/** How long an agent's screen stays still before its resumed session counts as drawn, and the longest wait for it. */
/**
 * Whether an agent started early is handed to the page only once drawn (EarlyShell.WhenDrawn): quiet on the page till
 * then, so its prompt box or its hooks end its resume, not quiet.
 * @param {NonNullable<Tab['resuming']>} r
 */
const handedLater = r => !!r.early && !r.fresh && !!agentKind(r.kind).promptBox && hooksOn();

const QUIET_MS = 1000;
const MAX_SETTLE_MS = 20_000;
/** Confirm the prompt survives a redraw before accepting input. */
const PROMPT_DRAWN_MS = 100;
/** Terminals waiting for their agent's screen to go quiet, and what stops the waiting. @type {WeakMap<Tab, () => void>} */
const settling = new WeakMap();

/**
 * Ends the resume once the agent's screen has been still for a moment with its input line up (or after MAX_SETTLE_MS),
 * after it has changed from what it showed as the resume command began: an agent that loads silently first isn't taken
 * for one that's back. An agent that draws a prompt box (Claude Code) is back as soon as that shows; one whose hooks
 * say it's back (not started early) waits for nothing else.
 * anyScreen: it changed nothing for long already, so the quiet alone counts.
 * @param {Tab} tab
 * @param {{ anyScreen?: boolean }} [how]
 */
function settle(tab, { anyScreen = false } = {}) {
  const term = tab.view?.term;
  if (!term) {
    done(tab, true);
    return;
  }
  let quiet = 0;
  // Stops watching (Esc calls it through done too); the timers below then end the resume as resumed.
  const stop = () => {
    clearTimeout(quiet);
    clearTimeout(cap);
    writes.dispose();
    settling.delete(tab);
  };
  const back = () => {
    stop();
    done(tab, true);
  };
  // An agent with an input line is back once that shows: Copilot goes quiet for seconds while it loads a session, and
  // a prompt typed then is spoiled. One that never shows it is let go at MAX_SETTLE_MS, as before.
  const kind = agentKind(tab.resuming?.kind);
  const mark = kind.inputMark;
  const ready = () => showsInputMark(term.buffer.active, mark);
  // A prompt box counts once its shell has written: the one in the saved output is last session's.
  const promptUp = () => !writing.has(tab) && (kind.readyAtInput && mark ? ready() : heard.has(tab) && showsPromptBox(term.buffer.active, kind.promptBox?.marks ?? null));
  // Its hooks would say it's back otherwise: only its prompt box ends it sooner.
  const later = !!tab.resuming && handedLater(tab.resuming);
  const byQuiet = anyScreen || !tab.resuming || (waitsForScreen(tab.resuming) && !later);
  const quietThenBack = () => ready() && back();
  const before = startScreens.get(tab);
  const drawn = () => anyScreen || before === undefined || changedSince(term, before);
  // A status line can keep updating long after the agent accepts input.
  let confirming = false;
  const look = () => {
    if (confirming && promptUp()) return;
    confirming = false;
    clearTimeout(quiet);
    if (!drawn()) return;
    if (promptUp()) {
      confirming = true;
      resumeStep(tab.id, 'input prompt visible');
      quiet = window.setTimeout(() => (promptUp() ? back() : look()), PROMPT_DRAWN_MS);
    } else if (byQuiet) quiet = window.setTimeout(quietThenBack, QUIET_MS);
  };
  const writes = term.onWriteParsed(look);
  const cap = byQuiet || later ? window.setTimeout(back, MAX_SETTLE_MS) : 0;
  look();
  settling.set(tab, stop);
}

/**
 * What a resuming terminal says, on the PC and the phone: Resuming the Codex session.
 * @param {Tab} tab
 */
export const resumingText = tab => (tab.resuming ? coverTitle(tab.resuming) : '');
