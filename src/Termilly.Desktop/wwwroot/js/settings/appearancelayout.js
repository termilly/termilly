// @ts-check
// Settings › Appearance › Layout: Normal or Minimal, terminal names in Minimal, how workspaces look in the sidebar and dock,
// panel and workspace switch animations, the Files panel's icons, how menus mark the chosen item, and on Linux the windowing system.

import { sys, SYSTEM_NAME } from '../host.js';
import { ICONS } from '../ui.js';
import { row, toggle, group, seg } from './controls.js';
import { pictureChoice, LAYOUT_OPTIONS, TOOLBAR_STYLE_PICK, TOOLBAR_FORM_PICK, WORKSPACE_LOGO_PICK, workspaceLogoChoice, PAGE_COLOR_PICK, FOCUS_WIDTH_PICK, FOCUS_SIDES_PICK, PINNED_PROMPTS_PICK } from './appearancepictures.js';
import { LOOK_SWITCH, LOOK_PICK, lookToggle } from './sidebarlook.js';
import { SECTION } from './page.js';
import { SETTING_VALUES } from '../constants.js';
import { LAYOUT_SETTING } from '../panebar.js';
import { SCROLLBARS_PICK } from '../scrollbarrules.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { terminalClose, paneNames, menuPick, tabMark, minimalButtons, fileIcons } = SETTING_VALUES;

/** Linux, not macOS (the same build, and the same page's 'linux'). */
const onLinux = sys.name === SYSTEM_NAME.linux && !/Mac/.test(navigator.platform);

/** @type {import('./page.js').Section} */
const LAYOUT = {
  id: SECTION.appearanceLayout,
  label: 'Layout', tab: 'Layout', parent: SECTION.appearance, icon: ICONS.appearance,
  html: () => group('Layout',
    row('Layout', 'Minimal: a thin strip, no sidebar.',
      pictureChoice(LAYOUT_SETTING, LAYOUT_OPTIONS), { stack: true, keywords: 'minimal compact clean dock sidebar title bar toolbar' })
    + row('Minimal’s buttons', 'In the strip, or in a floating dock. You can also right-click a button.',
      pictureChoice('interface.minimalButtons', [[minimalButtons.strip, 'In the strip'], [minimalButtons.dock, 'In a floating dock']]), { stack: true, keywords: 'minimal dock strip toolbar buttons floating title bar' })
    + row('Quick bar in Minimal', 'Its buttons in the strip, after the workspace.', toggle('interface.minimalQuickBar'), { keywords: 'quick bar shortcuts minimal strip' })
    + row('Terminal names', 'In Minimal: always, or when the mouse is near a terminal’s top.',
      pictureChoice('interface.paneNames', [[paneNames.line, 'Line'], [paneNames.hover, 'On hover']]), { stack: true, keywords: 'header name bar hover line minimal' })
    + row('Gaps between panels', 'Space and rounded corners around the sidebar, terminals and panels.', toggle('interface.panelGaps'), { keywords: 'gap gaps spacing space rounded corners radius square flat joined panels sidebar terminals minimal' })
    + row('Full pane outline', 'Mark the selected pane on all sides instead of just the left.',
      toggle('interface.fullPaneOutline'), { needs: '!interface.panelGaps', keywords: 'focused active terminal border vertical line frame' })
    + row(PAGE_COLOR_PICK.label, PAGE_COLOR_PICK.description, seg(PAGE_COLOR_PICK.key, PAGE_COLOR_PICK.options),
      { needs: PAGE_COLOR_PICK.needs, keywords: 'background color colour empty workspace page new chat focus gaps lines window darker lighter' })
    + row(SCROLLBARS_PICK.label, SCROLLBARS_PICK.description, seg(SCROLLBARS_PICK.key, SCROLLBARS_PICK.options),
      { keywords: 'scrollbar scroll bar thumb thin line width standard minimal terminal sidebar list' })
    + row('Window status bar', 'Along the window’s bottom: the version, plan limits and the branch.', toggle('interface.windowStatusBar'), { keywords: 'status bar footer bottom window version limits branch' })
    + row('Hide the title bar', 'Search, the toolbar and the window buttons show when the mouse is at the top edge.', toggle('interface.hideTitleBar'), { keywords: 'title bar toolbar search box window buttons auto hide hover top edge room' })
    + row(TOOLBAR_STYLE_PICK.label, TOOLBAR_STYLE_PICK.description, pictureChoice(TOOLBAR_STYLE_PICK.key, TOOLBAR_STYLE_PICK.options),
      { stack: true, needs: TOOLBAR_STYLE_PICK.needs, keywords: 'title bar toolbar floating full width workspace icon logo hide hover dock' })
    + row(TOOLBAR_FORM_PICK.label, TOOLBAR_FORM_PICK.description, pictureChoice(TOOLBAR_FORM_PICK.key, TOOLBAR_FORM_PICK.options),
      { stack: true, needs: TOOLBAR_FORM_PICK.needs, keywords: 'title bar toolbar workspace icon logo bar tiles grid drawer panel list names shortcuts menu' })
    + row(WORKSPACE_LOGO_PICK.label, WORKSPACE_LOGO_PICK.description, workspaceLogoChoice(),
      { needs: WORKSPACE_LOGO_PICK.needs, keywords: 'termilly logo icon workspaces sidebar colour color square letters accent style' })
    + row(FOCUS_WIDTH_PICK.label, FOCUS_WIDTH_PICK.description, seg(FOCUS_WIDTH_PICK.key, FOCUS_WIDTH_PICK.options),
      { keywords: 'focus chat width narrow normal wide column text line length middle center agent' })
    + row(FOCUS_SIDES_PICK.label, FOCUS_SIDES_PICK.description, seg(FOCUS_SIDES_PICK.key, FOCUS_SIDES_PICK.options),
      { keywords: 'focus chat sides left right beside prompts contents parts plan progress branch pull request changes terminals marks quiet edges none' })
    + row(PINNED_PROMPTS_PICK.label, PINNED_PROMPTS_PICK.description, seg(PINNED_PROMPTS_PICK.key, PINNED_PROMPTS_PICK.options),
      { keywords: 'focus chat pin pinned prompt worktree agent beside left right card live steps preview' })
    + row('Tabbed terminals', 'How terminals in tabs mark the one on screen.',
      pictureChoice('interface.tabMark', [[tabMark.line, 'Line'], [tabMark.outline, 'Outline'], [tabMark.joined, 'Joined'], [tabMark.soft, 'Soft']]), { stack: true, keywords: 'tab tabs shown active selected accent line outline border joined soft' }))
    + group('Animations',
      row('Panel animations', 'Terminals slide into their new size when one closes or opens, or a panel docks.', toggle('interface.layoutAnimation'), { keywords: 'animation animate resize resizing slide motion transition close split panel dock' })
      + row('Closing a terminal', 'How it goes before the others take its room.',
        seg('interface.terminalClose', [[terminalClose.none, 'Gone at once'], [terminalClose.switchOff, 'Switched off'], [terminalClose.dissolve, 'Dissolve']]),
        { needs: 'interface.layoutAnimation', keywords: 'animation animate close closing exit effect crt old screen tv switch off dissolve blocks pixels motion' })
      + row(LOOK_SWITCH.animation[1], 'The new workspace grows into place while the one you left fades.', lookToggle('animation'), { keywords: 'workspace switch change animation transition motion effect zoom' })
      + row('Flash on sidebar click', 'The terminal you pick in the sidebar flashes once.', toggle('interface.sidebarFlash'), { keywords: 'flash blink highlight focus find click select terminal sidebar' })
      + row(LOOK_PICK.workspaceMark.label, 'How the sidebar marks the open workspace.',
        LOOK_PICK.workspaceMark.control(), { stack: true, keywords: 'workspace active selected current open highlight accent soft name color colour normal plain bold sidebar' }))
    + group('Workspaces',
      row(LOOK_SWITCH.dots[1], 'Each workspace’s colour, in the sidebar, menus and dock.', lookToggle('dots'), { keywords: 'workspace color colour dot square sidebar dock minimal' })
      + row(LOOK_SWITCH.names[1], 'Each workspace’s name in its colour, in the sidebar.', lookToggle('names'), { keywords: 'workspace color colour name text sidebar' })
      + row(LOOK_SWITCH.lines[1], 'The line in the sidebar from a workspace to its terminals.', lookToggle('lines'), { keywords: 'workspace tree line vertical sidebar terminals' })
      + row(LOOK_SWITCH.slider[1], 'The sidebar shows the open workspace, with arrows to the next one and to other computers.', lookToggle('slider'), { keywords: 'workspace slider sliders arrows one at a time computer sidebar carousel' })
      + row(LOOK_PICK.sidebarMark.label, 'How the sidebar marks the terminal you’re in.',
        LOOK_PICK.sidebarMark.control(), { stack: true, keywords: 'workspace terminal active selected current focused highlight accent background sidebar bar block row' })
      + row(LOOK_PICK.pulls.label, 'Where the sidebar shows a branch’s pull request, with its checks and review.',
        LOOK_PICK.pulls.control(), { keywords: 'pull request pr github checks ci review status merge branch sidebar number line' })
      + row(LOOK_PICK.closed.label, 'How many the sidebar lists. Show all opens the rest in search.',
        LOOK_PICK.closed.control(), { keywords:'recently closed agents history reopen rows count how many sidebar group' })
      + row(LOOK_SWITCH.windowsUnder[1], 'A workspace’s Git, To do and Notepad pages show there, not only in Windows.', lookToggle('windowsUnder'), { keywords: 'windows group git todo notepad pages rows terminals sidebar workspace' })
      + row(LOOK_SWITCH.windowPlace[1], 'In the sidebar’s Windows, after the name instead of under it.', lookToggle('windowPlace'), { keywords: 'windows group git notepad branch worktree workspace name line sidebar' })
      + row(LOOK_SWITCH.draft[1], 'In Focus, after a terminal’s name while its Chat has text you haven’t sent.', lookToggle('draft'), { keywords: 'pen pencil draft unsent typed text prompt message chat focus sidebar terminal name' }))
    + group('Files',
      row('File icons', 'Quiet: grey, with text files in the accent colour.',
        pictureChoice('interface.fileIcons', [[fileIcons.line, 'Line'], [fileIcons.quiet, 'Quiet']]), { stack: true, keywords: 'file folder icons colour color grey gray quiet line files panel' }))
    + group('Menus',
      row('Chosen item', 'How a list marks the item you’re on.',
        pictureChoice('interface.menuPick', [[menuPick.check, 'Checkbox'], [menuPick.soft, 'Soft'], [menuPick.solid, 'Solid']]), { stack: true, keywords: 'menu dropdown selected chosen current tick check highlight accent background' }))
    // Linux only (not macOS, which runs the same build): Wayland lets no app place its windows.
    + (onLinux ? group('Windows',
      row('Windowing system', 'On: X11, windows open where dropped. Off: Wayland, sharper text.',
        toggle('interface.runAsX11'), { keywords: 'x11 xwayland wayland window place drop detach position' })) : ''),
};

export default LAYOUT;
