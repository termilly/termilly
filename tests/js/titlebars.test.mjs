// One title bar for terminals and the tool windows (research/mockups/titlebars, A): icon buttons only,
// an Open in a window button on terminals, and one line before the window's own buttons.
// Run with: node --test tests/js/titlebars.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../src/Termilly.Desktop/wwwroot/', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

/** Each title bar's close button, by the file that draws it and the attribute it is found by. */
const CLOSES = [
  ['js/header.js', /class="pane-btn close-btn"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/notepad.js', /data-np="\$\{NOTEPAD_ACTION\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/todopanel.js', /data-td="\$\{ACTION\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/clipboard.js', /data-clips="\$\{PANEL_ACTION\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/inboxpanel.js', /data-inbox="\$\{ACTION\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/filepanel.js', /data-files="\$\{FILES_ACTION\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/snippetswindow.js', /data-sw="\$\{ACTION\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/scheduleswindow.js', /data-sch="\$\{ACTION\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
  ['js/gitwindowparts.js', /data-gw="\$\{HEAD_BUTTON\.close\}"[^>]*>\$\{ICONS\.(\w+)\}/],
];

test('only the terminal uses the Draft cross', () => {
  for (const [file, re] of CLOSES) assert.equal(re.exec(read(file))?.[1], file === 'js/header.js' ? 'terminalClose' : 'closeWindow', file);
});

test('Snippets and Schedules add with a + button named in its tooltip, not words in the bar', () => {
  assert.match(read('js/snippetswindow.js'), /class="pane-btn" data-sw="\$\{ACTION\.new\}" title="New command">\$\{ICONS\.plus\}/);
  assert.match(read('js/snippetswindow.js'), /\.title = kind === SNIPPET_KIND\.prompt \? 'New prompt' : 'New command'/, 'the Prompts tab names its own');
  assert.match(read('js/scheduleswindow.js'), /class="pane-btn" data-sch="\$\{ACTION\.add\}" title="New schedule">\$\{ICONS\.plus\}/);
});

test('a terminal\'s bar has only Stop, what is pinned and its close; the name\'s arrow opens the menu', () => {
  const header = read('js/header.js');
  assert.match(header, /agent-stop-btn"[^\n]*\s+\$\{PINS_HTML\}\s+<button class="pane-btn close-btn"/);
  assert.match(header, /<span class="pane-name"><\/span>\$\{menuButtonHtml\('Terminal menu'\)\}/);
  assert.match(read('js/todopanel.js'), /<span class="files-tools">\s*\$\{WIDTH_HTML\}\s*\$\{PINS_HTML\}\s*<button class="pane-btn" data-td="\$\{ACTION\.close\}"/);
});

test('in a window, the window\'s buttons start with the one line, and the tools\' own line goes', () => {
  const js = read('js/windows.js');
  assert.ok(js.indexOf('controls.append(separator)') < js.indexOf('controls.append(pinButton('), 'the line comes before the pin');
  assert.match(read('css/windows.css'), /body\.detached-window \.files-head \.np-sep \{ display: none; \}/);
});

test('Return is Open in a window\'s frame with its arrow coming back in', async () => {
  await import('./domstub.mjs');
  const { RETURN_ICON, DETACH_ICON } = await import(new URL('js/windows.js', root).href);
  const frame = svg => /<path d="([^"]+)"/.exec(svg)?.[1];
  assert.ok(frame(DETACH_ICON));
  assert.equal(frame(RETURN_ICON), frame(DETACH_ICON));
  assert.notEqual(RETURN_ICON, DETACH_ICON);
});

test('a window\'s title bar is square, and lights whenever the window has the focus', () => {
  const css = read('css/windows.css');
  assert.match(css, /body\.detached-window :is\(\.notepad-panel[^{]*\.set-head \{ border-radius: 0; \}/);
  assert.match(css, /body\.detached-window\.window-active :is\(\.pane-title, \.files-title, \.set-head > h2\) \{ color: var\(--text\); \}/);
  assert.match(read('js/windows.js'), /addEventListener\('focus', \(\) => set\(true\)/);
});

test('a terminal\'s close goes red under the mouse, as the window\'s Close does', () => {
  assert.match(read('css/panes.css'), /\.pane-btn\.close-btn:hover \{ background: var\(--danger\); color: #ffffff; \}/);
});

test('a terminal moved into a window of its own or back keeps where it and its agent view were scrolled', () => {
  const panes = read('js/panes.js');
  assert.match(panes, /export function detachTab[\s\S]*?keepScroll\(tab\);\s*detach\(/);
  assert.match(panes, /function moved\(tab\) \{[\s\S]*?rehome\(tab\);\s*restoreScroll\(tab\);/);
  assert.match(panes, /export function attachTab[\s\S]*?keepScroll\(tab\);\s*closeWindow\([\s\S]*?rehome\(tab\);\s*restoreScroll\(tab\);/);
});

test('Draft outlines and pixel icons share the 16px title bar grid', async () => {
  await import('./domstub.mjs');
  const { ICONS } = await import(new URL('js/ui.js', root).href);
  const { PIXEL_ICON_CLASS } = await import(new URL('js/pixelicon.js', root).href);
  const pixel = ['more', 'setAside', 'stopSquare', 'todo', 'tag', 'detach', 'attach', 'closeWindow'];
  const draft = ['prompts', 'terminalClose', 'viewMinimal', 'viewDetailed', 'viewCustom', 'viewCompact', 'viewFull'];
  for (const name of draft) {
    assert.match(ICONS[name], /class="draft-icon" viewBox="0 0 16 16"/, name);
    assert.match(ICONS[name], /stroke-width="1" stroke-linecap="square"/, name);
  }
  for (const name of ['viewCompact', 'viewMinimal', 'viewDetailed', 'viewCustom']) {
    const path = ICONS[name].match(/ d="([^"]+)"/)[1];
    for (const value of path.match(/\d+(?:\.\d+)?/g)) {
      assert.equal(Number(value) % 1, 0.5, name + ' stroke at ' + value);
    }
  }
  for (const name of pixel) {
    assert.ok(ICONS[name].includes(`class="${PIXEL_ICON_CLASS}"`), name);
    assert.doesNotMatch(ICONS[name], /\d\.\d/, `${name} has a part between two pixels`);
    assert.doesNotMatch(ICONS[name], /stroke="currentColor"|<circle|<rect/, name);
  }
  assert.match(read('css/panes.css'), /:is\(\.pane-btn, \.set-close\) > svg\.px-icon\.px-icon \{ width: 16px; height: 16px; \}/);
});

test('the small To do marks keep the line drawing', async () => {
  await import('./domstub.mjs');
  const { ICONS } = await import(new URL('js/ui.js', root).href);
  assert.ok(!ICONS.todoSmall.includes('px-icon'));
  assert.ok(!ICONS.agentFont.includes('px-icon'), 'the 13px font tab too');
});

test('the sidebar\'s git and To do marks are whole pixels drawn at 12px', async () => {
  await import('./domstub.mjs');
  const { ICONS } = await import(new URL('js/ui.js', root).href);
  const { SMALL_PIXEL_ICON_CLASS } = await import(new URL('js/pixelicon.js', root).href);
  const { BRANCH_ICON, branchIcon } = await import(new URL('js/branchicon.js', root).href);
  const marks = { todoMark: ICONS.todoMark, gitMark: branchIcon(BRANCH_ICON.mark, undefined, 1) };
  for (const [name, svg] of Object.entries(marks)) {
    assert.ok(svg.includes('viewBox="0 0 12 12"') && svg.includes(`class="${SMALL_PIXEL_ICON_CLASS}"`), name);
    assert.doesNotMatch(svg, /\d\.\d|<circle|stroke="currentColor"/, name);
  }
  assert.match(read('js/sidebar.js'), /ICONS\.todoMark/);
  assert.match(read('js/workspaceworktrees.js'), /branchIcon\(BRANCH_ICON\.mark\)/);
  assert.match(read('js/worktreeplace.js'), /branchIcon\(BRANCH_ICON\.mark\)/);
  assert.match(read('css/sidebar.css'), /svg\.px-icon-small\.px-icon-small \{ width: 12px; height: 12px; \}/);
});

test('the window\'s own Close and the Settings close are the title bars\' close, and the window\'s buttons are whole pixels', async () => {
  await import('./domstub.mjs');
  const { CLOSE_ICON } = await import(new URL('js/windows.js', root).href);
  const html = read('index.html');
  assert.equal(html.split(CLOSE_ICON).length - 1, 2, 'the window and Settings');
  const controls = html.slice(html.indexOf('data-window="minimize"'), html.indexOf('data-window="close"'));
  assert.equal((controls.match(/class="px-icon/g) ?? []).length, 3, 'Minimize, Maximize, Restore');
  assert.doesNotMatch(controls, /\d\.\d/);
  assert.match(read('css/inbox.css'), /\.window-controls svg\.px-icon \{ width: 16px; height: 16px; \}/);
});

test('SSH is its three letters, one drawing for the badge and the icon', async () => {
  await import('./domstub.mjs');
  const { ICONS } = await import(new URL('js/ui.js', root).href);
  const { BADGE_PICTURES } = await import(new URL('js/badgeicons.js', root).href);
  const pixels = BADGE_PICTURES.ssh.large.join('').split('#').length - 1;
  assert.equal(ICONS.ssh.split('M').length - 1, pixels);
  assert.ok(ICONS.ssh.includes('class="px-icon"'));
  assert.match(read('css/settings.css'), /\.set-nav-item svg\.px-icon \{ width: 16px; height: 16px; \}/);
});
