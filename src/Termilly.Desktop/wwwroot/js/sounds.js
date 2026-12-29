// @ts-check
// Notification sounds (Settings › Notifications › Sounds): a short ping when an agent needs you, stops with an error or
// finishes, and when quitting asks first because something still runs. An agent's sound plays always, or only while its
// terminal, its workspace or Termilly isn't in focus (the setting Play sounds, as for the notification center). The
// sounds are wwwroot/sounds/ping-1.mp3 to ping-5.mp3, chosen per event, or none. On the default output the page plays
// them; on another one the host does (Features/Sounds.cs), as the browser engine can't name the outputs.

import { state, on, isInView, EVENTS } from './store.js';
import { AGENT_STATE, SETTING_VALUES } from './constants.js';
import { statusOf } from './inboxhistory.js';
import { staysOut } from './inboxskip.js';
import { inFocus } from './focusnow.js';
import { allowsEverything } from './allows.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';

const { sound, soundWhen } = SETTING_VALUES;
const FOLDER = 'sounds/';
const EXTENSION = '.mp3';
const PERCENT = 100;
/** Agents restored at start report their state at once: those aren't news, so the first moments stay quiet. */
const QUIET_AT_START_MS = 5000;
const startedAt = Date.now();

/**
 * Which sound setting (notifications.*) each agent state plays.
 * @type {Record<string, 'soundNeedsInput' | 'soundError' | 'soundDone'>}
 */
const FOR_STATE = {
  [AGENT_STATE.needsInput]: 'soundNeedsInput',
  [AGENT_STATE.attention]: 'soundNeedsInput',
  [AGENT_STATE.error]: 'soundError',
  [AGENT_STATE.done]: 'soundDone',
};

/** @type {Map<string, HTMLAudioElement>} one player per sound, made when it first plays */
const players = new Map();
/** @type {WeakMap<Tab, string>} each terminal's last agent news that played, so it plays once */
const played = new WeakMap();

/**
 * Plays a sound at the volume Settings give; none (or nothing) is silence.
 * @param {string | null | undefined} name ping-1…ping-5
 */
export function playSound(name) {
  if (!name || name === sound.none) return;
  const { soundVolume: volume, soundDevice: device } = state.settings.notifications;
  if (device) return send(PAGE.soundPlay, { name, volume, device });
  let audio = players.get(name);
  if (!audio) {
    audio = new Audio(`${FOLDER}${name}${EXTENSION}`);
    players.set(name, audio);
  }
  audio.volume = volume / PERCENT;
  audio.currentTime = 0;
  audio.play().catch(() => {}); // the system has no audio device, or it's busy: a missed ping is no error
}

/** The sound for quitting when Termilly asks first (quit.js). */
export const playQuitSound = () => playSound(state.settings.notifications.soundQuit);

/**
 * Whether a terminal's agent sound stays quiet now, by Play sounds. The workspace choice is how sounds went before the
 * setting (isInView: a hidden terminal, or one in an unfocused window of its own, still pings), so it stays exactly so.
 * One that allows everything never plays: the user left it to work alone.
 * A terminal's own Always send notifications is for the notification center: sounds go by their own setting.
 * @param {Tab} tab
 */
function staysQuiet(tab) {
  if (allowsEverything(tab)) return true;
  const when = state.settings.notifications.soundWhen;
  return when === soundWhen.default ? isInView(tab) : staysOut(when, inFocus(tab), false);
}

/** Plays what a terminal's agent says now, once. @param {Tab} tab */
function playNews(tab) {
  const agent = tab.agent;
  // A team member's finished turn is its team's business: no sound, as no notification.
  if (!agent || agent.newsHeld) return;
  const setting = statusOf(agent.state, !!tab.team) !== null ? FOR_STATE[agent.state] : undefined;
  if (!setting || staysQuiet(tab) || Date.now() - startedAt < QUIET_AT_START_MS) return;
  const news = `${agent.state}@${agent.at}`;
  if (played.get(tab) === news) return;
  played.set(tab, news);
  playSound(state.settings.notifications[setting]);
}
on(EVENTS.agent, playNews);
on(EVENTS.news, playNews);
