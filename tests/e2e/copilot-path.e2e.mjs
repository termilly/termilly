// Covers: js/compactcard.js js/compact.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

test('Chat displays Copilot dialogs and confirms only the chosen row', async () => {
  const app = await startApp({ name: 'copilot-path', openIn: 'minimal' });
  try {
    await app.waitFor('.pane .xterm');
    await skipTour(app);
    await app.eval(async t => {
      const { focusedTab } = await t.import('panes.js');
      const { agentChanged } = await t.import('store.js');
      const { PAGE } = await t.import('protocol.js');
      const tab = focusedTab();
      const { term } = tab.view;
      const bridge = globalThis.chrome?.webview ?? globalThis.window.external;
      const method = globalThis.chrome?.webview ? 'postMessage' : 'sendMessage';
      const send = bridge[method].bind(bridge);
      globalThis.pathTestKeys = [];
      bridge[method] = data => {
        const message = typeof data === 'string' ? JSON.parse(data) : data;
        if (message.type === PAGE.input && message.id === tab.id) {
          if (message.data !== '\x1b[I' && message.data !== '\x1b[O') globalThis.pathTestKeys.push(message.data);
        } else {
          send(data);
        }
      };
      tab.interactive = 'copilot';
      tab.compactView = 'minimal';
      agentChanged(tab);
      const rows = [
        '┃Path confirmation (1 remaining)', '╭────╮', '│ Allow path access │',
        '│ This action may read the following path outside the paths currently allowed for this session. │',
        '│ │ D:\x5cDevelopment\x5ctermilly │ │',
        '│ Read access covers this directory and its descendants: │',
        '│ │ D:\x5cDevelopment\x5ctermilly │ │', '│ Do you want to allow this? │',
        '│ ❯ 1. Yes │', '│ ↑/↓ to navigate · pgup/pgdn to scroll · enter to select · esc to cancel │', '╰────╯',
      ];
      await new Promise(resolve => term.write('\x1b[?1049h\x1b[2J\x1b[H' + rows.join('\r\n'), resolve));
    });
    await app.waitFor('.cv-card .cv-choice[data-choice="1"]');
    assert.equal(await app.text('.cv-card .cv-question'), 'Allow path access');
    assert.match(await app.text('.cv-card .cv-context'), /D:\\Development\\termilly/);
    assert.deepEqual(await app.eval(() => globalThis.pathTestKeys), []);
    await app.click('.cv-card .cv-choice[data-choice="1"]');
    assert.deepEqual(await app.eval(() => globalThis.pathTestKeys), ['\r']);
    await app.eval(async t => {
      const { focusedTab } = await t.import('panes.js');
      const term = focusedTab().view.term;
      globalThis.drawCommand = selected => new Promise(resolve => term.write('\x1b[2J\x1b[H' + [
        '╭────╮', '│ Inspect repository │', '│ Full-script review required │',
        '│ ╭────╮ │', '│ │ Get-ChildItem | Select-Object Name │ │', '│ ╰────╯ │',
        '│ Run this? │', selected ? '│   1. Yes │' : '│ ❯ 1. Yes │',
        selected ? '│ ❯ 2. No, and tell Copilot │' : '│   2. No, and tell Copilot │',
        '│ ↑/↓ to navigate · enter to select · esc to cancel │', '╰────╯',
      ].join('\r\n'), resolve));
      await globalThis.drawCommand(false);
    });
    await app.waitFor('.cv-card .cv-choice[data-choice="2"]');
    assert.match(await app.text('.cv-card .cv-context'), /Get-ChildItem \| Select-Object Name/);
    await app.click('.cv-card .cv-choice[data-choice="2"]');
    assert.deepEqual(await app.eval(() => globalThis.pathTestKeys), ['\r', '\x1b[B']);
    await app.eval(async () => {
      await globalThis.drawCommand(true);
      for (let i = 0; i < 30 && globalThis.pathTestKeys.length < 3; i++) await new Promise(resolve => setTimeout(resolve, 50));
    });
    assert.deepEqual(await app.eval(() => globalThis.pathTestKeys), ['\r', '\x1b[B', '\r']);
    await app.eval(async t => {
      const { focusedTab } = await t.import('panes.js');
      await new Promise(resolve => focusedTab().view.term.write('\x1b[2J\x1b[H❯ ', resolve));
    });
    await app.waitFor('.cv-card .cv-choice[data-choice="1"]', { gone: true });
  } finally {
    await app.stop();
  }
});
