// @ts-check
// Termilly on a phone (Features/Phone.cs, phone/app.js, docs/phone.md): what the phones show, sent to the host
// whenever a terminal or agent changes (the host passes it to each phone that has the app open), and a phone's
// answer to an agent: Approve, Approve and don't ask again, Allow all from now on, Reject, or a reply in its own words.
// The terminal is checked to still be waiting before anything is typed.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { listActivityOf } from './listactivity.js';
import { state, on, emit, wsById, tabTitle, profileOf, runningAgent, markSeen, isSsh, BADGES, EVENTS } from './store.js';
import { entryDetail, notesForPhone } from './inbox.js';
import { questionsForPhone, answerQuestion, clearQuestions } from './questions.js';
import { AGENT_STATE } from './constants.js';
import { answerAgent, awaitsPermission, alwaysKey, NOT_ANSWERED } from './agentanswer.js';
import { offersAllowAll } from './allowallbutton.js';
import { memberOffersAllowAll, allowRunFromMember } from './teamallow.js';
import { debounce } from './util.js';
import { isProduction } from './environments.js';
import { screenOf } from './termscreen.js';
import { agentInput } from './terminals.js';
import { placeholders } from './snippets.js';
import { repoAt, repoSnippets } from './reposnippets.js';
import { clipsForPhone } from './clipboard.js';
import { allThemes, THEME_BASE, themeId, onSystemThemeChange } from './themes.js';
import { termTheme } from './terminals.js';
import { placesForPhone } from './phonemanage.js';
import { listForPhone, tagsForPhone } from './phonetodo.js';
import { schedulesForPhone } from './phoneschedules.js';
import { terminalList, workspaceList } from './todo.js';
import { hasFiles, shellFolderOf, placeOf } from './filepaths.js';
import { hasPrompts } from './myprompts.js';
import { chatForComputers } from './phonechat.js';
import { platform } from './host.js';
import { agentKind } from './agentkinds.js';
import { resumingText } from './resuming.js';
import { badgeMarkHtml, BADGE_SIZE } from './ui.js';
import { thisKind } from './machines.js';

/** How long changes settle before the phones hear of them. */
const SEND_AFTER_MS = 300;
/** What a waiting terminal waits for, as the phone shows it. */
const WAITING = Object.freeze({ permission: 'permission', question: 'question', attention: 'attention', error: 'error' });
/**
 * A badge's text for an icon without a picture (badgeicons.js).
 * @param {string} icon
 */
const badgeOf = icon => /** @type {Record<string, string>} */ (BADGES)[icon] ?? '>_';

/**
 * What a terminal waits for, or null.
 * @param {Tab} tab
 */
export function waitingFor(tab) {
  const a = tab.agent;
  if (!a) return null;
  const kind = awaitsPermission(tab) ? WAITING.permission
    : a.state === AGENT_STATE.needsInput ? WAITING.question
    : a.state === AGENT_STATE.attention ? WAITING.attention
    : a.state === AGENT_STATE.error ? WAITING.error : null;
  return kind && { kind, tool: a.tool ?? null, target: a.target ?? null, text: entryDetail(tab), at: a.at,
    always: kind === WAITING.permission && !!alwaysKey(tab), allowAll: offersAllowAll(tab) || memberOffersAllowAll(tab) };
}

/** The phone's "Allow all from now on" (Features/Phone.cs Choices): the terminal's flag, not a key. */
const ALLOW_ALL = 'allowAll';

/**
 * A phone's answer to an agent. "Allow all from now on" turns the terminal's flag on, as its button on the PC does
 * (js/alloweverything.js), which answers the prompt Yes now; the rest are typed (js/agentanswer.js). A team member's
 * turns on its whole run without the PC's question, which nobody at the phone would see: the button says what it does.
 * @param {{ pane?: string, choice?: string, text?: string }} args
 */
async function answerFromPhone(args) {
  if (args.choice !== ALLOW_ALL) return answerAgent(args);
  const tab = state.tabs.get(args.pane ?? '');
  if (!tab || tab.exited) throw new Error(NOT_ANSWERED.gone);
  if (memberOffersAllowAll(tab)) await allowRunFromMember(tab, { ask: false });
  else if (offersAllowAll(tab)) emit(EVENTS.allowAll, tab);
  else throw new Error(NOT_ANSWERED.noLongerAsks);
  return { answered: ALLOW_ALL };
}

/** @param {Tab} tab */
function terminalOf(tab) {
  const profile = profileOf(tab);
  const agent = runningAgent(tab);
  const icon = agent ? agentKind(agent).icon : profile?.icon ?? '';
  const activity = listActivityOf(tab);
  return {
    id: tab.id, ws: tab.wsId, title: tabTitle(tab), icon, note: tab.note ?? null, todo: listForPhone(terminalList(tab)),
    // A phone or another computer gives it its size: who (another computer showing it draws it the same).
    sizedBy: tab.sizedBy ?? null,
    badge: badgeOf(icon),
    // Its icon's picture, drawn as the PC draws it.
    mark: badgeMarkHtml(icon, BADGE_SIZE.large) || null,
    // Another Termilly computer showing it may open its Prompt history (Settings › Remote › Prompt history).
    prompts: !!state.settings.phone?.sharePrompts && hasPrompts(tab),
    // And its agent's Chat view.
    chat: chatForComputers(tab),
    agent: tab.agent?.state ?? null,
    activity: activity?.kind ?? (tab.exited ? 'exited' : null),
    percent: activity?.percent ?? null,
    hint: activity?.title ?? null,
    line: tab.resuming ? resumingText(tab) : tab.agent?.line ?? activity?.title ?? null,
    waiting: waitingFor(tab),
    production: isProduction(tab),
    // Its agent's session is resuming on the PC (js/resuming.js): the phone waits before opening it. A new agent
    // starting doesn't stop it: nothing typed there can spoil a command.
    resuming: !!tab.resuming && !tab.resuming.fresh,
    // The terminal's size: the phone starts at it, then asks for its own (Features/Phone.cs, phone:size).
    cols: tab.view?.term?.cols ?? null, rows: tab.view?.term?.rows ?? null,
    // Where its files are, for another Termilly computer's Copy to (only while others may type here).
    files: state.settings.phone?.allowTyping && hasFiles(tab)
      ? { ssh: isSsh(tab), place: isSsh(tab) ? placeOf(tab) : null, cwd: shellFolderOf(tab) } : null,
  };
}

/**
 * A snippet as the phone runs it (its key bar's snip): the workspace it's for (null: every one), and its placeholders.
 * @param {SnippetSetting} s
 * @param {string | null} ws
 */
const phoneSnippet = (s, ws) => ({ ws, name: s.name, description: s.description ?? '', command: s.command, enter: s.enter !== false, fields: placeholders(s.command) });

/** The snippets, for typing them from a phone: this computer's, then those of each workspace's repository. */
const snippetsForPhone = () => [
  ...(state.settings.commands.snippets ?? []).map(s => phoneSnippet(s, null)),
  ...state.workspaces.flatMap(w => repoSnippets(repoAt(w.cwd)).map(s => phoneSnippet(s, w.id))),
];

/**
 * The desktop's themes as a phone draws itself with them (phone/theme.js): its few colours, and the terminal's.
 * @param {import('./themes.js').Theme} t
 */
const phoneTheme = t => ({
  id: t.id, name: t.name, light: t.base === THEME_BASE.light, terminal: t.terminal,
  ui: { bg: t.window.background, raised: t.preview.side, line: t.preview.line, text: t.window.text, muted: t.preview.text, accent: t.window.accent },
});

/** What the phones show: this PC's workspaces, in order, their terminals, and whether a phone may type into them. */
function snapshot() {
  const typing = !!state.settings.phone?.allowTyping;
  const opening = !!state.settings.phone?.allowOpening;
  return {
    typing,
    // What it allows from elsewhere. Sent with every change, Settings' too, so a device connected now follows at once.
    opening, closing: !!state.settings.phone?.allowClosing,
    // Which system it runs on: another computer's Copy to draws its folders from drives (Windows) or from /.
    os: platform,
    // Its kind (laptop, desktop, server): the icon another computer's sidebar shows it with (js/machines.js).
    device: thisKind(),
    snippets: typing ? snippetsForPhone() : [],
    // Clipboard's text clips to paste (their first lines; the PC pastes the whole one): Settings › Phone.
    clips: typing && state.settings.phone?.clips !== false ? clipsForPhone() : [],
    notes: notesForPhone(),
    // Agents' questions (js/questions.js), answered on the phone too.
    questions: questionsForPhone(),
    // To do's tags to pick from; each terminal and workspace has its own list.
    tags: tagsForPhone(),
    // Schedules and their last runs; a report is read when it's opened.
    schedules: schedulesForPhone(),
    // Its themes, the one it shows now and its terminals' colours then (a theme plugin's, if one is chosen).
    themes: allThemes().map(phoneTheme), pcTheme: themeId(), pcTerminal: termTheme(),
    workspaces: state.workspaces.map(w => ({ id: w.id, name: w.name, color: w.color, cwd: w.cwd ?? null, note: w.note ?? null, todo: listForPhone(workspaceList(w)) })),
    // What a phone may open a terminal on, and where it opens by default (only while it may type: js/phonemanage.js).
    places: opening ? placesForPhone(badgeOf) : [], activeWs: state.activeId,
    terminals: [...state.tabs.values()].filter(t => t.wsId && wsById(t.wsId) && !t.virtual).map(terminalOf),
  };
}

const publish = debounce(() => {
  if (state.settings.phone?.enabled) send(PAGE.phoneState, { state: snapshot() });
}, SEND_AFTER_MS);

for (const event of [EVENTS.agent, EVENTS.handOver, EVENTS.tab, EVENTS.tabClosed, EVENTS.workspaces, EVENTS.machines, EVENTS.settings, EVENTS.profiles, EVENTS.clips, EVENTS.inbox, EVENTS.todo, EVENTS.schedules]) on(event, publish);
// The host may uncover a setup screen without an agent report.
on(EVENTS.chatDrawn, tab => { if (tab?.handing) publish(); });
// Windows switched light and dark: the "system" theme is the other one now.
onSystemThemeChange(publish);
// A terminal resized on the PC: the phones draw it at its new size.
on(EVENTS.terminalOpened, tab => tab.view?.term?.onResize(() => publish()));

// A phone shows a terminal: it takes the phone's size, so it fills the phone and what it prints fits it, drawn here in
// a phone with that phone's name and address under it (another Termilly computer: plainly, "Open remotely on" its name, with
// Take back); it gets its pane's size back when no phone shows it. The phone keeps its full height when the phone's
// keyboard takes rows away: its tallest size while it shows the terminal. (Another computer has no keyboard to come
// and go: its rows are its rows.)
onHost(HOST.phoneSize, m => {
  const tab = state.tabs.get(m.id);
  const view = tab?.view;
  if (!tab || !view?.term) return;
  const before = tab.phoneSize;
  // The phone's keyboard came or went: the same columns, rows no more than its tallest. The phone keeps its size and
  // font; only its rows change (fitting again drew it at Settings' font for a frame, and the pane's scrollbar blinked).
  if (!m.computer && before && m.cols === before.cols && m.rows && m.rows <= (before.tallest ?? 0)) {
    tab.phoneSize = { ...before, rows: m.rows };
    if (view.term.rows !== m.rows) view.term.resize(m.cols, m.rows);
    return;
  }
  const label = m.computer ? `Open remotely on ${m.name ?? 'another computer'}` : [m.name ?? 'A phone', m.address].filter(Boolean).join(' · ');
  showAtSize(tab, m.cols && m.rows ? { cols: m.cols, rows: m.rows } : null, { label, computer: !!m.computer, takeBack: !!m.computer });
});

/** The label in a terminal's corner (or under its phone): who has it open, whose size it has, and Take back. */
const WHO_CLASS = 'size-who';
/** The label offering Fit here: shown only while the terminal is drawn shrunk (app.css). */
const FIT_OFFER_CLASS = 'fit-offer';

/**
 * The label: who gives the terminal its size (with Take back when it's another computer), else who has it open.
 * @param {Tab} tab
 */
function drawWho(tab) {
  const body = tab.view?.body;
  if (!body) return;
  body.querySelector(`:scope > .${WHO_CLASS}`)?.remove();
  const offer = tab.phoneSize ? tab.fitHere : null;
  const text = offer ? offer.text : tab.phoneSize ? tab.sizedBy?.label : tab.viewers?.length ? `Open remotely on ${tab.viewers.join(', ')}` : '';
  if (!text && !tab.takeBack) return;
  const label = document.createElement('div');
  label.className = offer ? `${WHO_CLASS} ${FIT_OFFER_CLASS}` : WHO_CLASS;
  label.textContent = text ?? '';
  if (offer) {
    const button = document.createElement('button');
    button.textContent = 'Fit here';
    button.title = 'The remote terminal takes this pane’s size';
    button.addEventListener('click', offer.run);
    label.append(button);
  }
  if (tab.takeBack) {
    const button = document.createElement('button');
    button.textContent = 'Take back';
    button.title = 'Back to this local terminal’s own size. The remote terminal on that computer pauses until it resumes.';
    button.addEventListener('click', () => send(PAGE.phoneTakeBack, { id: tab.id }));
    label.append(button);
  }
  body.append(label);
}

// Who has a terminal open changed: its label says so.
onHost(HOST.phoneViewers, m => {
  const tab = state.tabs.get(m.id);
  if (!tab) return;
  tab.viewers = m.names;
  drawWho(tab);
});

/**
 * Draws a terminal at a size not its pane's (a phone's or another computer's), fitted into its pane with a label under
 * it (and Take back, which gives the terminal its own size again); no size gives it its pane's size again. A remote
 * terminal drawn at its computer's size offers Fit here while that size shows shrunk (fitHere).
 * @param {Tab} tab
 * @param {{ cols: number, rows: number } | null} size
 * @param {{ label: string, computer: boolean, takeBack?: boolean, fitHere?: FitHere }} [who]
 */
export function showAtSize(tab, size, who) {
  const view = tab.view;
  if (!view?.term) return;
  const before = tab.phoneSize;
  tab.phoneSize = size
    ? { cols: size.cols, rows: size.rows, tallest: !who?.computer && before?.cols === size.cols ? Math.max(before.tallest ?? 0, size.rows) : size.rows }
    : null;
  // Who it is, for the other computers showing this terminal: they draw it as it's drawn here (js/remotepc.js).
  tab.sizedBy = tab.phoneSize ? { label: who?.label ?? '', computer: !!who?.computer } : null;
  tab.takeBack = !!tab.phoneSize && !!who?.takeBack;
  tab.fitHere = (tab.phoneSize && who?.fitHere) || null;
  view.body.classList.toggle('phone-sized', !!tab.phoneSize);
  if (!tab.phoneSize) {
    view.body.classList.remove(SHRUNK);
    for (const name of [SCROLL_X, SCROLL_Y]) view.body.style.removeProperty(name); // it no longer scrolls
  }
  view.body.classList.toggle(BY_COMPUTER, !!tab.phoneSize && !!who?.computer);
  drawWho(tab);
  if (tab.phoneSize) {
    view.term.resize(tab.phoneSize.cols, tab.phoneSize.rows);
    phoneTabs.set(view.body, tab);
    // Its outer size: a scrollbar coming or going (its font changing) isn't the pane resizing, or it would loop.
    resized.observe(view.body, { box: 'border-box' });
    followScroll(view.body);
    requestAnimationFrame(() => fitPhone(tab)); // once the new size is drawn
  } else {
    resized.unobserve(view.body);
    if (view.term.element) view.term.element.style.minHeight = '';
    view.term.options.fontSize = state.settings.terminal.fontSize;
    view.fit?.fit();
  }
}

/** Room in a phone-sized pane for its padding and the phone's name under the phone (app.css). */
const PHONE_ROOM = Object.freeze({ width: 40, height: 84 });
/** Another computer's size needs no room: no phone around it, and its label floats over its corner (app.css). */
const NO_ROOM = Object.freeze({ width: 0, height: 0 });
/** The pane's class while another computer's size is drawn in it. */
const BY_COMPUTER = 'by-computer';
/** Where xterm draws the characters: its size is the grid's. */
const TERM_SCREEN = '.xterm-screen';
/** The smallest font a phone's terminal gets here: it shows what the phone shows, smaller than one would type in. */
const PHONE_MIN_FONT = 4;
/**
 * The smallest font another computer's size gets here: still readable. A terminal that is wider there than this pane
 * is drawn at it and the pane scrolls, rather than shrinking to dots.
 */
const COMPUTER_MIN_FONT = 9;
/** How much smaller the font gets each time it still doesn't fit (cells round up at small sizes). */
const FONT_STEP = 0.5;
/** The pane's class while its terminal is drawn smaller than Settings' font, or doesn't fit even so. */
const SHRUNK = 'shrunk';
/** @type {WeakMap<Element, Tab>} */
const phoneTabs = new WeakMap();
const resized = new ResizeObserver(entries => {
  for (const e of entries) {
    const tab = phoneTabs.get(e.target);
    if (tab?.phoneSize) fitPhone(tab);
  }
});

/**
 * The frame around a phone's terminal (app.css): its padding and border.
 * @param {HTMLElement} element
 */
function phoneFrame(element) {
  const s = getComputedStyle(element), px = (/** @type {string[]} */ ...names) => names.reduce((n, k) => n + parseFloat(s.getPropertyValue(k)), 0);
  return { width: px('padding-left', 'padding-right', 'border-left-width', 'border-right-width'), height: px('padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width') };
}

/**
 * A terminal a phone shows, in its phone, fits its pane: its font gets smaller as needed (never bigger than Settings'),
 * as it keeps the phone's columns and rows. The phone is as tall as its tallest rows, so the keyboard doesn't shrink it.
 * @param {Tab} tab
 */
function fitPhone(tab) {
  const view = tab.view, term = view?.term, screen = term?.element?.querySelector(TERM_SCREEN);
  // Given its own size back since this was queued (Take back): its font and fit are its pane's again.
  if (!tab.phoneSize || !view || !term?.element || !screen) return;
  const full = state.settings.terminal.fontSize;
  if (term.options.fontSize !== full) {
    term.options.fontSize = full;
    requestAnimationFrame(() => fitPhone(tab)); // measured at Settings' font, once drawn
    return;
  }
  const scale = Math.min(1, ...overSize(tab, screen));
  if (scale < 1) term.options.fontSize = Math.max(minFontOf(tab), Math.floor(full * scale / FONT_STEP) * FONT_STEP);
  requestAnimationFrame(() => fitSmaller(tab)); // at the new font, once drawn
}

/** The smallest font its size gets here: a phone's shows all of it, another computer's stays readable. @param {Tab} tab */
const minFontOf = tab => Math.min(state.settings.terminal.fontSize,
  tab.view?.body.classList.contains(BY_COMPUTER) ? COMPUTER_MIN_FONT : PHONE_MIN_FONT);

/** Panes whose scrolling the labels and covers over them follow. */
/** @type {WeakSet<Element>} */
const scrollFollowed = new WeakSet();

/**
 * A pane scrolled across another computer's size: its label and covers stay where they are in view (app.css moves
 * them by how far it's scrolled), so Fit here and Resume can't be scrolled away.
 * @param {HTMLElement} body
 */
function followScroll(body) {
  if (scrollFollowed.has(body)) return;
  scrollFollowed.add(body);
  body.addEventListener('scroll', () => {
    body.style.setProperty(SCROLL_X, `${body.scrollLeft}px`);
    body.style.setProperty(SCROLL_Y, `${body.scrollTop}px`);
  }, { passive: true });
}
/** How far a pane is scrolled, for app.css. */
const SCROLL_X = '--pane-scroll-x', SCROLL_Y = '--pane-scroll-y';

/**
 * How its terminal's drawn screen compares with the room in its pane, across and down: under 1 where it's too big.
 * @param {Tab} tab
 * @param {Element} screen
 * @returns {[number, number]}
 */
function overSize(tab, screen) {
  const view = /** @type {TabView} */ (tab.view), term = view.term;
  const inner = screen.getBoundingClientRect(), frame = phoneFrame(term.element);
  const room = view.body.classList.contains(BY_COMPUTER) ? NO_ROOM : PHONE_ROOM;
  const tall = inner.height * tallestOf(tab) / term.rows;
  return [(view.body.clientWidth - room.width - frame.width) / inner.width, (view.body.clientHeight - room.height - frame.height) / tall];
}

/**
 * Smaller again while it still doesn't fit at its new font (its cells round up at small sizes, so it can come out a
 * little wider than the scale said), down to its smallest; then whether it's drawn shrunk, for Fit here.
 * @param {Tab} tab
 */
function fitSmaller(tab) {
  const view = tab.view, term = view?.term, screen = term?.element?.querySelector(TERM_SCREEN);
  if (!tab.phoneSize || !view || !term || !screen) return;
  const fits = Math.min(...overSize(tab, screen)) >= 1;
  if (!fits && term.options.fontSize - FONT_STEP >= minFontOf(tab)) {
    term.options.fontSize -= FONT_STEP;
    requestAnimationFrame(() => fitSmaller(tab));
    return;
  }
  view.body.classList.toggle(SHRUNK, !fits || term.options.fontSize < state.settings.terminal.fontSize);
  holdHeight(tab);
}

/** @param {Tab} tab */
const tallestOf = tab => Math.max(tab.phoneSize?.tallest ?? 0, tab.view?.term?.rows ?? 1);

/**
 * The phone keeps its tallest height: rows the keyboard took stay as empty screen under the terminal.
 * @param {Tab} tab
 */
function holdHeight(tab) {
  const term = tab.view?.term, screen = term?.element?.querySelector(TERM_SCREEN);
  if (!tab.phoneSize || !term?.element || !screen) return;
  if (tab.view?.body.classList.contains(BY_COMPUTER)) { // only a phone keeps a height of its own
    term.element.style.minHeight = '';
    return;
  }
  const tall = screen.getBoundingClientRect().height * tallestOf(tab) / term.rows;
  term.element.style.minHeight = `${Math.ceil(tall + phoneFrame(term.element).height)}px`;
}

// A phone starts showing a terminal (already at its size): what it shows now, once what it printed is drawn.
onHost(HOST.phoneScreen, async m => {
  const term = state.tabs.get(m.args?.pane)?.view?.term;
  if (term) await new Promise(resolve => term.write('', resolve));
  send(PAGE.apiResult, { requestId: m.requestId, result: { data: term ? screenOf(term) : '' } });
});

// A key typed on a phone's terminal view: an answer to an agent counts as one typed here.
onHost(HOST.phoneTyped, m => {
  const tab = state.tabs.get(m.id);
  if (tab) agentInput(tab, m.data);
});

// A phone has the terminal on its screen: its news is seen there, so here too (unread, the Windows notification).
onHost(HOST.phoneSeen, m => {
  const tab = state.tabs.get(m.id);
  if (tab) markSeen(tab);
});

// A phone answers an agent's question, or puts it away (Phone/PhoneQuestions.cs).
onHost(HOST.phoneQuestion, m => {
  const { id, skip, ...reply } = m.args ?? {};
  try {
    if (skip) clearQuestions([String(id)]);
    else answerQuestion(String(id), reply);
    send(PAGE.apiResult, { requestId: m.requestId, result: { answered: id } });
  } catch (e) {
    send(PAGE.apiResult, { requestId: m.requestId, error: /** @type {Error} */ (e).message });
  }
});

onHost(HOST.phoneAnswer, async m => {
  try {
    send(PAGE.apiResult, { requestId: m.requestId, result: await answerFromPhone(m.args ?? {}) });
  } catch (e) {
    send(PAGE.apiResult, { requestId: m.requestId, error: /** @type {Error} */ (e).message });
  }
});
