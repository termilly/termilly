// @ts-check
// Add a Termilly computer: pairing with another one, by its address, its port and the code its Settings › Remote shows
// (Features/RemotePcs.cs). Once paired, js/remotepc.js has it.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { modal, DIALOG_ERROR } from './dialogs.js';
import { makeBusy } from './busybutton.js';
import { SETTING_VALUES } from './constants.js';

const { default: USUAL_PORT, max: LAST_PORT } = SETTING_VALUES.phonePort;
const PORT_ERROR = `The port is a number from 1 to ${LAST_PORT}.`;
/** An address with its port: desktop.local:9000, or a link such as https://desktop.local:9000/. */
const WITH_PORT = /^(?:https?:\/\/)?(\[[^\]]+\]|[^:/\s]+):(\d+)\/?$/i;
const PASTED = 'insertFromPaste';

/**
 * An address typed with its port, as the two; null when it has none.
 * @param {string} text
 * @returns {{ address: string, port: string } | null}
 */
export function splitAddress(text) {
  const found = WITH_PORT.exec(text.trim());
  return found && { address: found[1], port: found[2] };
}

/** @param {string} text */
const isPort = text => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= LAST_PORT;

/**
 * What's typed as the one address the host takes, or why it isn't one.
 * @param {string} typed
 * @param {string} port
 * @returns {{ address: string, error?: string }}
 */
export function addressOf(typed, port) {
  const split = splitAddress(typed) ?? { address: typed.trim().replace(/^https?:\/\//i, '').replace(/\/$/, ''), port: port.trim() || String(USUAL_PORT) };
  if (!isPort(split.port)) return { address: '', error: PORT_ERROR };
  return { address: split.address && `${split.address}:${split.port}` }; // with none typed, the host says what one looks like
}

const HTML = `
    <h3>Add a Termilly computer</h3>
    <p class="dialog-sub">On the other computer, turn on Settings › Remote › Remote access.</p>
    <div class="pc-address-row">
      <label class="dialog-field">Address<input class="field" data-pc-address placeholder="192.168.0.20 or desktop.local" spellcheck="false" autocomplete="off" autofocus></label>
      <label class="dialog-field">Port<input class="field" data-pc-port inputmode="numeric" value="${USUAL_PORT}" spellcheck="false" autocomplete="off"></label>
    </div>
    <label class="dialog-field">Code<input class="field mono" data-pc-code placeholder="ABCD-1234" spellcheck="false" autocomplete="off"></label>
    <p class="dialog-error" role="alert" hidden></p>
    <div class="dialog-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Pair</button></div>`;

/** Opens the window; a computer that can't be reached takes seconds to say so, and Pair spins meanwhile. */
export function addComputer() {
  modal('pc-add', HTML, (dialog, close) => {
    const input = (/** @type {string} */ sel) => /** @type {HTMLInputElement} */ (dialog.querySelector(sel));
    const [address, port, code] = ['[data-pc-address]', '[data-pc-port]', '[data-pc-code]'].map(input);
    const error = /** @type {HTMLElement} */ (dialog.querySelector(DIALOG_ERROR));
    const pair = /** @type {HTMLButtonElement} */ (dialog.querySelector('[data-ok]'));
    const say = (/** @type {string} */ text) => {
      error.textContent = text;
      error.hidden = !text;
    };
    const split = () => {
      const both = splitAddress(address.value);
      if (both) [address.value, port.value] = [both.address, both.port];
    };
    address.addEventListener('change', split);
    address.addEventListener('input', e => { if (/** @type {InputEvent} */ (e).inputType === PASTED) split(); });
    return {
      submit: async () => {
        if (pair.disabled) return; // Enter, while it's at it
        say('');
        const typed = addressOf(address.value, port.value);
        if (typed.error) return say(typed.error);
        const done = makeBusy(pair);
        const answer = await request(PAGE.pcAdd, { address: typed.address, code: code.value.trim() });
        if (!dialog.isConnected) return; // cancelled meanwhile
        done();
        if (answer?.error) say(answer.error);
        else close(true);
      },
    };
  });
}
