// @ts-check
// Settings › Remote (Features/Phone.cs, Phone/PhoneServer.cs, docs/phone.md): remote access on or off, pairing another
// Termilly computer, setting up a phone (Termilly's certificate, then a pairing code), the paired devices, the phones'
// alerts and a test alert. Its settings stay in the phone group.

import { HOST, PAGE } from '../protocol.js';
import { onHost, send } from '../host.js';
import { escapeHtml, ICONS } from '../ui.js';
import { row, toggle, group, seg, OFF_LABEL } from './controls.js';
import { SETTING_VALUES } from '../constants.js';
import { getSetting } from '../store.js';
import { setSetting } from '../preferences.js';
import { SECTION, redrawIfShowing } from './page.js';
import { modal, confirmDialog } from '../dialogs.js';

const { phonePort } = SETTING_VALUES;

/** The QR codes: the size of their cells and their quiet margin, in cells of the qrcode library. */
const QR_CELL = 5;
const QR_MARGIN = 4;
/** A QR code's slot in the markup: its text in data-qr. */
const QR_SLOT = '[data-qr]';
/** The setting's key, and its field. */
const PORT = 'phone.port';
const PORT_FIELD = '[data-phone-port]';

/** The host's state of Termilly on a phone: running or not, its addresses, why it isn't, the paired phones. */
/** @type {import('../protocol.js').Host_phoneStatus} */
let status = { running: false, setupUrl: null, appUrl: null, error: null, devices: [], computer: null };
/** The pairing code shown, and what the test alert said. */
let code = '';
let tested = '';

/** The paired phones' window while it's open: its list, drawn again as phones pair and go. */
/** @type {HTMLElement | null} */
let phonesList = null;

const redraw = () => {
  // A port being typed stays: what's new shows once it's left.
  const typing = /** @type {HTMLElement | null} */ (document.activeElement);
  if (typing?.matches?.(PORT_FIELD)) typing.addEventListener('blur', redraw, { once: true });
  else redrawIfShowing(SECTION.phone);
  if (phonesList) phonesList.innerHTML = phonesHtml();
};

onHost(HOST.phoneStatus, m => {
  // The phone took the code (a phone paired again under its old name replaces its entry: the count can stay).
  if (m.devices.length > status.devices.length || m.devices.some(d => !status.devices.some(o => o.id === d.id))) code = '';
  status = m;
  redraw();
});

onHost(HOST.phonePairing, m => {
  code = m.code;
  redraw();
});

onHost(HOST.phoneTested, m => {
  tested = m.error ?? `Sent to ${m.sent === 1 ? 'one phone' : `${m.sent} phones`}.`;
  redraw();
});

const when = /** @param {number | undefined} ms */ ms => (ms ? new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** @param {string} text */
const qrSlot = text => `<div class="pair-qr" data-qr="${escapeHtml(text)}"></div><p class="set-desc mono pair-url">${escapeHtml(text)}</p>`;

/** The pairing code's row: the code while it's good, else a button that shows one. @param {string} where what to open */
const codeRow = where => row('2. Pair it', code ? `${where} and type <span class="pair-code mono">${escapeHtml(code)}</span>. It works once, for 5 minutes.`
  : `${where}, then show a code to type there.`,
`<button class="btn small" data-action="pairPhone">${code ? 'New code' : 'Show a code'}</button>`, { keywords: 'pair code computer phone' });

/** Attaching this PC to another Termilly computer: what to type there. */
function computerHtml() {
  const url = status.appUrl ? new URL(status.appUrl) : null;
  // The port only when it isn't the one a computer tries by itself.
  const port = url && url.port !== String(phonePort.default) ? `:${url.port}` : '';
  const address = `${url?.hostname ?? ''}${port}`;
  const named = status.computer ? `<span class="mono">${escapeHtml(status.computer + port)}</span> (or <span class="mono">${escapeHtml(address)}</span>)` : `<span class="mono">${escapeHtml(address)}</span>`;
  return group('Pair a computer',
    row('1. Add this PC there', `On the other computer: + › Add new Termilly computer, then type ${named}.`, '',
      { stack: true, keywords: 'computer laptop pc attach remote address' })
    + codeRow('In the same window'));
}

function setupHtml() {
  return group('Set up a phone',
    row('1. Get the app', 'Scan with the phone’s camera, on the same Wi-Fi, and follow the steps.',
      '', { stack: true, keywords: 'phone qr setup certificate install' })
    + qrSlot(/** @type {string} */ (status.setupUrl))
    + codeRow('Open Termilly from the phone’s Home Screen'));
}

/** The paired phones, each with Remove (in their own window). */
function phonesHtml() {
  return status.devices.length ? status.devices.map(d => `
      <div class="plugin-row" data-device="${escapeHtml(d.id)}">
        <div class="plugin-text"><div class="set-name">${escapeHtml(d.name)}</div>
          <div class="set-desc">Paired ${escapeHtml(when(d.paired))} · last seen ${escapeHtml(when(d.lastSeen))} · alerts ${d.alerts ? 'on' : 'off'}</div></div>
        <button class="btn small danger-outline" data-remove>Remove</button>
      </div>`).join('')
    : '<p class="set-desc">None. A removed device can’t connect again until it’s paired anew.</p>';
}

/**
 * Removes a paired device, once it's confirmed; the list comes back either way.
 * @param {string} id
 */
async function removeDevice(id) {
  const name = status.devices.find(d => d.id === id)?.name ?? 'this device';
  const confirmed = await confirmDialog({ title: `Remove ${name}?`, body: 'It can’t connect again until it’s paired anew.', confirm: 'Remove device' });
  if (confirmed) send(PAGE.phoneRemove, { device: id });
  if (!phonesList?.isConnected) openPhones();
}

/** The paired devices' own window. */
function openPhones() {
  modal('phone-devices', `<h3>Paired devices</h3>
    <p class="dialog-sub">A device paired again under a name it had replaces its old entry.</p>
    <div class="phone-list" data-phone-list>${phonesHtml()}</div>
    <div class="dialog-actions"><button class="btn primary" data-ok autofocus>Done</button></div>`, (dialog, close) => {
    phonesList = /** @type {HTMLElement} */ (dialog.querySelector('[data-phone-list]'));
    phonesList.addEventListener('click', e => {
      const row = /** @type {HTMLElement | null | undefined} */ (/** @type {HTMLElement} */ (e.target).closest('[data-remove]')?.closest('[data-device]'));
      if (row) removeDevice(/** @type {string} */ (row.dataset.device));
    });
    return { submit: () => close(true) };
  }).finally(() => { phonesList = null; });
}

/** @param {number} count */
const phonesCount = count => (count === 1 ? 'One device' : `${count} devices`);

/** When paired phones get an agent's news, and what the alert shows. */
const alertRows = () => row('Alerts', 'When I’m away: Termilly isn’t in front, or the PC is idle a minute.',
  seg('phone.alerts', [[SETTING_VALUES.phoneAlerts.always, 'Always'], [SETTING_VALUES.phoneAlerts.away, 'When I’m away'], [SETTING_VALUES.phoneAlerts.off, OFF_LABEL]]),
  { keywords: 'phone alert push notification away idle' })
  + row('Hide details in alerts', 'No terminal, workspace or message on the lock screen.', toggle('phone.hideDetails'), { keywords: 'phone alert privacy lock screen' })
  + row('Test alert', tested ? escapeHtml(tested) : 'To each phone with alerts on.',
    '<button class="btn small" data-action="testPhone">Send</button>', { keywords: 'phone alert push notification test' });

/** What paired phones and computers may do here. */
const permissionRows = () => row('Allow typing', 'Type into the terminals they show. Paired computers can also copy files into them.', toggle('phone.allowTyping'), { keywords: 'phone computer type keyboard input remote copy files' })
  + row('Allow creating', 'Create workspaces and terminals here.', toggle('phone.allowOpening'), { keywords: 'phone computer remote open new terminal workspace control' })
  + row('Allow closing', 'Close workspaces and terminals here.', toggle('phone.allowClosing'), { keywords: 'phone computer remote close terminal workspace control' })
  + row('Clipboard on the phone', 'Phones can paste your recent clips. Needs typing. Secrets masked.', toggle('phone.clips'), { keywords: 'phone clipboard paste' })
  + row('Prompt history', 'Computers can see what you asked the agents they show.', toggle('phone.sharePrompts'), { keywords: 'computer prompts history agent claude codex remote' });

function devicesHtml() {
  if (!status.devices.length) return group('Paired devices', '<p class="set-desc">None yet. A removed device can’t connect again until it’s paired anew.</p>');
  return group('Paired devices', row('Paired devices', `${phonesCount(status.devices.length)}: ${escapeHtml(status.devices.map(d => d.name).join(', '))}.`,
    '<button class="btn small" data-action="managePhones">Manage</button>', { keywords: 'phone computer paired devices remove' }))
    + group('What paired devices can do', permissionRows())
    + group('Phone alerts', alertRows());
}

/** There while Remote access is on, also when it couldn't start: another program having the port is why. */
const portRow = () => row('Port', 'Change it only if another program uses this one.',
  `<span class="field-row"><input class="field keep-count" data-phone-port type="number" min="${phonePort.min}" max="${phonePort.max}" value="${getSetting(PORT)}" aria-label="Port"></span>`,
  { keywords: 'remote phone computer port network firewall' });

/**
 * Takes the port typed, asking first when devices are paired: they know only the old one. One that isn't a port, or a no,
 * puts the old one back.
 * @param {HTMLInputElement} field
 */
async function changePort(field) {
  const [old, port] = [Number(getSetting(PORT)), Number(field.value)];
  const ok = Number.isInteger(port) && port >= phonePort.min && port <= phonePort.max;
  if (ok && port !== old && (!status.devices.length || await confirmDialog({
    title: `Change the port to ${port}?`, body: 'Paired devices can’t connect until they’re paired again with the new port.', confirm: 'Change port',
  }))) setSetting(PORT, port);
  else field.value = String(old);
}

/** @type {import('./page.js').Section} */
const PHONE = {
  id: SECTION.phone,
  label: 'Remote', icon: ICONS.remote,
  html: () => group('', row('Remote access',
    'Your terminals on your phone or another Termilly computer, over your own network.',
    toggle('phone.enabled'), { keywords: 'remote phone mobile iphone android computer laptop lan wifi' })
    + (getSetting('phone.enabled') ? portRow() : '')
    + (status.error ? `<p class="set-status">${escapeHtml(status.error)}</p>` : ''))
    + (status.running ? computerHtml() + setupHtml() + devicesHtml() : '')
    + group('Remote terminals', row('Size of remote terminals',
      'Fit resizes the other computer’s terminal while you view it here.',
      seg('phone.pcSize', [[SETTING_VALUES.pcSize.keep, 'Keep remote size'], [SETTING_VALUES.pcSize.fit, 'Fit local window']]), { keywords: 'remote local computer terminal size resolution columns rows fit keep' })),
  refresh: () => send(PAGE.phoneStatus),
  opened: () => send(PAGE.phoneStatus),
  drawn(body) {
    for (const slot of /** @type {NodeListOf<HTMLElement>} */ (body.querySelectorAll(QR_SLOT))) {
      const qr = /** @type {Window & { qrcode?: any }} */ (window).qrcode(0, 'M');
      qr.addData(/** @type {string} */ (slot.dataset.qr));
      qr.make();
      slot.innerHTML = qr.createSvgTag({ cellSize: QR_CELL, margin: QR_MARGIN, scalable: true });
    }
  },
  change(e) {
    const field = /** @type {HTMLInputElement} */ (e.target);
    if (!field.matches(PORT_FIELD)) return false;
    changePort(field);
    return true;
  },
  actions: {
    pairPhone: () => send(PAGE.phonePair),
    testPhone: () => {
      tested = 'Sending';
      redraw();
      send(PAGE.phoneTest);
    },
    managePhones: openPhones,
  },
};

export default PHONE;
