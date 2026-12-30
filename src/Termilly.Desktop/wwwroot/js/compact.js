// @ts-check
// The compact view of an agent terminal (Claude Code or Codex): instead of the terminal, one line per step, read from
// the agent's session file by the host (Features/CompactFeed.cs) and drawn by compactlines.js, with a prompt box of
// its own that types into the agent. The terminal keeps running underneath at its size, so switching never redraws
// the agent; a switch in the pane's header (header.js) flips between the views, remembered per terminal (agentview.js: how
// much of the agent shows, and in which style).

import { ownPrompts } from './chatprompts.js';
import { HOST } from './protocol.js';
import { wireFeedScrollToEnd } from './scrolltoend.js';
import { wireFeedFade } from './feedfade.js';
import { onHost } from './host.js';
import { state, on, emit, wsById, persist, agentChanged, handoverProgress, EVENTS } from './store.js';
import { AGENT_STATE, AGENT_KIND, COMPACT_KIND, COMPACT_LIMIT, COMPACT_VERB, CLAUDE_TOOL, HOOK_EVENT, SETTING_VALUES } from './constants.js';
import { agentKind } from './agentkinds.js';
import { chatAgent, chatKind, chatRuns, chatReports, chatSession, typeInChat, followSession, reachesAgent } from './chatagent.js';
import { escapeHtml, COPIED } from './ui.js';
import { copyOut } from './textmenu.js';
import { showMenu, closeAnchoredIn } from './popups.js';
import { viewMenuItems } from './agentviewmenu.js';
import { WORKING_DOT } from './agentworking.js';
import { setSetting } from './preferences.js';
import { STYLE_SETTING } from './settings/agentstyles.js';
import { SECTION } from './settings/page.js';
import { repoOf } from './gitstatus.js';
import { GIT_TAB } from './gitwindowstate.js';
import { find, POINTER_ENTER, POINTER_LEAVE } from './dom.js';
import { VIEWS, pickedView, savedView, styleNow, keepAmount, amountFor, showsStep, picksOf, groupsNow } from './agentview.js';
import { placeOfPart } from './chatparts.js';
import { replyCode, drawCodeBeside, clickCode, codeBarNow } from './chatcode.js';
import { isGrouped, GROUPED_CLASS, CLOSED_GROUP, IN_GROUP, setToggle } from './compactgroups.js';
import { agentFont, agentFontSize } from './agentfont.js';
import { underShown } from './compactsteps.js';
import { COUNT_MS, writeTimes } from './sincetimes.js';
import { agentInput, fontStack, isTerminalReply } from './terminals.js';
import { agentFolder, spacedNames } from './compactdrop.js';
import { wireBoxFiles, boxText, takeBoxText, putBackBoxText, putBoxFiles, noteFolder } from './boxfileview.js';
import { beforeEnter } from './api.js';
import { showsInput, cursorRow } from './together.js';
import { replyCopyText } from './replytables.js';
import { linesParts, OPEN_TERMINAL, GOTO, CHANGES_BUTTON, COPY_REPLY, showsAgentChanges } from './compactlines.js';
import { picturesOf, takenWords, sendParts, markOf } from './pictureline.js';
import { wirePictures, showPictures, shownPictures, removingPicture, pictureCopies } from './compactpictures.js';
import { takePictures, nothingTaken, typeCarried } from './picturecarry.js';
import { lineLinks, clickLink, linkedFile, placeOf } from './compactlinks.js';
import { resolveIn } from './changes.js';
import { writtenText } from './chatlinktext.js';
import { collect, paged, wholeDialog, asksYes } from './copilotdialog.js';
import { copilotForm } from './copilotform.js';
import { takenStep, TAKEN } from './commandtaken.js';
import { readMenu, copilotMenu, cardHtml, menuKey, stillAsks, keyedByWhatShows, picksAnswer, stepPointedIn, PROMPT_START } from './compactcard.js';
import { questionMenu } from './compactaskmenu.js';
import { wireInput } from './compactinput.js';
import { typedByTermilly } from './typedbytermilly.js';
import { PROMPT, CLOSED } from './workersaid.js';
import { COMPOSER_HTML, INPUT, SEND_BUTTON, showSendOrStop, stopsShown, takesKeyboardOnShow, wireClickToBox } from './compactcomposer.js';
import { wireTools } from './compacttools.js';
import { wireMode, showMode } from './compactmode.js';
import { showToast } from './toasts.js';
import { copyTable } from './tablecopy.js';
import { asksPermission } from './inboxanswered.js';
import { wireWorksIn, showWorksIn, startsInWorktree, sendToWorktree, isMoving } from './worksin.js';
import { goesAway, picksAway, takesAlong, backHere, wentAway, couldntGo, placeholderAway } from './nextprompt.js';
import { sendToNewAgent, isSendingAway, mergesToTell, toldMerges, sentScreen } from './sentprompts.js';
import { withSentPrompts, wireSentPrompts } from './sentlines.js';
import { withMergedNote, withoutMergedNote, ownChat } from './nextpromptrules.js';
import { firstGuides, typesGuides } from './guides.js';
import { typedWithGuides, isAgentCommand } from './guiderules.js';
import { linkTasks } from './worktreetasks.js';
import { earlierLines, isEarlier } from './chatearlier.js';
import { handingTo, staysCovered } from './handoverrules.js';
import { startPromptTasks } from './prompttasks.js';
import { withTasksNote } from './todomention.js';
import { workersHtml, wireWorkers } from './workercards.js';
import { questionsHtml, waitingIn, wireQuestions, questionKey } from './compactquestions.js';
import { watchQuestions } from './questions.js';
import { setupHtml, wireSetup } from './worktreesetup.js';
import { stoppedHtml } from './compactstopped.js';
import { doneHtml, wireDone } from './worktreedone.js';
import { cardKey } from './compactcardkeys.js';
import { wireTypedAnswer, focusTyped, typedDraft, keepTypedDraft } from './compactanswer.js';
import { stoppedNow } from './compactstop.js';
import { wireViewMenu, setSelectAll } from './termclipboard.js';
import { selectWhole, selectFeed, selectInView } from './termselect.js';
import { liveRow, typedPrompt, inputLine, inputRow, inputShown, suggestedPrompt, screenRows, rowsWithScrollback, drawerHolds, coverTerminal, isMenuPointer, inputEmpty, NO_DRAWER } from './compactdrawer.js';
import { showCommands, commandsShown, emptyInputBox } from './nativecommands.js';
import { BOX_KEY } from './compactkeyrules.js';
import { settling } from './sizesettling.js';
import { setup, setupOnScreen, signIn, pickerOnScreen, SETUP_AFTER_MS, SETUP_HANDED_MS } from './compactsetup.js';
import { setCovered } from './terminalcover.js';
import { followOnResize } from './feedfollow.js';
import { showPreview } from './compactpreview.js';
import { chatPictures, watchPictures, wireChatPictures } from './chatpictures.js';
import { offersAllowAll, allowAllHtml } from './allowallbutton.js';
import { noteDraft } from './draftmark.js';
import { followKeys, exactText, forgetDraft, addToDraft, goesAsPaste } from './compacttyped.js';
import { setPromptBox, PASTE_START, PASTE_END } from './agentbox.js';
import { pickSame } from './printedline.js';
import { drawFeed, feedDiffers, layOutForJump } from './feedparts.js';
import { showNews } from './newsplace.js';
import { askIn } from './worktreeasks.js';
import { lineCache } from './linecache.js';
import { inHiddenWorkspace } from './workspacelayer.js';
import { isFocusView } from './workspaceview.js';

/** @typedef {import('./compactlines.js').CompactLine} CompactLine */

/** The feed's lines a jump from My prompts can land on (a tool's whole text is its title). */
/** Who copied a reply, as Clipboard shows it. */
const REPLY_SOURCE = 'Chat';
const FINDABLE = `${PROMPT}, .cv-reply, .cv-tool, .cv-act-row, .cv-thinking`;
const TITLED = '.cv-tool, .cv-act-row';
/** How many of its first characters a line is matched by, and how long the one found stays marked (ms). */
const FIND_CHARS = 60;
const FOUND_CLASS = 'cv-found';
const FOUND_MS = 1600;
/** A prompt its arrows scrolled to: its words glow for the same time (css/agentview.css). */
const REACHED_CLASS = 'cv-reached';

/** The views the header's view button picks between. */
const { agentView: VIEW } = SETTING_VALUES;
/** What a click in the feed shows or hides (compactsteps.js), and whether it shows now. */
const TOGGLES = '[data-toggle]';
const EXPANDED = 'aria-expanded';
/** A chapter's steps, folded away (compactchapters.js). */
const FOLDED_STEPS = '.cv-chapter-steps[hidden]';
/** A running step's time, and how often it's written again. */

/** The header's view button (header.js has it). */
const VIEW_ENTRY = Object.freeze({ id: 'view', label: 'Agent view' });

/** Enter, as a terminal gets it. */
const ENTER = '\r';
/** Esc, as a terminal sends it: stops the agent's turn. */
const ESCAPE = '\x1b';
/** Arrow down, as a terminal sends it: moves the agent's pointer down its menu. */
const ARROW_DOWN = '\x1b[B';
/** The view's class while its drawer shows the terminal's own rows under it. */
const DRAWER_CLASS = 'drawer';
/** The pane's class while it shows the compact view (the terminal is hidden under it). */
const SHOWN_CLASS = 'compact-on';
/** The view's class on a paired computer's terminal: that computer's files can't be opened here (css/agentview.css). */
const ELSEWHERE_CLASS = 'elsewhere';
/** The prompt box. */
/** The feed: the lines, and the card for a question. */
const FEED = '.cv-feed';
/** The feed's class while the mouse is over the view: its scrollbar thumb shows (css/scrollbars.css). */
const POINTED = 'pointed';
const FEED_WRAP = '.cv-feed-wrap';
/** The note in a feed with nothing in it yet. */
const EMPTY_NOTE = '.cv-empty';
/** The view of a new chat: in Focus its prompt box is in the middle (css/focuschat.css). */
const NEW_CHAT_CLASS = 'new-chat';
/** What a sent prompt's line needs of the question its agent asks (js/sentlines.js). */
export const SENT_ASKS = Object.freeze({ menuOf: (/** @type {Tab} */ tab) => menuOf(tab), pick: (/** @type {Tab} */ tab, /** @type {string} */ key, /** @type {string} */ menu) => pick(tab, key, menu) });
/** A card's button that shows all its question says. */
const PREVIEW = '.cv-preview-btn';
/** A permission card's Allow and Deny, when its prompt wasn't read off the screen (the hook answers them). */
const ALLOW = '.cv-allow';
const DENY = '.cv-deny';
/** Each of them and whether it allows. @type {[string, boolean][]} */
const PERMISSION_ANSWERS = [[ALLOW, true], [DENY, false]];
/** The classes of a card's buttons that show the terminal and the preview, and of Allow and Deny. */
const CARD_BUTTONS = Object.freeze({ open: OPEN_TERMINAL.slice(1), preview: PREVIEW.slice(1), allow: ALLOW.slice(1), deny: DENY.slice(1) });
/** A permission card's "Allow all from now on". */
const ALLOW_ALL = '.cv-allow-all';
/** A prompt taller than the screen is looked for this many rows up the terminal's scrollback. */
const SCROLLBACK_ROWS = 500;
/**
 * What starts each agent's prompts, up the scrollback (another agent's: either).
 * @type {Readonly<Record<string, string>>}
 */
const PROMPT_STARTS = Object.freeze({ [AGENT_KIND.claude]: PROMPT_START.rule, [AGENT_KIND.codex]: PROMPT_START.gap });
/** A card in the feed: data-menu holds the key of the menu it shows. */
const CARD = '.cv-card';
/** A card's choice buttons: data-choice holds the key that picks it. */
const CHOICE = '[data-choice]';
/** A card's button for the row that goes on, under a question with several picks (Next, Submit). */
const STEP = '[data-step]';
/** The row a step's answers are sent from: the only question's (the others go on to the next question). */
const SUBMIT_STEP = 'Submit';
/** A choice picked on a card isn't pressed again on the same menu for this long (the agent takes a moment to move on). */
const REPICK_MS = 2000;
/** Within this many pixels of the bottom, the feed counts as following the newest line. */
const FOLLOW_SLACK_PX = 40;
/** The view's text size and font (js/agentfont.js; app.css sizes the rest from it). */
const TEXT_SIZE = '--cv-size';
const TEXT_FONT = '--cv-font';

const VIEW_HTML = `
  <div class="cv-feed-wrap"><div class="cv-feed" tabindex="-1"></div></div>
  <div class="cv-live">Live terminal below: keys go to the agent</div>
  <div class="cv-picks-place"><div class="cv-picks" hidden></div></div>
  ${COMPOSER_HTML}`;

/**
 * A terminal's compact view: what the host sent of its session, the elements showing it, and the prompt being typed.
 * @typedef {{ lines: CompactLine[], session: string | null, el: HTMLElement | null, frame: number, frameWin: Window | null, sending: Promise<void>, writes: { dispose(): void } | null,
 *   picked?: { menu: string, at: number }, ready?: boolean, drawer?: boolean, drawerFrame?: number, settleTimer?: number, setupTimer?: number, drawerWin?: Window,
 *   resizes?: { dispose(): void }, mentions?: { close(): void }, drawerRow?: number, drawerMenu?: boolean, started?: boolean, runningSince?: number, sendingNow?: number, carrying?: number, sentAt?: number, typing?: boolean, asked?: number, askedBy?: object | null, waiting?: boolean,
 *   keys?: import('./compacttyped.js').TypedKeys, keysTerm?: object, suggestion?: string | null, takeLater?: number, toggled?: Map<string, boolean>, counting?: number, copilot?: import('./copilotdialog.js').Collected | null, copilotPaging?: number,
 *   made: import('./linecache.js').LineCache, waits?: boolean, fresh?: boolean, answered?: boolean, known?: string | null, openAll?: boolean }} CompactState
 *   drawerMenu: whether a list of the agent's own opened the drawer; started: whether the agent has shown its input line since it started; sendingNow: how many prompts the prompt box is typing into the agent; carrying: how many times pictures are now being taken out of its line, or pasted into it; asked: how many questions the agent has asked; askedBy: the report that asked the last one; keys: the keys typed into keysTerm since its last Enter; suggestion: the prompt the agent suggests, which the empty box shows; takeLater: the timer that moves typed words into the box once an Enter has settled; toggled: what the user opened or closed in the feed; counting: the timer that counts a running step's time; copilot: what was read of the Copilot dialog on the screen, page by page; copilotPaging: the timer that pages it down; made: the lines' HTML as last drawn; waits: whether it's drawn once its workspace shows; fresh: a new chat, with nothing in it but the note; answered: whether the host has sent the session's lines, even none; known: the session that had lines; openAll: every group of steps is open, to find a line in one
 */

/**
 * @param {Tab} tab
 * @returns {CompactState}
 */
const compactOf = tab => /** @type {CompactState} */ (tab.compact ??= { lines: [], session: null, el: null, frame: 0, frameWin: null, sending: Promise.resolve(), writes: null, made: lineCache() });

/**
 * Whether the terminal shows its compact view (or the minimal or detailed one): the user switched it on, and an agent runs there.
 * @param {Tab} tab
 */
export const isCompact = tab => !!tab.compactView && hasCompact(tab);

/**
 * Select all in the terminal (the keys, and its own right-click menu): while its Compact or Minimal view shows, the
 * terminal rows its drawer leaves uncovered, or with the drawer shut the whole feed; else the terminal's whole
 * output. False when there's no terminal, so the keys go on.
 * @param {Tab | null} tab
 */
export function selectAllShown(tab) {
  if (!tab) return false;
  const c = isCompact(tab) ? compactOf(tab) : null;
  if (!c?.el || c.el.hidden) return selectWhole(tab.view?.term);
  return selectInView({ term: tab.view?.term, feed: find(c.el, FEED), drawerRow: c.drawer ? c.drawerRow ?? 0 : null });
}
setSelectAll((term, tab) => (tab ? selectAllShown(tab) : selectWhole(term)));

/**
 * Whether the header shows the switch: an agent runs in the terminal, and its sessions can be read.
 * @param {Tab} tab
 */
export const hasCompact = tab => !!chatKind(tab) && agentKind(chatKind(tab)).compact;

/**
 * Switches how much of the agent the terminal shows, up to its own screen.
 * @param {Tab} tab
 * @param {string} view one of SETTING_VALUES.agentView
 */
function setView(tab, view) {
  const was = pickedView(tab);
  if (was === view) return;
  keepAmount(tab, was);
  tab.compactView = savedView(view);
  persist();
  // Between the amounts only what the feed shows changes.
  if (was !== VIEW.full && view !== VIEW.full) {
    updateSwitch(tab);
    render(tab);
    return;
  }
  apply(tab);
  // Its done card shows only in the Chat, so the workspace list's Needs you dot comes or goes (js/listactivity.js).
  emit(EVENTS.tab, tab);
  if (view === VIEW.full) {
    giveTyped(tab);
    tab.view?.term?.focus();
    return;
  }
  takeTyped(tab);
  focusInput(tab);
}

/**
 * Words typed in the agent's terminal and not sent move into the prompt box as the view comes on: the box shows
 * them, and sending it doesn't add to them in the agent's input line. That line is cleared with the drawer kept shut
 * meanwhile, as for a prompt the box sends.
 * @param {Tab} tab
 */
function takeTyped(tab) {
  const term = tab.view?.term;
  const c = compactOf(tab);
  // Not while the box types a prompt into the agent: that's in its input line until its Enter.
  if (!term || c.sendingNow) return;
  if (!canTake(tab)) {
    takeOnceSettled(tab);
    return;
  }
  // Read once what the terminal has been sent so far is drawn: a prompt just sent with Enter has left the line then.
  // The drawer stays shut from now, not only once the words are found: it would open on them meanwhile.
  c.sendingNow = (c.sendingNow ?? 0) + 1;
  term.write('', () => {
    if (moveTyped(tab, term)) doneWhenTaken(tab);
    else doneSending(tab);
  });
}

/**
 * An Enter was just typed (the screen may still show the prompt it sent): the words typed since move into the box once
 * that has settled, if the view still shows then. Without this they stayed in the terminal, behind an empty box.
 * @param {Tab} tab
 */
function takeOnceSettled(tab) {
  const c = compactOf(tab);
  const left = ENTER_SETTLE_MS - (Date.now() - Math.max(c.keys?.enteredAt ?? 0, c.sentAt ?? 0));
  if (left <= 0 || c.takeLater) return;
  c.takeLater = window.setTimeout(() => {
    c.takeLater = 0;
    if (state.tabs.get(tab.id) === tab && isCompact(tab)) takeTyped(tab); // still open, its view still on
  }, left);
}

/**
 * The prompt box's text, not sent, goes into the agent's input line as the terminal shows again, so it's there to
 * finish and send (no Enter). Not while the agent waits on a question (it would answer it) or is still starting, nor
 * while the box is sending a prompt: then it stays in the box.
 * @param {Tab} tab
 */
function giveTyped(tab) {
  const c = compactOf(tab);
  const input = /** @type {HTMLTextAreaElement | null | undefined} */ (c.el?.querySelector(INPUT));
  const text = input?.value.trim() ? boxText(input) : '';
  if (!input || !text || c.sendingNow || tab.exited || !chatRuns(tab) || isStarting(tab) || waitsForAnswer(tab)) return;
  typeText(tab, text);
  addToDraft(c.keys, text);
  takeBoxText(input);
  noteBox(tab, input);
}

/**
 * Notes whether the prompt box has text or a picture not sent yet; one whose agent left is out of reach, and has none.
 * @param {Tab} tab
 * @param {HTMLTextAreaElement} input
 */
const noteBox = (tab, input) => {
  const { el } = compactOf(tab);
  if (chatRuns(tab)) noteDraft(tab, boxText(input), el ? shownPictures(el).length : 0);
  else noteDraft(tab, '');
};

/**
 * Types text into the agent's input line: after the pictures there, or around the ones its marks name (pictureline.js).
 * @param {Tab} tab
 * @param {string} text
 */
function typeText(tab, text) {
  const line = pictureLine(tab);
  // By the marks only on a line of one row; else after the pictures, Right past the line's end being harmless.
  const kind = agentKind(chatKind(tab));
  const parts = line ? sendParts(line, text, inputRow(tab.view?.term) === line, kind.spacesPictures) : [{ text }];
  for (const part of parts) typeInChat(tab, 'keys' in part ? part.keys : asTyped(part.text));
}

/**
 * The agent's input line when it holds pictures, as the screen shows it; else null.
 * @param {Tab} tab
 */
const pictureLine = tab => {
  const line = tab.view?.term ? inputLine(tab.view.term) : null;
  return line && picturesOf(line).length ? line : null;
};

/**
 * Text as it's typed into an agent: one of several lines as a paste, so its new lines don't send it line by line.
 * @param {string} text
 */
const asTyped = text => (goesAsPaste(text) ?`${PASTE_START}${text}${PASTE_END}` : text);

/** For this long after an Enter (typed in the terminal, or the box's), the screen may still show the prompt it sent. */
const ENTER_SETTLE_MS = 1500;

/**
 * Whether words in the agent's input line may move to the prompt box: it runs there (Codex past its start), isn't
 * asking a question of its own, and no prompt was just sent from its terminal (the agent may not have redrawn its
 * input line yet). While it works too: words typed for its next turn, or to queue, move as at its prompt.
 * @param {Tab} tab
 */
const canTake = tab => !tab.exited && !!chatRuns(tab) && !isStarting(tab) && !waitsForAnswer(tab)
  && Date.now() - Math.max(compactOf(tab).keys?.enteredAt ?? 0, compactOf(tab).sentAt ?? 0) >= ENTER_SETTLE_MS;

/**
 * Follows the keys typed into the terminal from its start, Native view or not: the prompt box gets them exactly.
 * @param {Tab} tab
 */
function followTerminalKeys(tab) {
  const c = compactOf(tab);
  const term = tab.view?.term;
  if (!term || c.keysTerm === term) return;
  c.keys?.dispose();
  c.keys = followKeys(term, Date.now, isTerminalReply);
  c.keysTerm = term;
}

/**
 * Puts the input line's words in the prompt box and clears them there: true when there were any.
 * @param {Tab} tab
 * @param {any} term xterm's Terminal
 */
function moveTyped(tab, term) {
  const c = compactOf(tab);
  // Only this move keeps the drawer shut: a prompt the box started sending meanwhile is in the input line too.
  const alone = (c.sendingNow ?? 0) <= 1;
  const taking = c.el && alone && isCompact(tab) && canTake(tab);
  // Around pictures, only the words move: the pictures stay in the line (compactpictures.js). A wrapped line stays as
  // it is, its steps unknown.
  const line = taking ? pictureLine(tab) : null;
  const row = line ? inputRow(term) : null;
  const typed = !taking || (line && !row) ? null : row ? takenWords(row) : typedPrompt(term, screen => exactText(c.keys, screen));
  if (!typed || !c.el) return false;
  const input = /** @type {HTMLTextAreaElement} */ (find(c.el, INPUT));
  input.value = input.value.trim() ? `${input.value}\n${typed.text}` : typed.text;
  input.dispatchEvent(new Event('input')); // the box fits its text
  typeInChat(tab, typed.clear);
  forgetDraft(c.keys);
  return true;
}

/**
 * Shows or hides the view as the switch and the agent say, and follows the agent's session while it shows.
 * @param {Tab} tab
 */
function apply(tab) {
  const view = tab.view;
  if (!view) return;
  countAsked(tab);
  followTerminalKeys(tab);
  const shown = isCompact(tab);
  view.el.classList.toggle(SHOWN_CLASS, shown);
  const c = compactOf(tab);
  const appearing = shown && (!c.el || c.el.hidden === true);
  if (shown && !c.el) c.el = watched(build(tab));
  const showing = !!c.el && shown && c.el.hidden;
  if (c.el) c.el.hidden = !shown;
  if (!shown) c.mentions?.close();
  // Shown again: its prompt box takes the height its text needs at the pane's size now.
  if (showing && c.el) refitInput(c.el);
  // Its agent left, or is back: the box went or came with it.
  if (c.el) noteBox(tab, /** @type {HTMLTextAreaElement} */ (find(c.el, INPUT)));
  // The terminal took the keyboard as it opened, before the agent showed: the prompt box takes it now.
  const paneHasKeyboard = view.body.contains(view.body.ownerDocument.activeElement);
  if (takesKeyboardOnShow({ appearing, paneHasKeyboard, drawerOpen: !!c.drawer })) focusInput(tab);
  // While the agent waits on a question, its card follows the screen (a choice picked with the keys, a new question).
  if (c.el && view.term && !c.writes) c.writes = view.term.onWriteParsed(() => onScreen(tab));
  // A resized pane moves the terminal's rows: the drawer follows them. Its prompt box is wider or narrower too, so a
  // text that wrapped may fit on fewer lines now (or need more): the box takes its height again, not at the next key.
  if (c.el && view.term && !c.resizes) c.resizes = view.term.onResize(() => {
    placeDrawerSoon(tab);
    if (c.el) refitInput(c.el);
  });
  updateSwitch(tab);
  const session = shown ? chatSession(tab) : null;
  if (session !== c.session) {
    c.session = session;
    c.answered = false;
    c.lines = earlierLines(tab, session);
    c.toggled = undefined;
    followSession(tab, session);
  }
  if (shown) render(tab);
  else emit(EVENTS.chatDrawn, tab);
  placeDrawerSoon(tab);
}

/**
 * The agent's screen changed: the card follows it while the agent waits on a question (a choice picked with the
 * keys, the next question), and the prompt box comes on once the agent is at its prompt (Codex reports nothing
 * before its first prompt, so its screen is all there is to go by).
 * @param {Tab} tab
 */
function onScreen(tab) {
  // Noted in the Native view too, so a list the agent shows later isn't taken for one as it starts.
  noteStarted(tab);
  if (tab.startedFrom) sentScreen(tab);
  if (!isCompact(tab)) return;
  const c = compactOf(tab);
  const waiting = waitsForAnswer(tab);
  const ready = !waiting && atPrompt(tab);
  // While it starts, anything it draws may be a menu of its own (a trust question): drawn as it comes.
  if (waiting || !ready || ready !== c.ready) render(tab);
  c.ready = ready;
  placeDrawerSoon(tab);
}

/**
 * Places the drawer on the next frame (the screen changes in bursts).
 * @param {Tab} tab
 */
function placeDrawerSoon(tab) {
  const c = compactOf(tab);
  if (!c.el) return;
  // As with the feed's frames: one asked of another window (the pane moved between windows) is asked again here.
  const win = c.el.ownerDocument.defaultView ?? window;
  if (c.drawerFrame && c.drawerWin === win) return;
  if (c.drawerFrame && c.drawerWin && !c.drawerWin.closed) c.drawerWin.cancelAnimationFrame(c.drawerFrame);
  c.drawerWin = win;
  c.drawerFrame = win.requestAnimationFrame(() => {
    c.drawerFrame = 0;
    placeDrawer(tab);
    // The suggestion comes and goes as the agent draws its input line, between the renders.
    if (c.el) updateComposer(tab, c.el);
  });
}

/**
 * Opens the drawer on the terminal's own rows when the agent's screen wants keys the view doesn't draw (compactdrawer.js),
 * by leaving the bottom of the pane uncovered from that row down, with the keyboard in the terminal; closes it, and
 * gives the prompt box the keyboard back, once the agent is back at its plain prompt.
 * @param {Tab} tab
 */
function placeDrawer(tab) {
  const c = compactOf(tab);
  const view = tab.view;
  if (!c.el || !view?.term) return;
  // Open, it stays open while the user works in the terminal and the agent waits (the cursor moved home in what
  // they typed, or onto its second line, says nothing of whether there are words there). Not once a list of the
  // agent's own that opened it has gone (a rating it asked for, answered), nor over rows that no longer hold the input
  // line: the prompt box would stay hidden behind them.
  // Not for a menu as the agent starts (Codex's update offer): that's the feed's card, which an open drawer gives way to.
  const card = !!startMenu(tab);
  const covered = isHandedCovered(tab);
  const stays = !!c.drawer && !c.drawerMenu && !card && !covered && view.term.element?.contains(view.body.ownerDocument.activeElement) && !tab.exited
    && chatAgent(tab)?.state !== AGENT_STATE.working && chatAgent(tab)?.state !== AGENT_STATE.needsInput
    && drawerHolds(view.term, c.drawerRow ?? -1);
  // The agent's "/" commands, screens of its own: its whole terminal till the user is done (nativecommands.js).
  const own = isCompact(tab) && commandsShown(tab, inputEmpty(view.term) || emptyInputBox(screenRows(view.term)), Date.now);
  const live = own ? WHOLE_SCREEN : isCompact(tab) && !c.sendingNow && !card ? liveRow(tab, isStarting(tab)) : NO_DRAWER;
  const read = covered ? NO_DRAWER : live.row < 0 && showsOwnScreen(tab) ? OWN_SCREEN : live;
  // While the size settles the drawer stays as it is, open or closed: what the screen says then isn't to be trusted.
  const changes = (read.row >= 0) !== !!c.drawer;
  const found = changes && readLater(tab) ? (c.drawer ? { row: c.drawerRow ?? -1, menu: !!c.drawerMenu } : NO_DRAWER) : read;
  const row = found.row < 0 && stays && isCompact(tab) ? c.drawerRow ?? -1 : found.row;
  if (found.row >= 0) c.drawerMenu = found.menu;
  c.drawerRow = row;
  const open = row >= 0;
  // Its height from the top, as the terminal's rows are placed: a resize that keeps the rows keeps it on the same row.
  const covers = open ? Math.min(view.body.clientHeight, Math.max(0, rowTop(view, row))) : Infinity;
  c.el.style.bottom = open ? 'auto' : '';
  c.el.style.height = open ? `${covers}px` : '';
  c.el.classList.toggle(DRAWER_CLASS, open);
  coverTerminal(view.term.element, view.body, c.el.hidden ? null : covers);
  setCovered(tab, !c.el.hidden && !open);
  if (open === !!c.drawer) return;
  c.drawer = open;
  updateSwitch(tab);
  emit(EVENTS.chatDrawn, tab);
  // The prompt box shows again (the drawer hid it, and it wasn't fitted to a resize meanwhile): its height for its text.
  if (!open) refitInput(c.el);
  // Only a pane that has the keyboard hands it over: a drawer opening in another pane mustn't take what's typed here.
  // The active terminal's has it too when nothing does (a card's button, pressed, went with its card), as has one
  // alone in a window of its own.
  const focused = view.body.ownerDocument.activeElement;
  const here = view.body.contains(focused) || (focused === view.body.ownerDocument.body && (!!tab.detached || state.workspaces.some(ws => ws.focusId === tab.id)));
  if (open && here) view.term.focus();
  else if (!open && here && isCompact(tab)) focusInput(tab);
}

/**
 * Whether the drawer waits before opening or closing: the terminal's size just changed, and until the agent has drawn itself
 * again its screen is half old and half new (js/sizesettling.js: Claude Code's wrapped rules read as a panel of its
 * own, and the terminal showed through the view for a moment). The drawer is placed again once it has settled.
 * @param {Tab} tab
 */
function readLater(tab) {
  const wait = settling.msLeft(tab);
  const c = compactOf(tab);
  if (wait && !c.settleTimer) {
    c.settleTimer = window.setTimeout(() => {
      c.settleTimer = 0;
      if (state.tabs.get(tab.id) === tab) placeDrawerSoon(tab); // not one closed meanwhile
    }, wait);
  }
  return wait > 0;
}

/** Whether another agent takes the chat's work, with nothing for the user to do in the terminal. @param {Tab} tab */
const isHandedCovered = tab => tab.virtual?.chat?.covered ?? (!!tab.handing && staysCovered({
  to: tab.handing.to, runs: chatRuns(tab), giving: !!tab.handing.giving, asks: !!startQuestion(tab), ownScreen: inSetup(tab) || inSignIn(tab), entered: enteredSinceStart(tab),
}));

/** @param {Tab} tab */
const handoverTarget = tab => tab.handing?.to ?? tab.virtual?.chat?.handingTo;

/** The drawer for a screen of the agent's own: all of it but its first row (blank on Codex's), as a list's. */
const OWN_SCREEN = Object.freeze({ row: 1, menu: true });
/** The drawer over all of the terminal. */
const WHOLE_SCREEN = Object.freeze({ row: 0, menu: true });

/**
 * "/" for an agent whose commands are screens of its own (Copilot): typed into it, and its terminal shown, with the
 * keyboard, till the user is done with them.
 * @param {Tab} tab
 */
function openCommands(tab) {
  const term = tab.view?.term;
  if (!term || tab.exited || !chatRuns(tab)) return;
  showCommands(tab, term, Date.now);
  passKey(tab, BOX_KEY.command);
  placeDrawerSoon(tab);
}

/**
 * Whether the agent, before its first report, is in its setup (a first run: Claude Code's theme, Codex's API key), on a
 * screen no card can show (js/compactsetup.js). One that just came is looked at again once it has stayed long enough.
 * @param {Tab} tab
 */
function inSetup(tab) {
  const term = tab.view?.term;
  const c = compactOf(tab);
  const { hookAtStart, inputMark } = agentKind(chatKind(tab));
  // Codex's input line showed: past its setup (showsOwnScreen has its screens from then on).
  const before = !!term && isCompact(tab) && !!chatRuns(tab) && !c.sendingNow && !tab.exited && !chatReports(tab) && (hookAtStart || !c.started) && !startMenu(tab);
  // As it takes over, a screen after its input line has to stay as long: its screen isn't still yet.
  const shows = (!!tab.handing && leftInput(tab)) || (before && setupOnScreen(term, { running: tab.running, fullScreenOnly: !hookAtStart, mark: inputMark }));
  const left = setup.msLeft(tab, shows, tab.handing ? SETUP_HANDED_MS : SETUP_AFTER_MS);
  if (left && !c.setupTimer) {
    c.setupTimer = window.setTimeout(() => {
      c.setupTimer = 0;
      if (state.tabs.get(tab.id) !== tab || !isCompact(tab)) return; // closed, or left the view, meanwhile
      render(tab);
      placeDrawerSoon(tab);
    }, left);
  }
  return left === 0;
}

/**
 * Whether Copilot is signing in (js/compactsetup.js): its picker in its input box's place, which it shows while it
 * says it works, so neither a card nor the drawer would show it, and what follows till its input box is back. Not a
 * picker the feed shows as a card (a question it waits on, a menu as it starts).
 * @param {Tab} tab
 */
function inSignIn(tab) {
  const term = tab.view?.term;
  if (!term || !isCompact(tab) || tab.exited || tab.replaying || chatRuns(tab) !== AGENT_KIND.copilot) return signIn.shows(tab, false, true);
  const rows = screenRows(term);
  const picker = pickerOnScreen(rows) && !waitsForAnswer(tab) && !startMenu(tab);
  return signIn.shows(tab, picker, inputEmpty(term) || emptyInputBox(rows));
}

/**
 * Whether an agent, before its first report, shows a screen of its own that no card can show: its setup, or, for one
 * with no hooks at start (Codex), its hooks table after "Review hooks" or a picker without numbers: its input line
 * showed, and the cursor is off it now; or Copilot's sign-in, at any time. The drawer's: the feed has nothing to say of it. Not anything else as it starts
 * (the feed's note, with the terminal a click away), nor while a prompt from the box is on its way.
 * @param {Tab} tab
 */
function showsOwnScreen(tab) {
  return inSetup(tab) || inSignIn(tab) || leftInput(tab);
}

/**
 * Whether an agent with no hooks at start, before its first report, has gone from its input line to a screen no card can show.
 * @param {Tab} tab
 */
function leftInput(tab) {
  const c = compactOf(tab);
  const kind = agentKind(chatKind(tab));
  if (!isCompact(tab) || c.sendingNow || tab.exited || chatAgent(tab) || !chatRuns(tab) || kind.hookAtStart || !kind.inputMark) return false;
  return !!c.started && !showsInput(tab, kind) && !startMenu(tab);
}

/**
 * Where a screen row's top is in the pane's body (pixels from its top).
 * @param {TabView} view
 * @param {number} row
 */
function rowTop(view, row) {
  const screen = view.term.element?.querySelector('.xterm-screen');
  if (!screen) return 0;
  const box = screen.getBoundingClientRect();
  return box.top - view.body.getBoundingClientRect().top + row * (box.height / view.term.rows);
}

/**
 * The menu a card shows now, when it can be told apart (it has a key): the question the agent waits on, or the menu it
 * shows as it starts; null when there's none.
 * @param {Tab} tab
 */
function shownMenu(tab) {
  const menu = waitsForAnswer(tab) ? menuOf(tab) : startMenu(tab);
  const key = menu ? menuKey(menu) : '';
  // The card drawn now, not only the menu read now: a new question waits a frame for its card.
  const drawn = /** @type {HTMLElement | null | undefined} */ (compactOf(tab).el?.querySelector(CARD))?.dataset.menu;
  return key && key === drawn ? menu : null;
}

/**
 * A key the prompt box passes on, typed into the agent as its terminal would get it; Enter answers what it waits on.
 * @param {Tab} tab
 * @param {string} data
 */
function passKey(tab, data) {
  if (tab.exited || !chatRuns(tab)) return;
  // Enter picks: only what a card shows (the user sees what it picks), never a question the view can't show. Nor one
  // cut off at the top: Enter takes whatever the agent's pointer is on, which its card can't vouch for there.
  if (data === ENTER) {
    const shown = shownMenu(tab);
    if (!shown || shown.cut) return;
    if (copilotDialog(tab)) {
      const selected = shown.choices.find(choice => choice.picked);
      if (selected) pick(tab, selected.key, menuKey(shown));
      return;
    }
  }
  typeInChat(tab, data);
  agentInput(tab, data);
}

/**
 * Buttons drawn in the feed are handled here: a terminal in a window of its own has that window's elements.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 */
function wireFeedClicks(tab, el) {
  el.addEventListener('click', e => {
    const target = /** @type {Element} */ (e.target);
    if (clickLink(tab, e) || copyReply(tab, target) || copyTable(target, REPLY_SOURCE) || clickCode(tab, target, () => drawInPlace(tab))) return;
    pressLink(tab, target);
    toggle(tab, target);
    const choice = /** @type {HTMLElement | null} */ (target.closest?.(CHOICE));
    const card = /** @type {HTMLElement | null} */ (target.closest?.(CARD));
    if (choice) pick(tab, choice.dataset.choice ?? '', card?.dataset.menu ?? '');
    if (target.closest?.(STEP)) goOn(tab, card?.dataset.menu ?? '');
    if (target.closest?.(PREVIEW)) preview(tab, card?.dataset.menu ?? '');
    if (target.closest?.(ALLOW_ALL)) emit(EVENTS.allowAll, tab);
    for (const [button, allow] of PERMISSION_ANSWERS) if (target.closest?.(button)) emit(EVENTS.answerPermission, { tab, allow, doc: el.ownerDocument });
  });
}

/**
 * Builds the view in the pane's body, over the terminal.
 * @param {Tab} tab
 */
function build(tab) {
  const view = /** @type {TabView} */ (tab.view);
  const el = document.createElement('div');
  el.className = 'compact-view';
  el.classList.toggle(ELSEWHERE_CLASS, !!tab.virtual);
  el.innerHTML = VIEW_HTML;
  view.body.append(el);
  // The feed's thumb shows with the mouse anywhere on the view, over the prompt box too, not only over the feed.
  const feed = find(el, FEED);
  el.addEventListener(POINTER_ENTER, () => feed.classList.add(POINTED));
  el.addEventListener(POINTER_LEAVE, () => feed.classList.remove(POINTED));
  sizeText(el);
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  const sendOrStop = () => showSendOrStopFollowing(tab, el);
  const sendNow = (toWorktree = false) => {
    submit(tab, input, toWorktree);
    sendOrStop();
  };
  wireBox(tab, el, input, sendNow);
  input.addEventListener('input', () => {
    // The feed's resize observer follows actual height changes. Avoid measuring it on every key.
    if (nativeSizing) updateSendButton(tab, el);
    else {
      sendOrStop();
      fitInput(input, find(el, FEED));
    }
  });
  find(el, SEND_BUTTON).addEventListener('click', () => (stopsShown(el) ? passKey(tab, ESCAPE) : sendNow()));
  wireFeedClicks(tab, el);
  wireChatPictures(tab, find(el, FEED));
  wireTools(tab, el, () => openCommands(tab));
  wireMode(tab, el, data => passKey(tab, data));
  wireWorksIn(tab, el, () => updateComposer(tab, el), () => hasPrompt(tab));
  wireSentPrompts(tab, el, SENT_ASKS);
  wireCards(tab, el);
  wireTypedAnswer(el, (key, text, menu) => answerTyped(tab, key, text, menu));
  // Copy-on-select is the terminal's (termclipboard.js); the right-click menu is the terminal's too, with the view's
  // selection and links, and pasting into the prompt box.
  el.addEventListener('mouseup', e => e.stopPropagation());
  wireClickToBox(el, () => !!compactOf(tab).drawer);
  wireViewMenu(el, view.body, input, () => selectFeed(find(el, FEED)), target => linkedFile(tab, target));
  wireFeedScrollToEnd(find(el, FEED), find(el, FEED_WRAP));
  wireFeedFade(find(el, FEED), find(el, FEED_WRAP));
  // The terminal underneath still takes the focus when its pane is clicked or focused (panes.js): the prompt box
  // takes it instead while the view shows.
  view.body.addEventListener('focusin', e => {
    if (isCompact(tab) && !compactOf(tab).drawer && !el.contains(/** @type {Node} */ (e.target))) focusInput(tab);
  });
  return el;
}

/**
 * Wires the prompt box: its keys and lists (compactinput.js), and its pictures (compactpictures.js).
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {HTMLTextAreaElement} input
 * @param {(toWorktree: boolean) => void} sendNow
 */
function wireBox(tab, el, input, sendNow) {
  wireBoxFiles(input);
  input.addEventListener('input', () => noteBox(tab, input));
  compactOf(tab).mentions = wireInput(tab, el, {
    submit: sendNow,
    passKey: data => passKey(tab, data),
    agent: () => chatKind(tab),
    folder: () => agentFolder(tab),
    backHere: () => {
      const back = backHere(tab);
      if (back) updateComposer(tab, el);
      return back;
    },
    cardKey: e => cardKey(el, e, (key, menu) => pick(tab, key, menu), key => focusTyped(el, key), menu => goOn(tab, menu)) || questionKey(el, e),
    suggestion: () => compactOf(tab).suggestion ?? null,
    hasPictures: () => shownPictures(el).length > 0,
    prompts: () => chatPrompts(tab).map(prompt => withoutMergedNote(prompt.line.text)),
    ownScreen: () => !!compactOf(tab).drawer,
    listsCommands: () => agentKind(chatKind(tab)).listsCommands,
    openCommands: () => openCommands(tab),
  });
  wirePictures({
    ...agentLine(tab), el, input,
    // Not while it starts, asks or has left, nor while the box types a prompt into its line.
    // Nor while its pictures are on their way to a new agent, which already has them noted.
    canSend: () => canSend(tab) && !compactOf(tab).sendingNow && !compactOf(tab).carrying && !isMoving(tab),
    elsewhere: () => !!tab.virtual,
    renumbers: () => agentKind(chatKind(tab)).renumbersPictures,
    since: () => copiesSince(tab),
  });
}

/**
 * The agent's input line, for the pictures in it (js/compactpictures.js, js/picturecarry.js).
 * @param {Tab} tab
 * @returns {import('./picturecarry.js').AgentLine}
 */
const agentLine = tab => ({
  term: () => tab.view?.term,
  line: () => (tab.view?.term ? inputLine(tab.view.term) : null),
  row: () => (tab.view?.term ? inputRow(tab.view.term) : null),
  lineShown: () => !!tab.view?.term && inputShown(tab.view.term),
  canSend: () => canSend(tab),
  type: data => typeInChat(tab, data),
});

/**
 * The view's text is in the agents' font and size: the terminals' until others are picked (Settings › Appearance › Text).
 * @param {HTMLElement} el the view
 */
function sizeText(el) {
  el.style.setProperty(TEXT_SIZE, `${agentFontSize()}px`);
  el.style.setProperty(TEXT_FONT, fontStack(agentFont()));
}

const nativeSizing = globalThis.CSS?.supports?.('field-sizing', 'content');

/**
 * Fallback for engines without field-sizing. The feed above the growing box shrinks: one that followed
 * the newest line still does, so a question's card stays in sight. Not while the view is hidden (the terminal shows):
 * nothing has a size then; it's fitted again when the view shows.
 * @param {HTMLTextAreaElement} input
 * @param {HTMLElement} feed
 */
function fitInput(input, feed) {
  if (nativeSizing || !input.offsetParent) return;
  const following = isFollowing(feed);
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight}px`;
  if (following) feed.scrollTop = feed.scrollHeight;
}

/**
 * A view just built, its feed kept at its newest line as the pane changes size and its prompt box fitted to its text
 * at each size: by the view's own size, since its terminal may take a new size only once that settles.
 * @param {HTMLElement} el the view
 */
function watched(el) {
  const feed = find(el, FEED);
  followers.set(feed, followOnResize(feed, { isFollowing, onResized: () => refitInput(el) }));
  return el;
}
/** What keeps each feed at its end. @type {WeakMap<HTMLElement, ReturnType<typeof followOnResize>>} */
const followers = new WeakMap();

/**
 * Fits a view's prompt box to its text again (the pane's size or the font changed).
 * @param {HTMLElement} el the view
 */
const refitInput = el => fitInput(/** @type {HTMLTextAreaElement} */ (find(el, INPUT)), find(el, FEED));

/**
 * Whether the feed shows its newest line (scrolled to its end, or nearly).
 * @param {HTMLElement} feed
 */
const isFollowing = feed => feed.scrollHeight - feed.scrollTop - feed.clientHeight < FOLLOW_SLACK_PX;

/** @param {Tab} tab */
function focusInput(tab) {
  /** @type {HTMLTextAreaElement | null | undefined} */ (compactOf(tab).el?.querySelector(INPUT))?.focus();
}

/**
 * Puts a saved prompt (snippets) or dropped files' names (putFilesInBox) in the prompt box, through agentbox.js, at
 * the caret in place of what's selected, the caret after it; `apart` keeps it from touching the words around. With
 * `sendNow`, sends the box too. False when the view doesn't show in that terminal.
 * @param {Tab} tab
 * @param {string} text
 * @param {boolean} sendNow
 * @param {boolean} [apart]
 */
function putInBox(tab, text, sendNow, apart = false) {
  const el = compactOf(tab).el;
  if (!isCompact(tab) || !el) return false;
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
  text = text.replace(/\r\n?/g, '\n'); // as the box keeps it, so the caret lands where the text ends
  if (apart) text = spacedNames(input.value, start, end, text);
  input.value = input.value.slice(0, start) + text + input.value.slice(end);
  input.setSelectionRange(start + text.length, start + text.length);
  input.dispatchEvent(new Event('input')); // the box fits its text, and Send shows
  focusInput(tab);
  if (sendNow) {
    submit(tab, input);
    showSendOrStopFollowing(tab, el);
  }
  return true;
}

/**
 * Puts dropped files in the prompt box as their names (js/boxfileview.js). False when the view doesn't show there.
 * @param {Tab} tab
 * @param {string[]} paths
 */
function putFilesInBox(tab, paths) {
  const el = compactOf(tab).el;
  if (!isCompact(tab) || !el) return false;
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  putBoxFiles(input, paths, names => putInBox(tab, names, false, true));
  noteBox(tab, input);
  for (const path of paths) void resolveIn(placeOf(tab), path).then(reply => { if (reply.folder) noteFolder(input, path, true); });
  return true;
}
setPromptBox({ shows: tab => isCompact(tab) && !!compactOf(tab).el, put: putInBox, putFiles: putFilesInBox });

/**
 * Whether the agent waits on a question of its own (a permission, a choice): what's typed would answer it, so the
 * prompt box waits too, and the feed shows the question as a card.
 * @param {Tab} tab
 */
const waitsForAnswer = tab => chatAgent(tab)?.state === AGENT_STATE.needsInput || !!copilotDialog(tab);

/**
 * The dialog Copilot shows, with all it says: one too tall for its box is paged down while the Chat shows, and what
 * each page showed is kept (js/copilotdialog.js), so its card says all of it and Copilot takes its answer.
 * @param {Tab} tab
 */
function copilotDialog(tab) {
  const term = tab.view?.term;
  if (tab.exited || tab.replaying || chatRuns(tab) !== AGENT_KIND.copilot || !term) return null;
  const c = compactOf(tab);
  const rows = screenRows(term);
  // Its permission dialogs, or its question with choices (ask_user), which draws no box.
  const seen = copilotMenu(rows) ?? copilotForm(rows);
  c.copilot = seen ? collect(c.copilot ?? null, seen) : null;
  if (!seen) return null;
  // Only under the Chat: in the terminal the dialog is the user's to scroll.
  if (c.copilot?.more && c.el && !c.el.hidden) pageDownSoon(tab);
  return wholeDialog(c.copilot, seen);
}

/** Pages the Copilot dialog down once, a moment from now: the screen it draws then is read as the next page. @param {Tab} tab */
function pageDownSoon(tab) {
  const c = compactOf(tab);
  if (c.copilotPaging) return;
  c.copilotPaging = window.setTimeout(() => {
    c.copilotPaging = 0;
    if (tab.exited || !c.copilot?.more) return;
    c.copilot = paged(c.copilot);
    typeInChat(tab, PAGE_DOWN);
  }, POINTER_CHECK_MS);
}

/**
 * Whether the agent is at its own prompt, so what's typed is a prompt: its hooks have reported (Claude Code's do as it
 * starts), or it's Codex, whose hooks report only once it's asked something, and its input line shows. Before that an
 * agent may show a screen of its own (Claude Code's "Do you trust this folder?"), which typing would answer. So would
 * it a menu as it starts, whose pointer on a choice ("› 1. Review hooks") starts like the input line.
 * @param {Tab} tab
 */
function atPrompt(tab) {
  if (chatReports(tab)) return true;
  const kind = agentKind(chatKind(tab));
  return !!chatRuns(tab) && !kind.hookAtStart && showsInput(tab, kind) && !startMenu(tab);
}

/**
 * Whether an agent with no hooks at start (Codex) is still starting: it hasn't reported, nor shown its input line since
 * it started (noted, and forgotten when it leaves).
 * @param {Tab} tab
 */
const isStarting = tab => !tab.exited && !!chatRuns(tab) && !chatAgent(tab) && !agentKind(chatKind(tab)).hookAtStart && !noteStarted(tab);

/**
 * A menu an agent with no hooks at start (Codex) shows of itself before its first report (its update offer, its hooks
 * review), and only one a card can show: the feed's card, never the drawer. Codex may show its input line first and
 * the menu a moment later, so the input line having shown doesn't end this; the user's Enter does: a list after that
 * (/model) is one they asked for, the drawer's.
 * @param {Tab} tab
 */
const startMenu = tab => (chatAgent(tab) || agentKind(chatKind(tab)).hookAtStart ? null : startQuestion(tab));

/**
 * What an agent asks as it starts, before its first report: that menu, or one of Claude Code's (the folder to trust),
 * which the drawer shows. Not one after the user's Enter. A bell isn't a report.
 * @param {Tab} tab
 */
export function startQuestion(tab) {
  if (tab.exited || chatReports(tab) || !chatRuns(tab) || enteredSinceStart(tab)) return null;
  const menu = screenMenu(tab);
  return menu && menuKey(menu) ? menu : null;
}

/**
 * Whether the user has pressed Enter in the agent (in its terminal, or sent a prompt from the box) since it started.
 * @param {Tab} tab
 */
function enteredSinceStart(tab) {
  const c = compactOf(tab);
  return Math.max(c.keys?.enteredAt ?? 0, c.sentAt ?? 0) > noteRunning(tab);
}

/**
 * Notes when the agent's program was first seen running in the terminal, and forgets it (and that its input line
 * showed) once it has left; 0 while none runs.
 * @param {Tab} tab
 */
function noteRunning(tab) {
  const c = compactOf(tab);
  if (chatRuns(tab)) c.runningSince ||= Date.now();
  else Object.assign(c, { started: false, runningSince: 0 });
  return c.runningSince ?? 0;
}

/**
 * Whether the agent has shown its input line since it started, noting it once it does. Not a menu it draws as it starts
 * (Codex's pointer on its first choice starts with the same mark): noted then, it would never show as a card.
 * @param {Tab} tab
 */
function noteStarted(tab) {
  const c = compactOf(tab);
  const agent = chatRuns(tab);
  noteRunning(tab);
  if (!c.started && agent && showsInput(tab, agentKind(agent)) && !isMenuPointer(cursorRow(tab))) c.started = true;
  return !!c.started;
}

/**
 * Whether the prompt box's text may go to the agent now: it still runs there, is at its prompt, and isn't asking a
 * question of its own. Nor while another agent takes its place: what's typed goes along to that one.
 * @param {Tab} tab
 */
const canSend = tab => !tab.exited && !handoverTarget(tab) && reachesAgent(tab) && !!chatRuns(tab) && atPrompt(tab) && !waitsForAnswer(tab);

/**
 * Whether a prompt just typed can have its Enter. One of several lines leaves the agent's mark rows above the cursor,
 * past blank ones or off the screen, so it isn't looked for: the agent was at its prompt when the typing began.
 * @param {Tab} tab
 * @param {string} text
 */
const canEnter = (tab, text) => (text.includes('\n')
  ? !tab.exited && !!chatRuns(tab) && !waitsForAnswer(tab) && (chatReports(tab) || !startMenu(tab)) : canSend(tab));

/** Whether the terminal's session has a prompt already: anything in its feed, or before it, in a copy or a chat handed over. @param {Tab} tab */
const hasPrompt = tab => compactOf(tab).lines.length > 0 || !!tab.startedFrom?.how;

/**
 * The lines of a session its chat has, for the agent that takes over; null when it doesn't show that session.
 * @param {Tab} tab
 * @param {string} session
 */
export const chatLines = (tab, session) => (tab.compact?.session === session && tab.compact.answered ? tab.compact.lines : null);

/** Whether the agent here has said or done anything in its session yet, as the chat has it. @param {Tab} tab */
export const hasAnswer = tab => compactOf(tab).lines.some(line => !isEarlier(line) && line.kind !== COMPACT_KIND.prompt);

/** Another agent is about to start where the last one left: how that one started says nothing of it. @param {Tab} tab */
export const startsAnew = tab => void Object.assign(compactOf(tab), { started: false, runningSince: 0 });

/** The user's own prompts in a chat: not the lines Termilly typed into the agent (a worker's report, a team member's note). @param {Tab} tab */
export const chatPrompts = tab => ownPrompts(compactOf(tab).lines, text => typedByTermilly(tab, text));

/**
 * Sends the prompt box's text to the agent. One prompt at a time per terminal: a second one sent while the first
 * waits for its Enter would run into it.
 * @param {Tab} tab
 * @param {HTMLTextAreaElement} input
 * @param {boolean} [toWorktree] to a new worktree, where one can be made (Ctrl+Enter)
 */
function submit(tab, input, toWorktree = false) {
  const text = boxText(input).trim();
  const c = compactOf(tab);
  // Pictures alone can be sent too.
  if ((!text && !(c.el && shownPictures(c.el).length)) || !canSend(tab) || (c.el && removingPicture(c.el)) || c.carrying || isMoving(tab)) return;
  // The agent's own command (/model opus) is no first prompt: it stays here, as typed, and the next prompt is the first.
  const command = isAgentCommand(text);
  if (!command && startsInWorktree(tab, hasPrompt(tab), toWorktree)) return void submitToWorktree(tab, input, text);
  if (!command && goesAway(tab, hasPrompt(tab), toWorktree)) return void submitToNewAgent(tab, input, text);
  takeBoxText(input);
  noteBox(tab, input);
  if (c.el) fitInput(input, find(c.el, FEED));
  // An agent whose commands are screens of its own (Copilot) shows them, and what they print, in its terminal.
  if (command && tab.view?.term && agentKind(chatKind(tab)).listsCommands) showCommands(tab, tab.view.term, Date.now, true);
  // Where the agent can't get its guides as it starts, the first prompt takes them after it (Settings › Agents › Guides).
  const first = !command && !hasPrompt(tab) && typesGuides(tab);
  c.sending = c.sending.then(async () => {
    // Asked for as it's typed, and told only once it went: another prompt may be ahead of this one, or it may not go.
    const merges = command ? [] : mergesToTell(tab);
    const told = withMergedNote(text, merges);
    if (await typePrompt(tab, first ? typedWithGuides(told, await firstGuides(tab)) : told)) toldMerges(merges);
  });
}

/**
 * The cards under the lines: an agent's workers, a new worktree being set up, what a worktree's branch holds, and what
 * the agent asks through Termilly.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 */
function wireCards(tab, el) {
  wireWorkers(el);
  wireQuestions(el);
  wireSetup(tab, el, () => render(tab));
  wireDone(tab, el, () => render(tab), text => typePrompt(tab, text));
}

/**
 * A first prompt for a worktree of its own (js/worksin.js) goes there, with the agent; when the worktree can't be made
 * the prompt is back in the box, its pictures still in the agent's line.
 * @param {Tab} tab
 * @param {HTMLTextAreaElement} input
 * @param {string} text
 */
const submitToWorktree = (tab, input, text) => submitAway(tab, input, text, false,
  (prompt, type, copied) => sendToWorktree(tab, prompt, type, copied));

/**
 * A later prompt for a new agent in a worktree (js/sentprompts.js); when it can't go, the line over the box says why.
 * @param {Tab} tab
 * @param {HTMLTextAreaElement} input
 * @param {string} text
 */
async function submitToNewAgent(tab, input, text) {
  if (isSendingAway(tab)) return;
  await submitAway(tab, input, text, true, async (prompt, type, copied) => {
    const { sent, problem } = await sendToNewAgent(tab, prompt, { ...takesAlong(tab), copied }, type);
    if (sent) wentAway(tab); else couldntGo(tab, problem);
    return sent;
  });
  render(tab);
}

/**
 * Sends the box's words, with its pictures, to an agent elsewhere; they are back in the box when that fails.
 * @param {Tab} tab
 * @param {HTMLTextAreaElement} input
 * @param {string} text
 * @param {boolean} remove whether the pictures leave this agent's line: it goes on being used
 * @param {(prompt: string, type: (tab: Tab, prompt: string) => Promise<boolean>, copied: string) => Promise<boolean>} send
 *   type: sends the prompt there as its box would, with the pictures; copied: the prompt for the user to paste
 */
async function submitAway(tab, input, text, remove, send) {
  const c = compactOf(tab);
  // As the agent's line has them now, the glyphs being drawn a moment later; by the glyphs while it redraws its line.
  const line = pictureLine(tab);
  const numbers = line ? picturesOf(line) : c.el ? shownPictures(c.el) : [];
  takeBoxText(input);
  noteBox(tab, input);
  if (c.el) fitInput(input, find(c.el, FEED));
  // Back in the box, before anything typed meanwhile.
  const back = (/** @type {string} */ words) => {
    putBackBoxText(input, words);
    noteBox(tab, input);
  };
  // Nothing awaited without pictures: a second Send right after finds the first one on its way.
  const taken = c.el && (numbers.length || pictureCopies(c.el).arriving) ? await takeAlong(tab, c.el, numbers, remove) : nothingTaken();
  if (taken.problem) {
    back(await taken.putBack(text));
    showToast({ text: taken.problem }, input.ownerDocument);
    return;
  }
  // Pictures alone are named by their marks.
  const prompt = text || numbers.map(markOf).join(' ');
  const type = (/** @type {Tab} */ next, /** @type {string} */ typed) => typeWithPictures(next, taken, typed);
  if (!await send(prompt, type, taken.withPaths(prompt))) back(await withDrawerShut(tab, () => taken.putBack(text)));
}

/**
 * Takes the box's pictures for a new agent; the box sends nothing meanwhile.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {number[]} numbers
 * @param {boolean} remove
 */
async function takeAlong(tab, el, numbers, remove) {
  return carrying(tab, () => takePictures(agentLine(tab), pictureCopies(el), { numbers, since: copiesSince(tab), remove }));
}

/**
 * Since when a copy of a picture is still of the one with its number (ms since the epoch): a number is used again after
 * a prompt; Codex also moves them down when one is removed, in its terminal too.
 * @param {Tab} tab
 */
function copiesSince(tab) {
  const c = compactOf(tab);
  const native = agentKind(chatKind(tab)).renumbersPictures ? c.keys?.typedAt : c.keys?.enteredAt;
  return Math.max(native ?? 0, c.sentAt ?? 0);
}

/**
 * Does something with the pictures in the agent's line; its box sends nothing meanwhile, which would take them along.
 * @template T
 * @param {Tab} tab
 * @param {() => Promise<T>} work
 */
async function carrying(tab, work) {
  const c = compactOf(tab);
  c.carrying = (c.carrying ?? 0) + 1;
  try {
    return await work();
  } finally {
    c.carrying -= 1;
  }
}

/**
 * Types a prompt with pictures into a new agent, as typePrompt does one without.
 * @param {Tab} next
 * @param {import('./picturecarry.js').Taken} taken
 * @param {string} typed
 */
const typeWithPictures = (next, taken, typed) => (taken.files.length
  ? withDrawerShut(next, () => typeCarried(agentLine(next), taken, typed, prompt => typePrompt(next, prompt))) : typePrompt(next, typed));

/**
 * Types into the agent's line with the drawer shut meanwhile: these words aren't the user's (typePrompt).
 * @template T
 * @param {Tab} tab
 * @param {() => Promise<T>} work
 */
async function withDrawerShut(tab, work) {
  const c = compactOf(tab);
  c.sendingNow = (c.sendingNow ?? 0) + 1;
  try {
    return await carrying(tab, work);
  } finally {
    doneSending(tab);
  }
}

/**
 * Types a prompt into the agent and presses Enter, as the user would (Claude Code and Codex both take a prompt while
 * they work, and queue it). Checked again before each part: the agent may have left, or asked something, meanwhile.
 * @param {Tab} tab
 * @param {string} typed
 * @returns {Promise<boolean>} whether it went
 */
async function typePrompt(tab, typed) {
  // The To do tasks it names get the note on how to read and finish them; the view shows the prompt without it.
  // Not on a paired computer: they are this one's tasks, which its agent can't read.
  const text = tab.virtual ? typed : withTasksNote(typed);
  // Pictures alone gone meanwhile (a Send pressed twice): no bare Enter.
  if (!canSend(tab) || (!text && !pictureLine(tab))) return false;
  // The prompt sits in the agent's input line until the agent takes it: words there, which the drawer opens for when
  // the user types them in the terminal. Not these: the drawer stays shut meanwhile (counted: prompts may overlap).
  const c = compactOf(tab);
  c.sendingNow = (c.sendingNow ?? 0) + 1;
  typeText(tab, text);
  await beforeEnter(tab, true, true);
  if (!canEnter(tab, text)) {
    doneSending(tab);
    return false;
  }
  typeInChat(tab, '\r');
  c.sentAt = Date.now();
  if (c.el) pictureCopies(c.el).clear();
  agentInput(tab, '\r');
  // Here too, not only as its hooks report it: that text is cut, and a long task's id comes last.
  linkTasks(tab, text);
  if (!tab.virtual) startPromptTasks(tab, text);
  doneWhenTaken(tab);
  return true;
}

/**
 * Types one of Termilly's own commands into the agent (the model picker's /model opus) and presses Enter once the
 * agent has taken it in. The drawer stays shut meanwhile, as for a prompt from the box: words in the agent's input
 * line it opens for are the user's, and opened for these it showed the terminal, or kept it with the keyboard.
 * A question the agent asks about the command itself (Claude Code's "Switch model?") is answered here too, the drawer
 * still shut: the user already said what they want where they picked it.
 * @param {Tab} tab
 * @param {string} command
 * @param {(menu: import('./compactcard.js').Menu) => string | null} [confirms] the key that says yes to the agent's
 *   own question about the command; null for any other list it shows
 */
export async function typeWithDrawerShut(tab, command, confirms) {
  const c = compactOf(tab);
  c.sendingNow = (c.sendingNow ?? 0) + 1;
  let entered = false;
  try {
    typeInChat(tab, command);
    await beforeEnter(tab);
    typeInChat(tab, '\r');
    entered = true;
  } finally {
    if (!entered) doneSending(tab);
  }
  const taken = doneWhenTaken(tab, confirms);
  // A command that may be asked about is over only once that's answered: the next one would be typed into its question.
  if (confirms) await taken;
}

/** How long after its Enter a prompt keeps the drawer shut, at most, waiting for the agent to take it. */
const TAKEN_MAX_MS = 1000;
/** The same for a command the agent may ask about (a server's agent draws its question late), and how long after it
 *  took the command its question may still come. */
const ASKED_MAX_MS = 4000;
const ASK_SETTLE_MS = 400;

/**
 * Ends a prompt's sending once the agent has taken it: no words left in its input line (it works, or a list of its
 * own shows), at the latest after TAKEN_MAX_MS. Not waited for by a prompt: the next one goes on meanwhile. A question
 * about the command itself gets its yes once, and the sending ends when that question is gone (js/commandtaken.js).
 * @param {Tab} tab
 * @param {(menu: import('./compactcard.js').Menu) => string | null} [confirms]
 * @returns {Promise<void>} over once the sending ended
 */
function doneWhenTaken(tab, confirms) {
  const term = tab.view?.term;
  if (!term) {
    doneSending(tab);
    return Promise.resolve();
  }
  return new Promise(resolve => {
    let pressed = false;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let settle;
    const done = () => {
      clearTimeout(cap);
      clearTimeout(settle);
      writes.dispose();
      doneSending(tab);
      resolve();
    };
    const writes = term.onWriteParsed(() => {
      const live = liveRow(tab);
      const menu = live.menu && confirms ? readMenu(screenRows(term)) : null;
      const key = menu ? confirms?.(menu) ?? null : null;
      const step = takenStep({ asks: !!confirms, key, pressed, taken: live.row < 0 || live.menu, clear: live.row < 0 });
      if (step === TAKEN.done) done();
      else if (step === TAKEN.settle) settle ??= setTimeout(done, ASK_SETTLE_MS);
      if (step !== TAKEN.press) return;
      pressed = true;
      clearTimeout(settle);
      typeInChat(tab, /** @type {string} */ (key));
    });
    const cap = setTimeout(done, confirms ? ASKED_MAX_MS : TAKEN_MAX_MS);
  });
}

/**
 * A prompt's sending ended: with none left, the drawer may open again.
 * @param {Tab} tab
 */
function doneSending(tab) {
  const c = compactOf(tab);
  c.sendingNow = Math.max(0, (c.sendingNow ?? 0) - 1);
  placeDrawerSoon(tab);
}

/**
 * Draws the view on the next frame (lines arrive in bursts while the agent works). In a workspace out of sight it waits
 * until that shows: agents at work there would slow down the one in front.
 * @param {Tab} tab
 */
function render(tab) {
  const c = compactOf(tab);
  if (!c.el) return;
  c.waits = inHiddenWorkspace(c.el);
  if (c.waits) return;
  // The frame of the window it shows in: one of its own may be in front while the main window is minimized. A frame
  // asked of another window (the pane came back from one that closed) may never come: it's asked again here.
  const win = c.el.ownerDocument.defaultView ?? window;
  if (c.frame && c.frameWin === win) return;
  if (c.frame && c.frameWin && !c.frameWin.closed) c.frameWin.cancelAnimationFrame(c.frame);
  c.frameWin = win;
  c.frame = win.requestAnimationFrame(() => {
    c.frame = 0;
    draw(tab);
  });
}

/**
 * Draws the view now, in place of a draw waiting for the next frame: that one would draw the lines again over what is
 * done to them meanwhile (a line found marked).
 * @param {Tab} tab
 */
function drawNow(tab) {
  const c = compactOf(tab);
  if (c.frame && c.frameWin && !c.frameWin.closed) c.frameWin.cancelAnimationFrame(c.frame);
  c.frame = 0;
  draw(tab);
}

/**
 * How the feed's lines are drawn now.
 * @param {Tab} tab
 * @returns {import('./compactsteps.js').How}
 */
export const howDrawn = tab => ({
  amount: pickedView(tab), style: styleNow(), toggled: compactOf(tab).toggled, picks: picksOf(tab),
  groups: groupsNow(), openAll: compactOf(tab).openAll, pictures: chatPictures(tab), code: replyCode(tab),
  live: waitsForAnswer(tab) || chatAgent(tab)?.state === AGENT_STATE.working,
});

/**
 * What the agent asked through Termilly, at the feed's end (compactquestions.js): what it asked since the newest line.
 * @param {Tab} tab
 */
function askedHtml(tab) {
  const newest = compactOf(tab).lines.reduce((at, line) => Math.max(at, line.at ?? 0), 0);
  return questionsHtml(tab, agentKind(chatKind(tab)).short, newest);
}

/** @param {Tab} tab */
function draw(tab) {
  const c = compactOf(tab);
  if (!c.el || c.el.hidden) return;
  Object.assign(c.el.dataset, { style: styleNow(), amount: pickedView(tab), under: underShown(howDrawn(tab)), codeBar: codeBarNow() });
  c.el.classList.toggle(GROUPED_CLASS, isGrouped(howDrawn(tab)));
  const feed = find(c.el, FEED);
  const following = isFollowing(feed);
  const parts = hasPrompt(tab) || waitsForAnswer(tab)
    ? withSentPrompts(tab, c.lines, linesParts(c.lines, lineLinks(tab, c.lines, () => render(tab)), howDrawn(tab), c.made), SENT_ASKS, howDrawn(tab)) : null;
  const rest = parts
    ? `${workersHtml(tab)}${setupHtml(tab)}${doneHtml(tab)}${workingHtml(tab)}${askedHtml(tab)}${stoppedNote(tab)}`
    : `${setupHtml(tab) || emptyHtml(tab)}${workersHtml(tab)}${doneHtml(tab)}${askedHtml(tab)}${stoppedNote(tab)}`;
  // Drawn again only when it changed: new elements under a pressed mouse button would lose its click (a press on a
  // card moves the focus about, which draws the view again), and a selection in the feed would be lost.
  if (feedDiffers(feed, parts, rest)) {
    const scrolled = cardScroll(feed);
    const typed = typedDraft(feed);
    // The list of changed files a footer opened goes with the footer.
    closeAnchoredIn(feed);
    // Patched, not replaced: while the agent works this runs several times a second, and a whole new feed each time
    // had the page lay out the whole Chat again, so scrolling lagged. Lines that stay the same are kept as they are.
    followers.get(feed)?.watchLines(drawFeed(feed, parts, rest));
    keepCardScroll(feed, scrolled);
    keepTypedDraft(feed, typed);
  }
  c.fresh = !parts && isNewChat(tab, feed);
  c.el.classList.toggle(NEW_CHAT_CLASS, c.fresh);
  watchPictures(tab, feed, () => render(tab));
  countTimes(tab, feed);
  if (following) feed.scrollTop = feed.scrollHeight;
  updateComposer(tab, c.el);
  drawCodeBeside(tab, c.el);
  emit(EVENTS.chatDrawn, tab);
}

/**
 * Whether a feed without lines is a new chat's: only its note is in it (no card, no worker), and no lines are on their way
 * for a session that has some (resumed, or shown before).
 * @param {Tab} tab
 * @param {HTMLElement} feed
 */
function isNewChat(tab, feed) {
  const c = compactOf(tab);
  const coming = !!c.session && !c.answered && (c.session === c.known || c.session === tab.start?.resumeSession);
  return !coming && feed.childElementCount === 1 && !!feed.firstElementChild?.matches(EMPTY_NOTE);
}

/**
 * Writes how long the steps that run have taken so far, now and each second until none does. Only their text changes: the
 * feed isn't drawn again, which would lose a selection in it.
 * @param {Tab} tab
 * @param {HTMLElement} feed
 */
function countTimes(tab, feed) {
  const c = compactOf(tab);
  clearTimeout(c.counting);
  if (writeTimes(feed) && !c.el?.hidden) c.counting = window.setTimeout(() => countTimes(tab, feed), COUNT_MS);
}

/**
 * Shows or hides what's under a clicked step, the rest of its lines, a chapter's or a group's steps, or a worker's whole message. A click that ended a selection
 * does nothing.
 * @param {Tab} tab
 * @param {Element} target
 */
function toggle(tab, target) {
  const el = /** @type {HTMLElement | null} */ (target.closest?.(TOGGLES));
  const selection = el?.ownerDocument.getSelection();
  const c = compactOf(tab);
  if (!c.el || !el?.dataset.toggle || (selection && !selection.isCollapsed)) return;
  setToggle(c.toggled ??= new Map(), el.dataset.toggle, el.getAttribute(EXPANDED) !== String(true));
  drawInPlace(tab);
}

/** Draws the view again where it's scrolled to: what was clicked stays under the mouse, and a feed at its end would follow it. @param {Tab} tab */
function drawInPlace(tab) {
  const { el } = compactOf(tab);
  if (!el) return;
  const feed = find(el, FEED), top = feed.scrollTop;
  draw(tab);
  feed.scrollTop = top;
}

/** @param {string} s */
const flat = s => s.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Scrolls the compact or minimal view to a prompt or step and marks it for a moment (My prompts' jump: the terminal it
 * would scroll is hidden under the view). False when the terminal shows its own screen, or the view doesn't have that
 * line (the minimal view leaves out tools and words on the way).
 * @param {Tab} tab
 * @param {string} text
 * @param {number} nth which of the lines starting so, oldest first (a prompt sent twice)
 */
export function revealInView(tab, text, nth) {
  const want = flat(text).slice(0, FIND_CHARS);
  if (!want) return false;
  return revealPicked(tab, lines => {
    const hits = lines.filter(el => {
      const shown = shownText(el);
      return shown.startsWith(want) || (shown.length >= FIND_CHARS / 2 && want.startsWith(shown));
    });
    return hits[Math.min(nth, hits.length - 1)];
  });
}

/**
 * Scrolls the compact or minimal view to the line a terminal printed and marks it for a moment (search's jump to it:
 * the terminal it would scroll is hidden under the view). False when the terminal shows its own screen, or the view
 * doesn't have that line (it keeps only so many lines; for a step, not even in Full): only a line with the
 * same words counts, not one that shares a word with it (printedline.js).
 * @param {Tab} tab
 * @param {string} printed printedText of the terminal's line
 * @param {number} newer how many copies of it the terminal printed after it (isCopy)
 */
export function revealPrintedInView(tab, printed, newer) {
  /** @param {HTMLElement[]} lines */
  const pick = lines => pickSame(lines, printed, newer, shownText);
  if (revealPicked(tab, pick)) return true;
  // A step's line in an amount without the steps: Full shows it; if Full hasn't it either, the amount stays.
  const amount = pickedView(tab);
  if (!isCompact(tab) || amount === VIEW.detailed) return false;
  setView(tab, VIEW.detailed);
  if (revealPicked(tab, pick)) return true;
  setView(tab, amount);
  return false;
}

/**
 * Shows a terminal's own screen in place of its agent view (search's jump to a line the view doesn't have). True when
 * it switched; the terminal is drawn at its next frame.
 * @param {Tab} tab
 */
export function showTerminalScreen(tab) {
  if (!isCompact(tab)) return false;
  setView(tab, VIEW.full);
  return true;
}

/** A line's words as the view's search reads them: a tool's whole text is in its title, a worker's message has its own. @param {HTMLElement} el */
const shownText = el => flat(el.dataset.said ?? (el.matches(TITLED) ? el.title : writtenText(el)));

/**
 * The line picked from the view's findable ones. A closed group's steps aren't drawn: every group is open for the look,
 * and the one with the line stays open.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {(lines: HTMLElement[]) => HTMLElement | undefined} pick
 */
function pickLine(tab, el, pick) {
  const c = compactOf(tab);
  const found = () => pick([.../** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(FINDABLE))]);
  if (!el.querySelector(CLOSED_GROUP)) return found();
  c.openAll = true;
  drawNow(tab);
  const hit = found();
  c.openAll = false;
  const group = hit?.closest(`[${IN_GROUP}]`)?.getAttribute(IN_GROUP);
  if (group) setToggle(c.toggled ??= new Map(), group, true);
  // The line keeps its element (js/feedparts.js).
  drawNow(tab);
  return hit;
}

/**
 * Scrolls the view to the line picked from its findable lines (in a folded chapter or group, opened first) and marks it.
 * @param {Tab} tab
 * @param {(lines: HTMLElement[]) => HTMLElement | undefined} pick
 * @returns {boolean} false when the view isn't shown or none was picked
 */
function revealPicked(tab, pick) {
  const c = compactOf(tab);
  if (!isCompact(tab) || !c.el || c.el.hidden) return false;
  drawNow(tab);
  const hit = pickLine(tab, c.el, pick);
  if (!hit) return false;
  // In a folded chapter, or a worker's message showing one line: opened first, then found again in what's drawn.
  const folded = /** @type {HTMLElement | null | undefined} */ (hit.closest(FOLDED_STEPS)?.previousElementSibling ?? hit.querySelector(CLOSED));
  if (folded?.dataset.toggle) {
    (c.toggled ??= new Map()).set(folded.dataset.toggle, true);
    return revealPicked(tab, pick);
  }
  layOutForJump(find(c.el, FEED));
  hit.scrollIntoView({ block: 'center' });
  mark(hit, FOUND_CLASS);
  return true;
}

/**
 * The feed's own links, when one was clicked: the terminal, the prompt before or after, a turn's changed files.
 * @param {Tab} tab
 * @param {Element} target what was clicked
 */
function pressLink(tab, target) {
  if (target.closest?.(OPEN_TERMINAL)) setView(tab, VIEW.full);
  goToPrompt(target);
  openChanges(tab, target);
}

/**
 * A reply's copy button, when it was clicked: the reply's text to the clipboard. Handled first, so a click on
 * it in a chapter's heading doesn't fold the chapter too.
 * @param {Tab} tab
 * @param {Element} target what was clicked
 * @returns {boolean} whether it was the button
 */
function copyReply(tab, target) {
  const button = /** @type {HTMLElement | null} */ (target.closest?.(COPY_REPLY));
  if (!button) return false;
  const reply = compactOf(tab).lines.find(line => line.kind === COMPACT_KIND.reply && line.key === button.dataset.reply);
  if (reply) {
    copyOut(replyCopyText(reply.text), REPLY_SOURCE);
    showToast({ text: COPIED }, target.ownerDocument);
  }
  return true;
}

/**
 * A footer's changed files, when it was clicked: the Git window, on the files the agent changed here; when the change
 * preview keeps no list, on the changes of the folder's repository.
 * @param {Tab} tab
 * @param {Element} target what was clicked
 */
function openChanges(tab, target) {
  if (!target.closest?.(CHANGES_BUTTON) || tab.virtual) return; // a paired computer's files aren't here
  const kept = state.settings.changes.enabled && !!tab.changes?.length;
  if (showsAgentChanges({ kept, inRepo: !!repoOf(tab.cwd) })) emit(EVENTS.openAgentChanges, { tab });
  else emit(EVENTS.openGit, { folder: tab.cwd, show: GIT_TAB.changes, agent: tab });
}

/** The timers that take each marked line's mark away. */
/** @type {WeakMap<HTMLElement, ReturnType<typeof setTimeout>>} */
const foundTimers = new WeakMap();

/**
 * Marks a line the view scrolled to, for a moment: My prompts' outline (FOUND_CLASS) or the arrows' glow (REACHED_CLASS).
 * @param {HTMLElement} line
 * @param {string} how the mark's class
 */
function mark(line, how) {
  // A line marked again keeps its mark for the whole time from then, its animation started over.
  clearTimeout(foundTimers.get(line));
  line.classList.remove(how);
  void line.offsetWidth;
  line.classList.add(how);
  foundTimers.set(line, setTimeout(() => line.classList.remove(how), FOUND_MS));
}

/**
 * Scrolls to the user's prompt before or after the one whose button (GOTO) was clicked, and marks it; any other click
 * does nothing.
 * @param {Element} target what was clicked
 */
function goToPrompt(target) {
  const button = /** @type {HTMLButtonElement | null} */ (target.closest?.(GOTO.selector));
  const feed = /** @type {HTMLElement | null | undefined} */ (button?.closest(FEED));
  if (!button || !feed) return;
  const prompts = promptsIn(feed);
  scrollToPrompt(feed, prompts[prompts.indexOf(/** @type {HTMLElement} */ (button.closest(PROMPT))) + Number(button.dataset.goto)]);
}

/** The prompts a feed shows, oldest first. @param {HTMLElement} feed */
export const promptsIn = feed => [.../** @type {NodeListOf<HTMLElement>} */ (feed.querySelectorAll(PROMPT))];

/**
 * Scrolls a feed to one of its prompts, and marks it.
 * @param {HTMLElement} feed
 * @param {HTMLElement | undefined} to
 */
export function scrollToPrompt(feed, to) {
  if (!to) return;
  layOutForJump(feed);
  // Laid out, the lines over it change size, which at the feed's end would scroll back there. One that's in sight at the
  // end already stays where it is, and the end goes on being followed.
  if (to.getBoundingClientRect().top < feed.getBoundingClientRect().top) followers.get(feed)?.letGo();
  to.scrollIntoView({ block: 'start', behavior: 'smooth' });
  mark(to, REACHED_CLASS);
}

/** What a jump to a part leaves over it. */
const PART_GAP_PX = 14;

/**
 * Scrolls a feed to a part of a prompt's answer (js/chatparts.js), or to the prompt when the part isn't there.
 * @param {HTMLElement} feed
 * @param {HTMLElement | undefined} prompt
 * @param {import('./chatparts.js').ChatPart | undefined} part
 */
export function scrollToPart(feed, prompt, part) {
  const place = prompt && part && placeOfPart(prompt, part);
  if (!place) return scrollToPrompt(feed, prompt);
  layOutForJump(feed);
  const top = place.getBoundingClientRect().top - feed.getBoundingClientRect().top;
  if (top < 0) followers.get(feed)?.letGo();
  feed.scrollBy({ top: top - PART_GAP_PX, behavior: 'smooth' });
}

/** How long a Chat whose lines are still coming waits to show the news the user came for (ms). */
const NEWS_WAIT_MS = 5000;
/** The Chats that wait so: what for, and until when. @type {WeakMap<Tab, { about: import('./newsplace.js').NewsAbout, until: number }>} */
const awaitedNews = new WeakMap();

/**
 * Scrolls a drawn Chat to its news and flashes it; false when it has none yet.
 * @param {Tab} tab
 * @param {import('./newsplace.js').NewsAbout} about
 */
function goToNews(tab, about) {
  const { el } = compactOf(tab);
  if (!el || el.hidden) return false;
  const feed = find(el, FEED);
  layOutForJump(feed);
  return showNews(feed, { ...about, work: askIn(tab) !== null }, () => followers.get(feed)?.letGo());
}

/** A Chat drawn again: the news it waited for, if that came. @param {Tab} tab */
function showAwaited(tab) {
  const awaited = awaitedNews.get(tab);
  if (awaited && (Date.now() > awaited.until || goToNews(tab, awaited.about))) awaitedNews.delete(tab);
}

/**
 * The user came from a terminal's news: its Chat shows what it is about, a terminal without one its newest output.
 * @param {{ tab: Tab, about: import('./newsplace.js').NewsAbout }} arrived
 */
function showArrived({ tab, about }) {
  const el = compactOf(tab).el;
  if (!isCompact(tab) || !el || el.hidden) return tab.view?.term?.scrollToBottom();
  awaitedNews.delete(tab);
  drawNow(tab);
  if (!goToNews(tab, about)) awaitedNews.set(tab, { about, until: Date.now() + NEWS_WAIT_MS });
}

/** The parts of a card that scroll on their own: the card itself (in a short feed), its question and what it's about. */
const CARD_SCROLLERS = Object.freeze([CARD, `${CARD} .cv-question`, `${CARD} .cv-context`]);

/**
 * How far a card's parts are scrolled, and which menu it shows: drawn again (the agent's pointer moved), the same
 * card stays where the user scrolled it.
 * @param {HTMLElement} feed
 */
function cardScroll(feed) {
  const card = /** @type {HTMLElement | null} */ (feed.querySelector(CARD));
  return { menu: card?.dataset.menu, tops: CARD_SCROLLERS.map(part => feed.querySelector(part)?.scrollTop ?? 0) };
}

/**
 * @param {HTMLElement} feed
 * @param {{ menu: string | undefined, tops: number[] }} scrolled
 */
function keepCardScroll(feed, scrolled) {
  const card = /** @type {HTMLElement | null} */ (feed.querySelector(CARD));
  if (!card?.dataset.menu || card.dataset.menu !== scrolled.menu) return;
  CARD_SCROLLERS.forEach((part, i) => {
    const el = feed.querySelector(part);
    if (el) el.scrollTop = scrolled.tops[i];
  });
}

/**
 * The menu on the agent's screen now (its question and numbered choices); null when it shows none it can read.
 * @param {Tab} tab
 */
function screenMenu(tab) {
  const term = tab.view?.term;
  if (!term) return null;
  // The screen as it shows now, not the lines scrolled above it (an earlier menu, a list in the agent's words).
  // A question the agent waits on starts at its own kind of start (two blank lines in a Claude Code command aren't
  // one); a menu as an agent starts is read as before.
  const waiting = waitsForAnswer(tab);
  const startsAt = waiting ? PROMPT_STARTS[chatKind(tab) ?? ''] ?? PROMPT_START.either : PROMPT_START.either;
  const menu = readMenu(screenRows(term), { startsAt });
  // An agent starting has said nothing of what it asks: a menu cut off at the top offers the terminal, as before.
  if (!waiting) return menu?.whole === null ? fromScreenTop(term, menu) : menu;
  if (menu && menu.whole !== null) return menu;
  // A question taller than the screen, or whose first choices scrolled above it: read on up the scrollback.
  const { rows, screenTop } = rowsWithScrollback(term, SCROLLBACK_ROWS);
  const deeper = readMenu(rows, { screenTop, startsAt });
  if (!deeper || deeper.whole !== null) return deeper ?? menu;
  // Its start not found (further up, or no longer in the terminal): all of it that was read, known by that and what
  // the hook said it's about (and which question it is, menuOf).
  return keyedByWhatShows(deeper, [chatAgent(tab)?.tool, chatAgent(tab)?.target]);
}

/** Blank rows enough to read as the gap above a menu (compactcard.js counts two). */
const TOP_GAP = Object.freeze(['', '']);

/**
 * A menu an agent starting shows with nothing but blank rows above it up to the screen's top, read as starting there:
 * Codex clears its screen for its update offer, which leaves one blank row above it, not a gap. Only with blank rows
 * to spare under it: a menu taller than the screen fills it, and its top may be cut off at a blank row inside it. Any
 * other menu whose start isn't found stays as it was read (cut off).
 * @param {any} term xterm's Terminal
 * @param {import('./compactcard.js').Menu} menu
 */
function fromScreenTop(term, menu) {
  const rows = screenRows(term);
  if (rows.findLastIndex(row => row.trim()) > rows.length - 1 - TOP_GAP.length) return menu;
  const top = readMenu([...TOP_GAP, ...rows]);
  return top && top.whole !== null && top.start === TOP_GAP.length ? { ...top, start: 0 } : menu;
}

/**
 * Counts the questions the agent asks, so a cut prompt's key changes with each: it starts to wait, or asks for a
 * permission again while it still seemed to wait (the last one answered elsewhere). Its other reports while it waits
 * (a notification) are the same question.
 * @param {Tab} tab
 */
function countAsked(tab) {
  const c = compactOf(tab);
  const agent = chatAgent(tab);
  const waiting = waitsForAnswer(tab);
  if (waiting && (!c.waiting || (agent?.event === HOOK_EVENT.permissionRequest && agent !== c.askedBy))) {
    c.asked = (c.asked ?? 0) + 1;
    c.askedBy = agent;
  }
  c.waiting = waiting;
}

/**
 * Claude Code's question (AskUserQuestion) the agent waits on: its line in the feed, which has its questions.
 * @param {Tab} tab
 */
function pendingQuestion(tab) {
  if (chatAgent(tab)?.tool !== CLAUDE_TOOL.askUserQuestion) return null;
  return compactOf(tab).lines.findLast(line => line.verb === COMPACT_VERB.ask && !line.done && line.questions?.length) ?? null;
}

/**
 * The plan Claude Code asks the user to approve (ExitPlanMode), as the host read it from its file; null for none.
 * @param {Tab} tab
 */
function pendingPlan(tab) {
  if (chatAgent(tab)?.tool !== CLAUDE_TOOL.exitPlanMode) return null;
  return compactOf(tab).lines.findLast(line => line.verb === COMPACT_VERB.plan && !line.done)?.body ?? null;
}

/**
 * The question the agent waits on, as the card shows it. Claude Code's own questions come from the session file, as
 * the agent asked them, since a short terminal scrolls their choices out of sight: the one whose title the screen
 * shows, or the only one there is; the screen adds only how it stands (ticked boxes, the pointer). A question the
 * screen doesn't name, the review after the last question, and everything else (permissions, plan approval's
 * choices, Codex's approvals) are read off the screen.
 * @param {Tab} tab
 * @returns {import('./compactcard.js').Menu & { last?: boolean } | null}
 */
export function menuOf(tab) {
  const menu = questionOf(tab);
  return menu && waitsForAnswer(tab) ? { ...menu, asked: compactOf(tab).asked ?? 0 } : menu;
}

/**
 * The question the agent waits on, as read (menuOf adds which question it is).
 * @param {Tab} tab
 * @returns {import('./compactcard.js').Menu & { last?: boolean } | null}
 */
function questionOf(tab) {
  const dialog = copilotDialog(tab);
  if (dialog) return dialog;
  const screen = screenMenu(tab);
  // A plan up for approval: its choices from the screen, the plan itself from its file (the screen has room for neither).
  const plan = pendingPlan(tab);
  if (plan && screen) return { ...screen, context: plan.split('\n'), prompt: undefined };
  const ask = pendingQuestion(tab);
  if (!ask?.questions) return screen;
  const only = ask.questions.length === 1 ? ask.questions[0] : undefined;
  const named = screen ? ask.questions.find(q => q.question === screen.title) : undefined;
  // A screen that asks another question than these (the next AskUserQuestion, before its line is here) wins.
  if (!named && screen?.title.endsWith('?')) return screen;
  const question = named ?? only;
  if (!question) return screen;
  // Claude Code goes on to its next question, or to its review of them, after this one; the last one is answered.
  return { ...questionMenu(question, { screen: named ? screen : null, only: !!only }), last: question === only };
}

/**
 * Picks a choice of the question the agent waits on (or the menu it shows as it starts), by pressing its number as
 * the user would: only while the agent still waits on the very menu the card showed (the screen may have moved on to another question with a "1. Yes" of
 * its own), and once per menu (its number pressed twice would answer the next question too). From a Preview, the menu it
 * showed: the same question, the rest of its choices drawn since it opened, is still the one it answers (stillAsks).
 * @param {Tab} tab
 * @param {string} key
 * @param {string} shown the card's menu, by menuKey
 * @param {import('./compactcard.js').Menu | null} [opened] the menu a Preview showed
 */
export function pick(tab, key, shown, opened = null) {
  const dialog = copilotDialog(tab);
  if (dialog) {
    const now = menuKey({ ...dialog, asked: compactOf(tab).asked ?? 0 });
    const target = dialog.choices.findIndex(choice => choice.key === key);
    if (!claim(tab, now, target >= 0 && now === (opened ? menuKey(opened) : shown))) return;
    if (dialog.blocked) {
      viewThenPick(tab, dialog.title, key, Date.now() + COPILOT_VIEW_MS);
      return;
    }
    const delta = Number(key) - pointerOf(dialog);
    if (!delta) {
      typeInChat(tab, ENTER);
      return;
    }
    typeInChat(tab, arrowsTo(delta));
    confirmOncePointed(tab, key, now, true);
    return;
  }
  if (!(waitsForAnswer(tab) || !atPrompt(tab)) || tab.exited) return;
  const menu = menuOf(tab);
  const now = menu ? menuKey(menu) : '';
  const same = opened ? stillAsks(menu, opened, key) : now === shown && menu?.choices.some(choice => choice.key === key);
  if (!menu || !claim(tab, now, !!same, !picksAnswer(menu))) return;
  // A menu as the agent starts: its number may only move the pointer there (Codex's hooks review, where Enter
  // confirms), so Enter takes the choice the pointer is on, now or once the number has moved it there.
  const starting = !waitsForAnswer(tab);
  const pointed = starting && !!menu.choices.find(choice => choice.key === key)?.picked;
  typeInChat(tab, pointed ? ENTER : key);
  if (starting && !pointed) confirmOncePointed(tab, key, now);
  // Answered, as from the keyboard: no longer waiting. Not while Claude Code goes on to its next question or review,
  // nor for a box ticked (the question waits for its Next or Submit row).
  if (menu.last !== false && picksAnswer(menu)) agentInput(tab, key);
}

/**
 * Presses a question's row that goes on (Next, Submit), under its choices with several picks, as the user would: the
 * pointer moved down onto it, then Enter. Only while it's still the question the card showed, and once (as pick).
 * @param {Tab} tab
 * @param {string} shown the card's menu, by menuKey
 */
function goOn(tab, shown) {
  if (!waitsForAnswer(tab) || tab.exited) return;
  const menu = menuOf(tab);
  const now = menu ? menuKey(menu) : '';
  if (!menu?.step || !claim(tab, now, now === shown)) return;
  if (!menu.stepPointed) typeInChat(tab, toLastRow(menu));
  // Read off the screen's rows, not the menu: in a short terminal the step's row shows while the rest has scrolled away.
  const until = Date.now() + POINTER_WAIT_MS;
  const check = () => {
    const term = tab.view?.term;
    if (!term || !sameQuestion(tab, menu)) return;
    if (!stepPointedIn(screenRows(term))) {
      if (Date.now() < until) setTimeout(check, POINTER_CHECK_MS);
      return;
    }
    typeInChat(tab, ENTER);
    if (menu.step === SUBMIT_STEP) agentInput(tab, ENTER);
  };
  check();
}

/**
 * Answers Yes to the permission Copilot asks in its dialog: its first row, wherever the pointer is, once all of it was
 * paged through. False when its screen shows no dialog that asks one.
 * @param {Tab} tab
 */
export function approveDialog(tab) {
  const dialog = copilotDialog(tab);
  if (!dialog || !asksYes(dialog)) return false;
  pick(tab, dialog.choices[0].key, menuKey({ ...dialog, asked: compactOf(tab).asked ?? 0 }));
  return true;
}

/** The key that pages a Copilot dialog down, and how long paging to its end may take (ms). */
const PAGE_DOWN = '\x1b[6~';
const COPILOT_VIEW_MS = 4000;

/**
 * Pages a Copilot dialog down to its end, then picks the choice: Copilot takes no answer while part of what it asks
 * is out of sight ("to view before approving"), so the card's button would do nothing. Stops when the dialog is gone
 * or another took its place.
 * @param {Tab} tab
 * @param {string} title the dialog's title
 * @param {string} key the choice's number
 * @param {number} until when to give up (ms)
 */
function viewThenPick(tab, title, key, until) {
  const dialog = copilotDialog(tab);
  if (!dialog || dialog.title !== title) return;
  if (!dialog.blocked) {
    pick(tab, key, menuKey({ ...dialog, asked: compactOf(tab).asked ?? 0 }));
    return;
  }
  if (Date.now() > until) return;
  typeInChat(tab, PAGE_DOWN);
  setTimeout(() => viewThenPick(tab, title, key, until), POINTER_CHECK_MS);
}

/**
 * The row of a Copilot dialog the pointer is on, by its key: its question with choices says it, the typed row too.
 * @param {import('./compactcard.js').Menu} dialog
 */
const pointerOf = dialog => Number(dialog.pointer ?? dialog.choices.find(choice => choice.picked)?.key);

/** The arrow presses that move a pointer that many rows down (up when less than 0). @param {number} rows */
const arrowsTo = rows => (rows > 0 ? ARROW_DOWN : ARROW_UP).repeat(Math.abs(rows));

/**
 * The arrow presses that take a question's pointer to its last row (the step's): more than it has rows, since the
 * pointer stops there.
 * @param {import('./compactcard.js').Menu} menu
 */
const toLastRow = menu => ARROW_DOWN.repeat(menu.choices.length + 2);

/**
 * Whether the agent still waits on the same question as a menu read before: the same words, the same count of questions
 * asked (a key may change meanwhile, as boxes are ticked or words typed).
 * @param {Tab} tab
 * @param {import('./compactcard.js').Menu} menu
 */
function sameQuestion(tab, menu) {
  if (!waitsForAnswer(tab) || tab.exited) return false;
  const now = menuOf(tab);
  // Not read at all (one of several questions, its title scrolled out of a short terminal): still the same while no
  // other has been asked since.
  return now ? now.title === menu.title && now.asked === menu.asked : (compactOf(tab).asked ?? 0) === menu.asked;
}

/** How often a start menu is looked at for its pointer to reach the choice picked, and for how long at most (ms). */
const POINTER_CHECK_MS = 100;
const POINTER_WAIT_MS = 1500;

/**
 * Presses Enter once the pointer reaches the requested choice: only while it's still the
 * menu the card showed (a number that took the choice at once has moved the screen on, and gets no Enter).
 * @param {Tab} tab
 * @param {string} key the choice's number
 * @param {string} shown the menu, by menuKey
 * @param {boolean} [copilot]
 */
function confirmOncePointed(tab, key, shown, copilot = false) {
  const until = Date.now() + POINTER_WAIT_MS;
  const check = () => {
    const menu = tab.exited ? null : copilot ? menuOf(tab) : startMenu(tab);
    if (!menu || menuKey(menu) !== shown) return;
    if (menu.choices.find(choice => choice.key === key)?.picked) typeInChat(tab, ENTER);
    else if (Date.now() < until) setTimeout(check, POINTER_CHECK_MS);
  };
  setTimeout(check, POINTER_CHECK_MS);
}

/**
 * Takes the menu the agent asks now for an answer, once (its key pressed twice would answer the next question too):
 * false, and the card drawn again, when it isn't the one the card showed or was just answered.
 * @param {Tab} tab
 * @param {string} now the menu it asks now, by menuKey
 * @param {boolean} same whether that's the one the card showed, and it has what was picked
 * @param {boolean} [stays] the press doesn't move the agent on (a box ticked, words typed in its row): it may come again
 */
function claim(tab, now, same, stays = false) {
  const c = compactOf(tab);
  // Not while words are typed in: a key now would land among them.
  if (!now || !same || c.typing || (!stays && c.picked?.menu === now && Date.now() - c.picked.at < REPICK_MS)) {
    render(tab);
    return false;
  }
  if (!stays) c.picked = { menu: now, at: Date.now() };
  return true;
}

/** After its row's key, the agent takes a moment to move there before words typed take its place. */
const TYPED_ROW_MS = 200;
/** Ctrl+U: clears the words already in a row for a typed answer, so new ones replace them. */
const CLEAR_LINE = '';
/** Arrow up, as a terminal sends it. */
const ARROW_UP = '[A';

/**
 * Answers the question the agent waits on in the user's own words, as they would: the key of its row for a typed
 * answer, the words, then Enter. Only while it still asks what the card showed, and once per menu (as pick). With
 * several picks the row's key would tick it instead: the pointer goes there (the last row, then one up), the words
 * replace what it had, and Enter keeps them and leaves the question waiting, its pointer on Next or Submit.
 * @param {Tab} tab
 * @param {string} key the row's key
 * @param {string} text
 * @param {string} shown the card's menu, by menuKey
 * @returns {Promise<boolean>} whether it was all typed (not when the question changed or was dismissed meanwhile)
 */
export async function answerTyped(tab, key, text, shown) {
  const c = compactOf(tab);
  // One at a time: a second one's keys would land among the first's (its Enter on Next or Submit).
  if (!waitsForAnswer(tab) || tab.exited || c.typing) return false;
  const menu = menuOf(tab);
  // Several picks but no Next or Submit read: its last row, where the words go, is unknown.
  if (menu && !picksAnswer(menu) && !menu.step) return false;
  const now = menu ? menuKey(menu) : '';
  if (!menu || !claim(tab, now, now === shown && menu.typed === key, !picksAnswer(menu))) return false;
  c.typing = true;
  try {
    return await typeAnswer(tab, menu, key, text);
  } finally {
    c.typing = false;
  }
}

/**
 * Answers the question in the user's own words, from where there's no card to press Next or Submit on (the phone, the
 * notification center): as answerTyped, then a question with several picks goes on too, its words being the answer.
 * @param {Tab} tab
 * @param {string} key the row's key
 * @param {string} text
 * @param {string} shown the question's menu, by menuKey
 * @returns {Promise<boolean>} whether it was all typed, and the question went on where it has a step
 */
export async function replyInWords(tab, key, text, shown) {
  const menu = menuOf(tab);
  if (!await answerTyped(tab, key, text, shown)) return false;
  if (!menu || picksAnswer(menu)) return true;
  // Another answer waits until this one went on: its keys would land on the step.
  const c = compactOf(tab);
  c.typing = true;
  try {
    return await goOnOnce(tab, menu);
  } finally {
    c.typing = false;
  }
}

/**
 * Presses the step (Next, Submit) of a question once the words typed in it have settled: their Enter moves the pointer
 * there. Not claimed by its menu, as the typed words already claimed this question.
 * @param {Tab} tab
 * @param {import('./compactcard.js').Menu} menu
 * @returns {Promise<boolean>} whether it was pressed (not when the pointer never got there, or the question changed)
 */
function goOnOnce(tab, menu) {
  let looks = Math.ceil(POINTER_WAIT_MS / POINTER_CHECK_MS);
  return new Promise(resolve => {
    const check = () => {
      const term = tab.view?.term;
      if (!term || !sameQuestion(tab, menu)) return resolve(false);
      if (!stepPointedIn(screenRows(term))) {
        if (--looks > 0) setTimeout(check, POINTER_CHECK_MS);
        else resolve(false);
        return;
      }
      typeInChat(tab, ENTER);
      if (menu.step === SUBMIT_STEP) agentInput(tab, ENTER);
      resolve(true);
    };
    setTimeout(check, POINTER_CHECK_MS);
  });
}

/**
 * Types an answer in the user's own words into the question's row (answerTyped), while it's still the same question.
 * @param {Tab} tab
 * @param {import('./compactcard.js').Menu & { last?: boolean }} menu
 * @param {string} key the row's key
 * @param {string} text
 */
async function typeAnswer(tab, menu, key, text) {
  // Its key changes as the words replace the row's label; which question it is doesn't.
  const stillThis = () => sameQuestion(tab, menu);
  // Copilot's question with choices has no numbers: its pointer moved onto the row opens the box for the words.
  const toRow = menu.form ? arrowsTo(Number(key) - pointerOf(menu)) : picksAnswer(menu) ? key : toLastRow(menu) + ARROW_UP;
  typeInChat(tab, toRow);
  // Esc meanwhile (the question dismissed), another question, or the agent gone: the rest would go there.
  await new Promise(resolve => setTimeout(resolve, TYPED_ROW_MS));
  if (!stillThis()) return false;
  typeInChat(tab, (picksAnswer(menu) ? '' : CLEAR_LINE) + asTyped(text));
  await beforeEnter(tab, true, true);
  if (!stillThis()) return false;
  typeInChat(tab, ENTER);
  if (menu.last !== false && picksAnswer(menu)) agentInput(tab, ENTER);
  return true;
}

/**
 * The card for the question the agent waits on.
 * @param {Tab} tab
 * @param {string} name the agent's short name, escaped
 */
function cardOf(tab, name) {
  // A Copilot dialog gets it when it asks a permission: its Yes is what the button gives from then on.
  const dialog = copilotDialog(tab);
  const allowAll = (!dialog || asksYes(dialog)) && offersAllowAll(tab);
  return cardHtml(menuOf(tab), name, CARD_BUTTONS, allowAll ? allowAllHtml(ALLOW_ALL.slice(1)) : '', asksPermission(chatAgent(tab)));
}

/**
 * Shows all the question on a card says, with its choices: only while the agent still shows the menu the card did.
 * @param {Tab} tab
 * @param {string} shown the card's menu, by menuKey
 */
function preview(tab, shown) {
  const menu = shownMenu(tab);
  if (!menu || menuKey(menu) !== shown) {
    render(tab);
    return;
  }
  showPreview(menu, agentKind(chatKind(tab)).short, key => pick(tab, key, shown, menu), chatAgent(tab)?.asked,
    (key, text) => answerTyped(tab, key, text, shown));
}

/**
 * Whether a step the feed shows says the agent works: the newest line is a step still running, of a kind the view shows.
 * @param {Tab} tab
 */
function stepRuns(tab) {
  const newest = compactOf(tab).lines.at(-1);
  return chatAgent(tab)?.state === AGENT_STATE.working && newest?.done === false && showsStep(howDrawn(tab), newest);
}

/**
 * The agent's state under the newest line: working, or the card for the question it waits on.
 * @param {Tab} tab
 */
function workingHtml(tab) {
  const name = escapeHtml(agentKind(chatKind(tab)).short);
  if (waitsForAnswer(tab)) return cardOf(tab, name);
  // It waits for an answer to its own question, whose card says so.
  if (waitingIn(tab) || stepRuns(tab)) return '';
  if (handoverProgress(tab) && !startMenu(tab)) return '';
  if (chatAgent(tab)?.state === AGENT_STATE.working) return `<div class="cv-working">${WORKING_DOT}${name} is working</div>`;
  // Started again on a session the feed already shows (a resume): a menu it shows first comes under it, or else the
  // note that what it shows is in the terminal (an update it runs).
  return startMenu(tab) || isStarting(tab) ? startingHtml(tab, name) : '';
}

/** @param {Tab} tab */
const stoppedNote = tab => stoppedHtml(tab, escapeHtml(agentKind(chatKind(tab)).short));

/**
 * The feed before the session has anything in it.
 * @param {Tab} tab
 */
function emptyHtml(tab) {
  // An empty chat that changes its agent keeps its note, and so its prompt box where it is.
  const covered = isHandedCovered(tab);
  const name = escapeHtml(agentKind(covered ? handoverTarget(tab) : chatKind(tab)).short);
  if (!covered && !atPrompt(tab)) return startingHtml(tab, name);
  return `<div class="cv-empty">${compactOf(tab).session ? `Nothing yet. Ask ${name} something below.` : `Ask ${name} something below.`}</div>`;
}

/**
 * An agent starting: a menu of its own as a card (Codex's "Trust and continue", its update offer), or else a note
 * that what it asks first is in the terminal.
 * @param {Tab} tab
 * @param {string} name the agent's short name, escaped
 */
function startingHtml(tab, name) {
  const menu = startMenu(tab);
  if (menu) return cardHtml(menu, name, CARD_BUTTONS);
  // The balloon says it starts.
  if (isHandedCovered(tab)) return '';
  // A screen of its own the drawer shows whole: nothing to say above it.
  if (showsOwnScreen(tab)) return '';
  // A list the user asked for before the agent's first report is the drawer's: nothing to say above it.
  if (enteredSinceStart(tab) && screenMenu(tab)) return '';
  return `<div class="cv-empty">${name} is starting. Anything it asks first is in the terminal.<br><button class="${OPEN_TERMINAL.slice(1)}">Open terminal</button></div>`;
}

/** Whether it's a new chat in Focus, whose prompt box is in the middle of the page. @param {Tab} tab */
const asksFirst = tab => !!compactOf(tab).fresh && !tab.detached && isFocusView(wsById(tab.wsId));

/**
 * The prompt box: what it says, and whether it takes text now.
 * @param {Tab} tab
 * @param {HTMLElement} el
 */
function updateComposer(tab, el) {
  const name = agentKind(chatKind(tab)).short;
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  const waiting = waitsForAnswer(tab);
  const starting = !atPrompt(tab);
  const away = goesAway(tab, hasPrompt(tab));
  // What it suggests is for the agent here, not for a new one.
  const suggestion = waiting || starting || tab.exited || away ? null : suggestionOf(tab);
  compactOf(tab).suggestion = suggestion;
  const target = handoverTarget(tab);
  input.placeholder = target && !waiting ? handingTo(agentKind(target).short) : waiting ? `${name} is waiting for your answer above` : starting ? `${name} is starting` : away ? placeholderAway(tab) : suggestion ?? (asksFirst(tab) ? `What should ${name} do?` : `Message ${name}`);
  // Read-only, not disabled: its keys still go to the agent (Esc, Up and Down, Enter on a question's choices).
  input.readOnly = waiting || starting || !!tab.exited || !!target;
  showPictures(el, isCompact(tab) ? picturesOf(pictureLine(tab) ?? '') : []);
  noteBox(tab, input);
  showMode(tab, el);
  showWorksIn(tab, el, hasPrompt(tab));
  showSendOrStopFollowing(tab, el);
}

/**
 * The line's button and its note for what the agent does now; the feed stays at its end if it was (the note takes a row).
 * Stop only in a turn with no question's card in the feed: Esc there would dismiss the question, which an answer
 * just given (the agent shows as working at once) may still leave on screen.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 */
function showSendOrStopFollowing(tab, el) {
  const feed = find(el, FEED);
  const following = isFollowing(feed);
  updateSendButton(tab, el);
  if (following) feed.scrollTop = feed.scrollHeight;
}

/**
 * @param {Tab} tab
 * @param {HTMLElement} el
 */
function updateSendButton(tab, el) {
  const inTurn = chatAgent(tab)?.state === AGENT_STATE.working && !el.querySelector(CARD);
  showSendOrStop(el, agentKind(chatKind(tab)).short, inTurn, shownPictures(el).length, goesAway(tab, hasPrompt(tab)));
}

/**
 * The prompt Claude Code suggests in its empty input line, shown dim in the empty box until Right arrow takes it.
 * Codex's dim text there is only a hint.
 * @param {Tab} tab
 */
const suggestionOf = tab => (chatKind(tab) && agentKind(chatKind(tab)).suggestsPrompts && tab.view?.term ? suggestedPrompt(tab.view.term) : null);

/**
 * The view that shows now: the one picked, or Full where the agent has left.
 * @param {Tab} tab
 */
const shownView = tab => (isCompact(tab) ? pickedView(tab) : VIEW.full);

/**
 * The terminal menu's entry for its view, with the icon of the one on, where it has more than one.
 * @param {Tab} tab
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function viewEntries(tab) {
  if (!hasCompact(tab)) return [];
  const shown = VIEWS.find(v => v.view === shownView(tab)) ?? VIEWS[VIEWS.length - 1];
  return [{ ...VIEW_ENTRY, title: `View: ${shown.label}`, icon: shown.icon, submenu: () => viewItems(tab) }];
}

/**
 * Its view changed: the title bar's pinned button shows the icon of the one on.
 * @param {Tab} tab
 */
const updateSwitch = tab => emit(EVENTS.titlePins, tab);

/**
 * The view picker's menu: Chat or Native, how much Chat shows, then its styles, the ones on ticked.
 * @param {Tab} tab
 * @param {HTMLElement} anchor
 */
export const openViewMenu = (tab, anchor) => showMenu(viewItems(tab), anchor);

/** @param {Tab} tab */
const viewItems = tab => viewMenuItems({ shown: shownView(tab), amount: amountFor(tab), style: styleNow(), onView: view => setView(tab, view), onStyle: style => setSetting(STYLE_SETTING, style),
  onEditOutput: () => emit(EVENTS.openSettings, SECTION.appearanceAgents) });

/**
 * The host's lines: all of them (the view was switched on, or the session is new), or what changed since. The view
 * keeps as many as the host does, so it shows the same ones when it's switched on again.
 * @param {CompactState} c
 * @param {import('./protocol.js').Host_compactLines} m
 * @param {CompactLine[]} before the lines over them, of the agents before
 */
function takeLines(c, m, before) {
  if (m.reset) {
    c.lines = [...before, ...m.lines].slice(-COMPACT_LIMIT.maxLines);
    return;
  }
  const at = new Map(c.lines.map((line, i) => [line.key, i]));
  for (const line of m.lines) {
    const i = at.get(line.key);
    if (i === undefined) c.lines.push(line);
    else c.lines[i] = line;
  }
  if (c.lines.length > COMPACT_LIMIT.maxLines) c.lines.splice(0, c.lines.length - COMPACT_LIMIT.maxLines);
}

onHost(HOST.compactLines, m => {
  const tab = state.tabs.get(m.id);
  if (!tab) return;
  const c = compactOf(tab);
  if (m.session !== c.session) return; // an answer for a session the view has left
  // Asked before the lines are taken in: they join the ones known.
  const stop = !m.reset && stoppedNow(c.lines, m.lines);
  takeLines(c, m, earlierLines(tab, c.session));
  if (tab.startedFrom) c.lines = ownChat(tab.startedFrom, c.session, c.lines);
  c.answered = true;
  if (c.lines.length) c.known = c.session;
  if (stop) stopped(tab);
  render(tab);
});

/**
 * The session file says the turn was stopped: the agent no longer works. Its progress report goes too, which Claude Code
 * doesn't always clear when stopped, or its spinner would turn on.
 * @param {Tab} tab
 */
function stopped(tab) {
  const agent = chatAgent(tab);
  if (agent?.state !== AGENT_STATE.working) return;
  agent.state = AGENT_STATE.idle;
  tab.progress = null;
  if (!tab.virtual) agentChanged(tab); // a paired computer's: its news is that computer's
}

// The agent started, changed session (a /clear, a resume), changed state or left: the view follows.
on(EVENTS.agent, apply);
// The same of a paired computer's agent, as that computer says.
on(EVENTS.chatAgent, apply);
on(EVENTS.terminalOpened, apply);
on(EVENTS.arrived, showArrived);
on(EVENTS.chatDrawn, showAwaited);
// Its workers changed (js/workers.js): their cards follow.
on(EVENTS.workers, tab => { if (tab.compact?.el) render(tab); });
// The lines of the agents before came: they go over the ones there.
on(EVENTS.chatEarlier, tab => {
  const c = tab.compact;
  if (!c?.el) return;
  c.lines = [...earlierLines(tab, c.session), ...c.lines.filter((/** @type {CompactLine} */ line) => !isEarlier(line))].slice(-COMPACT_LIMIT.maxLines);
  render(tab);
});
// Its work goes to another agent: the box says so, and the chat goes over to that one's session once it has it.
on(EVENTS.handOver, tab => { if (tab.compact?.el) apply(tab); });
// A prompt it sent to a new agent, or that agent, changed (js/sentprompts.js).
on(EVENTS.sentPrompts, tab => { if (tab.compact?.el) render(tab); });
on(EVENTS.settings, () => {
  for (const tab of state.tabs.values()) {
    const c = tab.compact;
    if (c?.el) {
      sizeText(c.el);
      refitInput(c.el);
      render(tab); // in the style picked
    }
  }
});
// Their workspace shows, or they moved to one that does: the views that waited are drawn, before the next frame shows.
on(EVENTS.layerShown, () => { for (const tab of state.tabs.values()) if (tab.compact?.waits) render(tab); });
// Tiles or Focus: a new chat's prompt box asks in other words.
// Where the next prompt goes follows the repository's branch and changes.
on(EVENTS.workspaces, () => {
  for (const tab of state.tabs.values()) {
    const { el, fresh } = tab.compact ?? {};
    if (!el) continue;
    if (fresh || picksAway(tab)) updateComposer(tab, el);
    else if (!el.hidden) showWorksIn(tab, el, hasPrompt(tab));
  }
});
// A question asked, answered or put away: the Chats show it.
watchQuestions(() => { for (const tab of state.tabs.values()) if (tab.compact?.el) render(tab); });
// Termilly saw the agent's program start or stop (a session restored at start: Codex reports nothing before its first
// prompt), so the view comes or goes with it.
on(EVENTS.tab, tab => {
  if (tab.compact) noteRunning(tab);
  if (tab.view && isCompact(tab) !== tab.view.el.classList.contains(SHOWN_CLASS)) apply(tab);
});
on(EVENTS.tabClosed, tab => {
  tab.compact?.mentions?.close();
  tab.compact?.writes?.dispose();
  tab.compact?.resizes?.dispose();
  tab.compact?.keys?.dispose();
  clearTimeout(tab.compact?.counting);
  clearTimeout(tab.compact?.copilotPaging);
  clearTimeout(tab.compact?.takeLater); // a closed terminal gets no words moved out of it
  if (tab.compact?.session) followSession(tab, null);
});
