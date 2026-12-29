// @ts-check
// The links of the items in the user's own groups (js/owngroups.js): what an address given by an agent or typed by the
// user leads to, whether it still does, and going there. An address that leads nowhere is refused with the reason, so a
// row never starts out broken.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, emit, tabTitle, wsById, isRemote, activeWs, EVENTS } from './store.js';
import { resolveIn, WEB_PAGE } from './changes.js';
import { opensInNotepad } from './fileicons.js';
import { agentSessionOf } from './agentsession.js';
import { chatTabOf } from './inboxchat.js';
import { showPage } from './notepad.js';
import { MINUTE_MS } from './util.js';
import { LINK } from './owngrouprules.js';

/** @typedef {import('./owngrouprules.js').OwnLink} OwnLink */
/** @typedef {import('./inbox.js').Note} Note */

const WEB = /^https?:\/\//i;
/** Notepad pages and terminals are named with a word before them; without one a path comes first. */
const NAMED = /^(notepad|terminal):\s*(.*)$/i;
const NOTEPAD = 'notepad';
/** The terminal that asks. */
const THIS = 'this';
const FILE_URL = /^file:\/\/(?:localhost)?/i;
/** A drive after a file address's first slash (file:///D:/x). */
const DRIVE = /^\/(?=[a-z]:)/i;
/** Where a whole path is looked for: from no terminal and no folder. */
const ANYWHERE = Object.freeze({ id: '', cwd: null, wsCwd: null, remote: false });

/** What a link that leads nowhere any more says. */
export const GONE = Object.freeze({ path: 'Not found', page: 'Deleted', terminal: 'Closed' });

/** A file address as a path; anything else as it is. @param {string} text */
function pathIn(text) {
  if (!FILE_URL.test(text)) return text;
  const path = text.replace(FILE_URL, '').replace(DRIVE, '');
  try {
    return decodeURIComponent(path);
  } catch (e) {
    // A lone % in a name: it was never encoded.
    if (e instanceof URIError) return path;
    throw e;
  }
}

/**
 * The one with this id, else with this name in any case; more than one by that name is an error that asks for the id.
 * @template {{ id: string }} T
 * @param {T[]} all @param {string} asked @param {(one: T) => string} nameOf
 */
function named(all, asked, nameOf) {
  const byName = all.filter(one => nameOf(one).toLowerCase() === asked.toLowerCase());
  const found = all.find(one => one.id === asked) ?? byName[0];
  if (found && found.id !== asked && byName.length > 1) throw new Error(`“${asked}” names more than one: give its id.`);
  return found ?? null;
}

/** @param {Tab} tab @returns {OwnLink} */
export const terminalLink = tab => ({ kind: LINK.terminal, to: tab.id, name: tabTitle(tab), profile: tab.profile,
  // An agent on a server can't come back in a new terminal here (js/inboxchat.js).
  chat: isRemote(tab) || tab.agent?.remote || tab.virtual ? null : agentSessionOf(tab) });

/** @param {string} asked @returns {OwnLink | null} */
function pageLink(asked) {
  const page = named(state.notepad.pages, asked, p => p.name);
  return page && { kind: LINK.page, to: page.id, name: page.name };
}

/** @param {string} asked @param {Tab | null} from @returns {OwnLink | null} */
function tabLink(asked, from) {
  const tab = from && asked.toLowerCase() === THIS ? from : named([...state.tabs.values()], asked, tabTitle);
  return tab && terminalLink(tab);
}

/** A file or folder that's there. @param {string} text @param {Tab | null} from @returns {Promise<OwnLink | null>} */
async function pathLink(text, from) {
  const ws = from ? wsById(from.wsId) : activeWs();
  const place = from ? { id: from.id, cwd: from.agent?.folder ?? from.cwd ?? null, wsCwd: ws?.cwd ?? null, remote: isRemote(from) } : { ...ANYWHERE, wsCwd: ws?.cwd ?? null };
  const { path } = await resolveIn(place, pathIn(text));
  // Asked again as a whole path: a terminal also knows the files it changed, which may be gone.
  const there = path ? await resolveIn(ANYWHERE, path) : null;
  return there?.path ? { kind: there.folder ? LINK.folder : LINK.file, to: there.path } : null;
}

/**
 * What an address leads to: a web address, "notepad:" or "terminal:" with a name or an id, a path, or one of those names
 * alone. Throws with the reason when it leads nowhere.
 * @param {string} given
 * @param {Tab | null} [from] the terminal that asks, from whose folder paths are found; none: the user
 * @returns {Promise<OwnLink>}
 */
export async function findLink(given, from = null) {
  const text = given.trim();
  if (WEB.test(text)) {
    if (URL.canParse(text)) return { kind: LINK.web, to: text };
    throw new Error(`“${text}” isn’t a web address.`);
  }
  const [, kind, asked] = NAMED.exec(text) ?? [];
  const link = kind ? (kind.toLowerCase() === NOTEPAD ? pageLink(asked) : tabLink(asked, from))
    : (text && await pathLink(text, from)) || tabLink(text, from) || pageLink(text);
  if (link) return link;
  throw new Error(`“${text}” leads nowhere. Give a whole web address, a path, notepad: or terminal: with its name.`);
}

/** The files and folders asked about, when, and whether each was gone. @type {Map<string, { at: number, gone: boolean }>} */
const looked = new Map();

/** Whether a file or folder is gone, as last seen: looked at again a minute later, while its row shows. @param {string} path */
function isPathGone(path) {
  const last = looked.get(path);
  if (last && Date.now() - last.at < MINUTE_MS) return last.gone;
  const now = { at: Date.now(), gone: last?.gone ?? false };
  looked.set(path, now);
  resolveIn(ANYWHERE, path).then(reply => {
    if (now.gone === !reply.path) return;
    now.gone = !reply.path;
    emit(EVENTS.sidebar);
  });
  return now.gone;
}

/** A terminal's link as the notification center's Open chat takes it (js/inboxchat.js). @param {OwnLink} link */
const asNote = ({ to, name, chat, profile }) => /** @type {Note} */ (/** @type {unknown} */ ({ key: to, tabId: to, wsId: null, name: name ?? '', profile: profile ?? null, chat }));

/** The open terminal a link leads to, or null. @param {OwnLink} link */
export const terminalOf = link => chatTabOf(asNote(link), state.tabs.values());

/**
 * What a link says when what it leads to isn't there any more; null while it is. A web page can't be known.
 * @param {OwnLink} link
 */
export function goneLabel(link) {
  switch (link.kind) {
    case LINK.file: case LINK.folder: return isPathGone(link.to) ? GONE.path : null;
    case LINK.page: return state.notepad.pages.some(p => p.id === link.to) ? null : GONE.page;
    case LINK.terminal: return terminalOf(link) ? null : GONE.terminal;
    default: return null;
  }
}

/** The name a link goes by now: a page or a terminal may have been renamed. @param {OwnLink} link @returns {OwnLink} */
export function withNameNow(link) {
  const tab = link.kind === LINK.terminal ? terminalOf(link) : null;
  const name = tab ? tabTitle(tab) : link.kind === LINK.page ? state.notepad.pages.find(p => p.id === link.to)?.name : undefined;
  return name ? { ...link, name } : link;
}

/** A text file opens in Notepad, a web page in the browser, another file is shown in the file manager: an agent named it, so it isn't started. @param {string} path */
function openFile(path) {
  const instead = () => send(PAGE.openPath, { path });
  if (WEB_PAGE.test(path)) send(PAGE.openPage, { path });
  else if (opensInNotepad(path.split(/[\\/]/).at(-1) ?? '')) emit(EVENTS.openFilePage, { path, instead });
  else instead();
}

/** Goes where a link leads; a closed terminal's conversation opens again. @param {OwnLink} link */
export function openLink(link) {
  switch (link.kind) {
    case LINK.web: return send(PAGE.openUrl, { url: link.to });
    case LINK.file: return openFile(link.to);
    case LINK.folder: return send(PAGE.openPath, { path: link.to });
    case LINK.page: return goneLabel(link) ? undefined : showPage(link.to);
    default: return emit(EVENTS.openChat, asNote(link));
  }
}
