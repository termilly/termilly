// Run explicitly with E2E_APP pointing at a test-driver build. Synthetic output
// keeps shell speed out of the frame timings. Compare runs on the same display.
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

const app = await startApp({ name: 'terminal-frames', env: { TERMILLY_HOST_PIPE: 'termilly-frames-' + process.pid } });
try {
  await app.waitFor('.pane .xterm');
  await skipTour(app);
  const setup = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { focusedTab, focusTab, splitFocused } = await t.import('panes.js');
    const columns = [focusedTab()];
    for (let i = 1; i < 3; i++) {
      splitFocused('row');
      columns.push(focusedTab());
    }
    for (const column of columns) {
      focusTab(column);
      splitFocused('column');
      splitFocused('column');
    }
    await new Promise(resolve => setTimeout(resolve, 1200));
    const tabs = [...state.tabs.values()];
    const lines = Array.from({ length: 10000 }, (_, i) => String(i).padEnd(45, 'x')).join('\r\n');
    await Promise.all(tabs.map(tab => new Promise(resolve => tab.view.term.write(lines, resolve))));
    await new Promise(resolve => setTimeout(resolve, 1500));
    return tabs.map(tab => [tab.view.term.cols, tab.view.term.rows, tab.view.term.buffer.normal.length]);
  });
  console.log('Columns, rows, buffer lengths', setup);
  for (const action of ['scroll', 'width', 'height']) {
    const result = await app.eval(async (t, kind) => {
      const { state } = await t.import('store.js');
      const { scheduleFit } = await t.import('terminals.js');
      const views = [...state.tabs.values()].map(tab => tab.view);
      const { body, term } = views[0];
      const frame = () => new Promise(resolve => globalThis.requestAnimationFrame(resolve));
      const size = kind === 'width' ? body.clientWidth : body.clientHeight;
      const property = kind === 'height' ? 'max-height' : kind;
      const times = [];
      let resizes = 0;
      const resize = term.onResize(() => { resizes++; });
      let previous = await frame();
      for (let i = 0; i < 90; i++) {
        for (const v of views.slice(-4)) v.term.write('\r\x1b[38;2;' + i + ';45;90mWorking\x1b[0m');
        if (kind === 'scroll') term.scrollLines(-3);
        else {
          body.style.setProperty(property, Math.max(50, size - i) + 'px', 'important');
          scheduleFit();
        }
        const now = await frame();
        if (i >= 10) times.push(now - previous);
        previous = now;
      }
      for (let i = 0; i < 45; i++) {
        const now = await frame();
        times.push(now - previous);
        previous = now;
      }
      resize.dispose();
      if (kind !== 'scroll') body.style.removeProperty(property);
      term.scrollToBottom();
      scheduleFit();
      await new Promise(resolve => setTimeout(resolve, 500));
      times.sort((a, b) => a - b);
      return { resizes, medianMs: times[62], p95Ms: times[118], maxMs: times.at(-1) };
    }, action);
    console.log(action, result);
    if (action !== 'scroll' && !result.resizes) throw new Error('No terminal resize during ' + action);
  }
} finally {
  await app.stop();
}
