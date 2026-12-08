// @ts-check
// What an agent team needs from you, told the way agents' news is: a desktop notification while Termilly isn't in front,
// and the phones (Features/Phone.cs decides whether you're away). Answered anywhere, both go; a click opens that run's
// page.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { on, state as app, getSetting, EVENTS } from './store.js';
import { windowInFront } from './windowshown.js';
import { showToast } from './toasts.js';
import { AGENT_STATE } from './constants.js';
import { playSound } from './sounds.js';
import { teamAlertOf, teamAskKey } from './teamevents.js';
import { teams, isAnswered } from './teamstate.js';
import { openRun, showsRun } from './teampage.js';
import { alertAgain } from './notify.js';
import { inboxShown } from './inboxpanel.js';
import { noticeUnlessBalloon, balloonAgain } from './inboxalert.js';

/** What a team's alert is called among the host's notifications: "team:" then the run and the item. */
const PREFIX = 'team:';
/** The sound a finished run plays: the one for agents that finish. */
const FINISHED_SOUND = 'notifications.soundDone';
/** Alerts out now, by their id. @type {Set<string>} */
const out = new Set();

/** @param {string} run @param {string} item */
const alertId = (run, item) => `${PREFIX}${run}:${item}`;

onHost(HOST.teamNeedsYou, m => {
  const id = alertId(m.run, m.item.id);
  const { title, state, setting } = teamAlertOf(m.item.kind, m.runName);
  const body = m.item.text;
  if (m.again) balloonAgain(teamAskKey(m.run, m.item.id));
  // A finished run is told as a finished agent is: by its setting, with its sound.
  if (setting && !getSetting(setting)) return;
  out.add(id);
  // Told again: you didn't see it where it was, so it goes everywhere, whatever is in front.
  const inFront = !m.again && windowInFront();
  send(PAGE.phoneAlert, { id, state, title, body, inFront, again: m.again });
  if (state === AGENT_STATE.done) playSound(getSetting(FINISHED_SOUND));
  // Away, a desktop notification; in front, a notice, unless it's on screen already: the run's page shows its chip, the
  // notification center its card, Minimal its balloon.
  if (!inFront) send(PAGE.notify, { id, title, body });
  else if (!showsRun(m.run) && !inboxShown()) noticeUnlessBalloon(m.run, m.item, () => showToast({ text: `${title}. ${body}` }));
});

// A member's permission prompt nobody answered.
onHost(HOST.teamStillAsks, m => {
  const tab = app.tabs.get(m.pane);
  if (tab) alertAgain(tab);
});

// Answered (here, in the notification center, on the phone): its alert goes everywhere.
on(EVENTS.teams, () => {
  const open = new Set(teams.runs.flatMap(r => r.inbox.filter(i => i.forYou && !isAnswered(i)).map(i => alertId(r.id, i.id))));
  for (const id of [...out].filter(i => !open.has(i))) {
    out.delete(id);
    send(PAGE.phoneWithdraw, { id });
    send(PAGE.notifyWithdraw, { id });
  }
});

onHost(HOST.focusTerminal, m => {
  if (!m.id.startsWith(PREFIX)) return;
  const run = m.id.slice(PREFIX.length).split(':')[0];
  if (run) openRun(run);
});
