// @ts-check
// The workspace navigator: a sidebar that toggles between open, an icon rail, or hidden.

import {
  state, on, emit, persist, wsById, tabsOf, tagColor, WORKSPACE_COLORS, mostUrgentActivity,
  isUnread, newWorkspaceInFront, settingsInFront, EVENTS, ACTIVITY,
} from './store.js';
import { showMenu, showStayingMenu, closeAll, SEPARATOR } from './popups.js';
import { tabBadgeHtml, tagChipHtml, escapeHtml, cssColor, ICONS, activityHtml, MINI_ACTIVITY, BADGE_SIZE } from './ui.js';
import { focusTab, switchWorkspace, newTab, restoreFocus, moveAllToTabs, allInTabs, setWorkspaceView, NO_WORKSPACES } from './panes.js';
import { exportLayout } from './layouts.js';
import { flashPickedTab } from './arrived.js';
import { scheduleFit } from './terminals.js';
import { openTabMenu, RENAME_LABEL, NOTE_LABEL, GIT_LABEL } from './tabmenu.js';
import { openTagPicker } from './tagpicker.js';
import { setWorkspaceColor } from './workspaces.js';
import { workspaceNameIn, editWorkspaceName } from './workspacerename.js';
import { askCloseWorkspace, CLOSE_WORKSPACE_LABEL } from './workspaceclose.js';
import { openPalette } from './palette.js';
import { firstLine } from './notes.js';
import { openTodo, isMarked, markedList, tabHover, workspaceList } from './todo.js';
import { openCount, hoverLines } from './todolist.js';
import { environmentOf } from './environments.js';
import { showsLine, isAgentWorking, stopAgent, stopTitle, stopAllAgents } from './agentline.js';
import { backgroundMarkHtml, backgroundRowsHtml, onBackgroundMarkClick, BACKGROUND_MARK_ATTR } from './backgroundmark.js';
import { costOf, costText, costTitle, workspaceCost, dollars, costMode } from './cost.js';
import { tabProjectHtml, openPort, repoOf } from './gitstatus.js';
import { worktreeCorner } from './worktreeplace.js';
import { workspaceWorktreeMarkHtml, worktreeMenuItems } from './workspaceworktrees.js';
import { asideMenuItems } from './worktreeaside.js';
import { openNewWorkspace } from './newworkspace.js';
import { newWorkspaceDraftHtml, onNewWorkspaceDraftClick } from './newworkspacepage.js';
import { NEW_WORKSPACE } from './newworkspacerules.js';
import { overlayScrollbar } from './overlayscroll.js';
import { SETTING_VALUES } from './constants.js';
import { TEAM_ICON } from './teamviews.js';
import { byId, find, targetOf, dragPointer, MOUSE_OVER, CRUMB_ID, WORKSPACE_LIST_ID, SIDE_OPEN, SIDE_RAIL, fullNamesInRows, SIDEBAR_ID, isWidthReached } from './dom.js';
import { beginRename, RENAME_INPUT_CLASS, RENAME_IN, shownName } from './rename.js';
import { backgroundMenuItem } from './workspacebackground.js';
import { runRowsHtml, waitingIn, onRunClick, onRunMenu, pageInFront, runInFront } from './teamrows.js';
import { openNewMenu } from './newmenu.js';
import { patchHtml } from './patchdom.js';
import { pairedCount, computersHtml } from './remotepc.js';
import { addComputer } from './addcomputer.js';
import { THIS_PC, thisKind, machineIcon, kindMenu } from './machines.js';
import { families } from './workerrules.js';
import { starterOf, startedFamilies } from './focusviewrules.js';
import { isFocusView, isAgenticView, viewOf, viewsFor, WORKSPACE_VIEW_LABEL } from './workspaceview.js';
import { balloonHtml, onAgenticClick } from './agenticpane.js';
import { partMenuItems } from './agenticshows.js';
import { lightAgent } from './agentictimeline.js';
import { familyHtml, workerLineHtml, onWorkerFoldClick, WORKER_FOLD_ATTR } from './workerrows.js';
import { openTaskViewer } from './taskviewer.js';
import { countCircleHtml, COUNT_KIND } from './countcircles.js';
import { unclear } from './tasklist.js';
import { TASK_KEY_ATTR } from './taskkeys.js';
import { workspaceLetters } from './workspaceletters.js';
import { lockOnRow } from './allowmark.js';
import { draftMarkHtml } from './draftmark.js';
import { listActivityOf } from './listactivity.js';
import { toolRowsHtml, onToolClick, onToolMenu, TOOL_ROW } from './workspacetoolrows.js';
import { leaveTools } from './workspacetools.js';
import { frontTool, toolsOf } from './workspacetoolrules.js';
import { groupsHtml, onGroupClick, onGroupMenu } from './sidebargroups.js';
import { keepingTyped, wireOwnGroups } from './owngroupclicks.js';
import { onWindowClick, toolsUnderTerminals } from './sidebarwindows.js';
import { GO } from './sidebargrouprows.js';
import { wireGroupDrag } from './sidebargroupdrag.js';
import { wireWorkspaceDrag } from './workspacedrag.js';
import './sidebarbar.js';
import { onScaleChange } from './scalewatch.js';
import { tabPullChip, tabPullLine, workspacePullChip, workspacePullLine, fitPulls } from './pullstatusrows.js';
import { addPanel, keepingFocus } from './panelplaces.js';
import { sidebarKey, firstRow } from './sidebarkeys.js';
import { onPullClick } from './pullcard.js';
import { rowPinsHtml, onRowPinClick } from './rowpins.js';
import { SETTINGS_NAME } from './windowlist.js';
import { slidersOn, slidersHtml, slidersHeight, onSliderClick, onSliderMenu, barMenuTarget } from './sidebarslider.js';

/** The + on a workspace's row: drawn at its own 13px, an odd size, so its lines are on whole pixels and in the middle. */

/** The choices of the settings used here (C#'s SettingValues). */
const { costDisplay } = SETTING_VALUES;

/** A workspace's row in the list, and its tile on the icon rail. */
const WS_ROW = ':is(.ws-row, .ag-name)';
const RAIL_TILE = '.rail-tile';
/** The rail's flyout while it's shown. */
const SHOWN = 'show';
/** A tab row whose tags collapsed to the first one and "+N". */
const COLLAPSED = 'collapsed';
/** The body's class while the sidebar's edge is dragged. */
const RESIZING = 'resizing-sidebar';
/** The first workspaces have keys of their own. */
const NUMBERED = 9;

const sidebar = byId(SIDEBAR_ID);
const list = byId(WORKSPACE_LIST_ID);
wireGroupDrag(list);
const rail = byId('ws-rail');
wireWorkspaceDrag(list, rail);
const flyout = byId('ws-flyout');
// In the sidebar header, and atop the icon rail.
const toggles = /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.sidebar-toggle'));
const crumb = byId(CRUMB_ID);
/** The rail's "+", on a 14-unit grid drawn at 14 px so its lines land on whole pixels (as in the sidebar header). */
const RAIL_PLUS = '<svg viewBox="0 0 14 14"><path d="M7.5 3v9M3 7.5h9"/></svg>';

const CHEVRON = ICONS.rowChevron;
/** A terminal's name in its row. */
const ROW_NAME = '.name';
/** A hidden terminal's row says so. */
const HIDDEN_TITLE = 'Hidden. Click to show';
/** Names for WORKSPACE_COLORS, in the same order. */
const COLOR_NAMES = ['Violet', 'Red', 'Amber', 'Green', 'Blue', 'Pink', 'Cyan', 'Grey'];
const hasAttention = (/** @type {Workspace} */ ws) => tabsOf(ws).some(t => t.attention);
/**
 * How many of a workspace's terminals have agent news the user hasn't looked at.
 * @param {Workspace} ws
 */
const unreadCount = ws => tabsOf(ws).filter(isUnread).length;
/**
 * A workspace's most urgent activity (shown where its tabs are hidden): a waiting agent before a busy command.
 * @param {Workspace} ws
 * @param {string} [extraClass]
 */
function wsActivityHtml(ws, extraClass = MINI_ACTIVITY) {
  const activity = mostUrgentActivity(tabsOf(ws), listActivityOf);
  if (!activity) return '';
  const busy = activity.kind === ACTIVITY.spin || activity.kind === ACTIVITY.percent;
  const title = busy ? 'A terminal here is busy' : activity.title;
  const kind = activity.kind === ACTIVITY.percent ? ACTIVITY.spin : activity.kind;
  return activityHtml({ ...activity, kind, title }, extraClass);
}

// ---- Open / closed ----

/** @param {boolean} open */
export function setSidebarOpen(open) {
  state.sidebar.open = open;
  applyMode();
  emit(EVENTS.sidebar);
  persist();
}

export const toggleSidebar = () => setSidebarOpen(!state.sidebar.open);

function applyMode() {
  const mode = state.sidebar.open ? 'open' : 'rail';
  document.body.dataset.sidebar = mode;
  for (const toggle of toggles) {
    toggle.setAttribute('aria-pressed', String(state.sidebar.open));
    toggle.title = `${state.sidebar.open ? 'Hide' : 'Show'} workspaces (Ctrl+Shift+B)`;
  }
  hideFlyout();
}

// ---- Rendering ----

/**
 * To do's mark on a row: its icon, with how many tasks are left, if any.
 * @param {string} attr what says whose it is
 * @param {string} id
 * @param {string} hover
 * @param {TodoTask[] | undefined} tasks
 */
const markHtml = (attr, id, hover, tasks) => `<span class="note-mark" ${attr}="${escapeHtml(id)}" title="${escapeHtml(`${hover}\nClick to open`)}">${ICONS.todoMark}${openCount(tasks) ? `<span>${openCount(tasks)}</span>` : ''}</span>`;

/**
 * @param {Tab} tab
 * @param {Workspace} ws
 * @param {boolean} [child] under the terminal that started it
 * @param {Tab[]} [folded] in Focus, what it started while that's folded away: its row stands for them, with its mark while the user is in one
 * @param {string} [fold] the arrow that folds what it started (js/workerrows.js)
 * @param {string} [childBadge] its badge's size under the terminal that started it
 */
function tabRowHtml(tab, ws, child = false, folded = [], fold = '', childBadge = BADGE_SIZE.tiny) {
  const focused = ws.id === state.activeId && (ws.focusId === tab.id || folded.some(t => t.id === ws.focusId)) && !pageInFront() && !frontTool(ws);
  const env = environmentOf(tab);
  // Only what the row doesn't show: its name is there already (cut short, fullNamesInRows has it whole).
  const tip = [tab.setAside && HIDDEN_TITLE, env?.label].filter(Boolean).join(' · ');
  // A worker that reported, is in review or stopped says so in place of what its agent does (js/workerrows.js).
  const ownLine = child ? workerLineHtml(tab) : '';
  const activity = activityHtml(listActivityOf(tab), MINI_ACTIVITY);
  // The lock stands where the activity mark does while the row shows none (js/allowmark.js).
  const lock = lockOnRow(tab, !!activity);
  // Shown on hover in the spinner's place, in the same slot of the chips, so the row's other marks stay still (css/agents.css).
  const stop = isAgentWorking(tab) ? `<span class="agent-stop" data-stop="${escapeHtml(tab.id)}" title="${stopTitle(tab)}" role="button"></span>` : '';
  return `<button class="tab-row${focused ? ' focused' : ''}${isUnread(tab) ? ' unread' : ''}${env ? ' env' : ''}${tab.setAside ? ' hidden-tab' : ''}${child ? ' worker-row' : ''}" data-tab="${escapeHtml(tab.id)}"${tip ? ` title="${escapeHtml(tip)}"` : ''}${env ? ` style="--env:${cssColor(env.color)}"` : ''}>
    ${tabBadgeHtml(tab, child ? childBadge : BADGE_SIZE.small, worktreeCorner(tab))}<span class="name">${escapeHtml(shownName(tab))}</span>${lock.afterName}${draftMarkHtml(tab)}${markedList(tab) ? markHtml('data-note-tab', tab.id, tabHover(tab), tab.tasks) : ''}
    <span class="chips">${rowPinsHtml(tab)}${fold}${tabProjectHtml(tab)}${tab.tags.map(t => tagChipHtml(t, { mini: true })).join('')}${tab.tags.length > 1
      ? `<span class="tag mini more-tags" data-more-tags title="Show all tags">+${tab.tags.length - 1}</span>` : ''}${costText(costOf(tab)) ? `<span class="cost-chip" title="${escapeHtml(costTitle(costOf(tab), tab))}">${escapeHtml(costText(costOf(tab)))}</span>` : ''}${[tab, ...folded].some(t => t.attention) ? '<span class="attn"></span>' : ''}${backgroundMarkHtml(tab)}${tabPullChip(tab)}${activity}${stop}${lock.atEnd}</span>
    ${tab.setAside ? `<span class="tab-eye">${ICONS.setAside}</span>` : ''}
  </button>${tabPullLine(tab)}${ownLine || !showsLine(tab) ? ownLine : `<div class="agent-line ${escapeHtml(/** @type {AgentInfo} */ (tab.agent).state)}" data-tab="${escapeHtml(tab.id)}" title="${escapeHtml(/** @type {AgentInfo} */ (tab.agent).line)}">${escapeHtml(/** @type {AgentInfo} */ (tab.agent).line)}</div>`}${backgroundRowsHtml(tab)}`;
}

/**
 * A workspace's terminals in the list, in their order: a hidden one (panes.js setAsideTab) stays in its place, dimmed,
 * with Hide's dotted screen; a click on it shows it again (research/mockups/hide-terminal A). What a
 * terminal started comes right under it (js/workerrows.js): workers, terminals it opened, an agent its chat's prompt opened.
 * After them, Git, To do and the Notepad pages sent there, unless only the Windows group lists them.
 * @param {Workspace} ws
 * @param {string} [childBadge] the badge's size of what a terminal started
 * @param {boolean} [withTools]
 */
function treeHtml(ws, childBadge, withTools = toolsUnderTerminals()) {
  const tabs = tabsOf(ws);
  if (!tabs.length && !(withTools && toolsOf(ws).length)) return '<div class="tab-empty">No terminals</div>';
  const inFocus = isFocusView(ws);
  // In Focus as in the strip over the terminal: what one in a window of its own started stands on its own.
  const listed = inFocus ? startedFamilies(tabs).map(f => ({ tab: f.tab, workers: f.children })) : families(tabs, starterOf);
  return listed.map(f => familyHtml(f, (tab, child, folded, fold) => tabRowHtml(tab, ws, child, inFocus ? folded : [], fold, childBadge))).join('') + (withTools ? toolRowsHtml(ws, pageInFront()) : '');
}

/**
 * A workspace in Agentic (js/agenticpane.js).
 * @param {Workspace} ws
 * @param {number} i its place in the list
 */
function balloonOf(ws, i) {
  return balloonHtml(ws, {
    front: isInFront(ws), keys: keysOf(i), waiting: waitingIn(ws),
    rowHtml: (tab, folded) => tabRowHtml(tab, ws, false, folded),
    rest: () => workspacePullLine(ws, true) + (toolsUnderTerminals() ? toolRowsHtml(ws, pageInFront()) : '') + runRowsHtml(ws),
  });
}

/** @param {Workspace} ws */
const isInFront = ws => ws.id === state.activeId && !newWorkspaceInFront();
/** The keys that go to a workspace: the first nine have some. @param {number} i */
const keysOf = i => (i < NUMBERED ? `Ctrl+Alt+${i + 1}` : '');

/** A tab name keeps at least this much room before its tags collapse to the first one and "+N". */
const MIN_NAME_WIDTH = 72;

/**
 * Shows every tag when they fit next to the name, otherwise only the first tag and a "+N" dropdown.
 * @param {HTMLElement} root
 */
function fitTags(root) {
  for (const row of root.querySelectorAll('.tab-row')) {
    if (!row.querySelector('.more-tags')) continue;
    row.classList.remove(COLLAPSED);
    const name = find(row, ROW_NAME);
    if (name.clientWidth < Math.min(name.scrollWidth, MIN_NAME_WIDTH)) row.classList.add(COLLAPSED);
  }
}

/** What a row leaves out so its name keeps room: the pull request's number, then tags. @param {HTMLElement} root */
function fitRows(root) {
  fitPulls(root);
  fitTags(root);
}

/**
 * @param {Tab} tab
 * @param {HTMLElement} anchor
 */
function openTagsMenu(tab, anchor) {
  showMenu([
    ...tab.tags.map(t => ({
      label: t,
      icon: `<span class="ws-swatch" style="background:${tagColor(t)}"></span>`,
      action: () => openPalette({ query: `tag:${t} ` }),
    })),
    SEPARATOR,
    { label: 'Edit tags', icon: ICONS.tag, action: () => openTagPicker(tab, anchor) },
  ], anchor, { className: 'tags-menu' });
}

/**
 * Handles a click on a row's "+N"; true when it was one.
 * @param {MouseEvent} e
 */
function onMoreTagsClick(e) {
  const more = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-more-tags]'));
  if (!more) return false;
  openTagsMenu(/** @type {Tab} */ (state.tabs.get(
    /** @type {string} */ (/** @type {HTMLElement} */ (more.closest('[data-tab]')).dataset.tab))), more);
  return true;
}

export function render() {
  // A name being typed in the list stays: finishing it draws the list again.
  if (list.contains(document.activeElement) && document.activeElement?.classList.contains(RENAME_INPUT_CLASS)) return;
  document.body.classList.toggle(NO_WORKSPACES, !state.workspaces.length);
  // Patched, not replaced: the row under the pointer keeps its hover while spinners elsewhere redraw the list.
  keepingTyped(list, () => keepingFocus(list, () => patchHtml(list, listHtml())));
  renderRail();
  renderCrumb();
  fitRows(list);
  if (flyout.classList.contains(SHOWN)) {
    showFlyout(/** @type {HTMLElement | null} */ (rail.querySelector(`[data-ws="${flyout.dataset.ws}"]`)));
  }
}

/**
 * The list: this PC's workspaces, or with paired computers a tree by computer, This PC first (each computer's
 * workspaces under it: js/remotepc.js).
 */
function listHtml() {
  if (slidersOn()) return slidersHtml(SLIDER_LOOK) + groupsHtml(pageInFront(), SLIDER_CHILD_BADGE);
  const workspaces = state.workspaces.map(workspaceHtml).join('') + newWorkspaceDraftHtml();
  if (!pairedCount()) return workspaces + groupsHtml(pageInFront());
  const open = !state.sidebar.localFolded;
  return `<div class="mc-list"><div class="mc-item"><button class="ws-row mc-row${open ? ' open' : ''}" data-machine="${THIS_PC}" aria-expanded="${open}">
      <span class="ws-chev">${CHEVRON}</span><span class="mc-icon">${machineIcon(thisKind())}</span><span class="mc-name">This PC</span>
    </button>${open ? `<div class="mc-tree">${workspaces}</div>` : ''}</div>${computersHtml()}</div>${groupsHtml(pageInFront())}`;
}

/**
 * A workspace's row, and its terminals and team runs under it while it's open.
 * @param {Workspace} ws
 * @param {number} i its place in the list (the first nine have keys)
 */
function workspaceHtml(ws, i) {
  if (isAgenticView(ws)) return balloonOf(ws, i);
  const active = isInFront(ws);
  // Each workspace stays open or closed as the user left it, active or not (saved with the workspace).
  const open = !ws.collapsed;
  const unread = unreadCount(ws);
  const waiting = open ? 0 : waitingIn(ws);
  return `<div class="ws-item" data-ws="${escapeHtml(ws.id)}">
      <div class="ws-row${active ? ' active' : ''}${open ? ' open' : ''}${unread ? ' unread' : ''}" data-ws="${escapeHtml(ws.id)}" style="--ws-color:${cssColor(ws.color)}" role="button" tabindex="-1" draggable="true"${keysOf(i) ? ` title="${keysOf(i)}"` : ''}>
        <button class="ws-chev" data-collapse="${escapeHtml(ws.id)}" title="${open ? 'Hide tabs' : 'Show tabs'}" tabindex="-1">${CHEVRON}</button>
        <span class="ws-dot" style="background:${cssColor(ws.color)}"></span>
        <span class="ws-name">${escapeHtml(ws.name)}</span>${workspaceWorktreeMarkHtml(ws)}${isMarked(workspaceList(ws)) ? markHtml('data-note-ws', ws.id, workspaceHover(ws), ws.tasks) : ''}
        <span class="ws-end">${costMode() === costDisplay.cost && workspaceCost(ws) >= 0.005 ? `<span class="ws-cost" title="What this workspace’s agents have cost so far">${dollars(workspaceCost(ws))}</span>` : ''}
        ${workspacePullChip(ws, open)}${!open && hasAttention(ws) ? '<span class="attn"></span>' : ''}${!open ? wsActivityHtml(ws) : ''}${waiting ? countCircleHtml(COUNT_KIND.needs, waiting, `${waiting} in its team runs need${waiting === 1 ? 's' : ''} you`) : ''}
        <button class="ws-new" data-new-in="${escapeHtml(ws.id)}" title="New terminal, agent or team run here" tabindex="-1">${ICONS.rowPlus}</button></span>
      </div>
      ${workspacePullLine(ws, open)}${open ? `<div class="tab-tree">${treeHtml(ws)}${runRowsHtml(ws)}</div>` : ''}
    </div>`;
}

/** The badge's size of what a terminal started, there and in the groups under them. */
const SLIDER_CHILD_BADGE = BADGE_SIZE.small;
/** This PC's workspaces in the sliders (js/sidebarslider.js): the mark after a name, a workspace's rows as the list has them. */
const SLIDER_LOOK = {
  mark: (/** @type {Workspace} */ ws) => workspacePullChip(ws, true) + wsActivityHtml(ws),
  pane: (/** @type {Workspace} */ ws) => workspacePullLine(ws, true) + treeHtml(ws, SLIDER_CHILD_BADGE) + runRowsHtml(ws),
  balloons: () => state.workspaces.map(balloonOf).join(''),
};

/** The rail: each workspace's two letters, then New workspace. */
function renderRail() {
  const letters = workspaceLetters(state.workspaces.map(ws => ws.name));
  const html = state.workspaces.map((ws, i) => `
    <button class="rail-tile${ws.id === state.activeId && !newWorkspaceInFront() ? ' active' : ''}${unreadCount(ws) ? ' unread' : ''}" data-ws="${escapeHtml(ws.id)}" draggable="true" style="--c:${cssColor(ws.color)}" aria-label="${escapeHtml(ws.name)}${unreadCount(ws) ? `, ${unreadCount(ws)} unread` : ''}">
      ${escapeHtml(letters[i])}
      ${wsActivityHtml(ws, 'rail-activity')}${hasAttention(ws) ? '<span class="attn"></span>' : ''}
    </button>`).join('') + `<button class="rail-add${newWorkspaceInFront() ? ' active' : ''}" title="New workspace (Ctrl+Shift+N)">${RAIL_PLUS}</button>`;
  keepingFocus(rail, () => patchHtml(rail, html));
}

/** The title bar's crumb: the workspace (or team run) on screen, while the sidebar is closed. */
function renderCrumb() {
  const ws = wsById(state.activeId);
  if (ws) {
    find(crumb, '.crumb-dot').style.background = ws.color;
    const run = runInFront(), page = newWorkspaceInFront() ? NEW_WORKSPACE : settingsInFront() ? SETTINGS_NAME : '';
    find(crumb, '.crumb-name').textContent = run?.name ?? (page || ws.name);
    const n = tabsOf(ws).length;
    find(crumb, '.crumb-count').textContent = run ? 'Team run' : page ? '' : `${n} tab${n === 1 ? '' : 's'}`;
  }
}

// The sidebar width changes while dragging its edge or animating open.
// Fitting changes layout inside the observed element, so it runs in the next frame (no observer loop).
let fitFrame = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(fitFrame);
  fitFrame = requestAnimationFrame(() => fitRows(list));
}).observe(list);

let frame = 0;
const renderSoon = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(render);
};
// The sidebar's own event: its groups changed. The schedules: the Coming up group names the next ones.
for (const event of [EVENTS.workspaces, EVENTS.tab, EVENTS.tags, EVENTS.focus, EVENTS.teams, EVENTS.teamPage, EVENTS.newWorkspacePage, EVENTS.settingsPage, EVENTS.machines, EVENTS.computers, EVENTS.sidebar, EVENTS.schedules, EVENTS.scheduleClock, EVENTS.draft]) on(event, renderSoon);
// Without a terminal: what's pinned to the rows changed (one terminal's is its title bar's).
on(EVENTS.titlePins, (/** @type {Tab | undefined} */ tab) => { if (!tab) renderSoon(); });

/**
 * The settings the rows show, as one value to compare: agent cost, the activity line, background tasks, the spinner,
 * listening ports (gitstatus.js), and which hosts count as production or staging (environments.js).
 */
const shownSettings = () => {
  const { agents, interface: ui, terminal, safety } = state.settings;
  return JSON.stringify([costMode(), agents.line, agents.tasksInSidebar, ui.showActivity, ui.workspaceSlider, ui.sidebarPulls, ui.recentlyClosedRows, ui.windowsUnderTerminals, ui.windowPlaceInline, ui.draftMark, terminal.ports, safety.environments]);
};
// Settings change often in the background (saves of the window's state, the cost ledger): drawn again only when one the
// rows show did, so focus, a click under way and a menu's row stay as they are otherwise.
let shownBefore = '';
on(EVENTS.settings, () => {
  const now = shownSettings();
  if (now === shownBefore) return;
  shownBefore = now;
  renderSoon();
});

// ---- Rail flyout ----

/** @param {HTMLElement | null} tile */
function showFlyout(tile) {
  if (!tile || state.sidebar.open) return hideFlyout();
  const ws = wsById(tile.dataset.ws);
  if (!ws) return hideFlyout();
  const i = state.workspaces.indexOf(ws);
  flyout.dataset.ws = ws.id;
  patchHtml(flyout, `<div class="fly-head"><span class="ws-dot" style="background:${cssColor(ws.color)}"></span>${escapeHtml(ws.name)}
      ${i < NUMBERED ? `<span class="fly-key"><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>${i + 1}</kbd></span>` : ''}</div>
    ${treeHtml(ws, undefined, true)}`); // no groups beside it
  const r = tile.getBoundingClientRect();
  flyout.style.left = `${r.right + 10}px`;
  flyout.style.top = `${Math.min(r.top - 6, innerHeight - flyout.offsetHeight - 8)}px`;
  flyout.classList.add(SHOWN);
  fitRows(flyout);
}

function hideFlyout() {
  flyout.classList.remove(SHOWN);
}

// ---- Workspace menu and rename ----

/**
 * @param {Workspace} ws
 * @param {import('./popups.js').Anchor} at
 */
export const openWorkspaceMenu = (ws, at) => showMenu(workspaceMenuItems(ws), at);

/** What starts a terminal by hand. In Agentic only the chat's agent does; what its balloon shows stands there. @param {Workspace} ws @returns {import('./popups.js').MenuEntry[]} */
const startMenuItems = ws => (isAgenticView(ws) ? [{ label: 'Show in balloons', icon: ICONS.workspaces, submenu: () => partMenuItems(ws) }] : [
  { label: 'New terminal here', icon: ICONS.plus, panel: (row, beside) => openNewMenu(row, ws.id, beside) },
  { label: 'New default terminal here', icon: ICONS.terminal, action: () => newTab({ wsId: ws.id }) },
]);

/** A balloon's own menu: what it shows, which stays open while it's ticked. @param {Workspace} ws @param {HTMLElement} button */
const openBalloonMenu = (ws, button) => showStayingMenu(() => [
  ...partMenuItems(ws), SEPARATOR,
  { label: RENAME_LABEL, icon: ICONS.rename, action: () => { closeAll(); beginWorkspaceRename(ws); } },
  { label: CLOSE_WORKSPACE_LABEL, icon: ICONS.trash, danger: true, action: () => { closeAll(); askCloseWorkspace(ws); } },
], button);

/**
 * A workspace's menu entries (exported for the tests).
 * @param {Workspace} ws
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function workspaceMenuItems(ws) {
  return [
    ...startMenuItems(ws),
    { label: 'Start a team run here', icon: TEAM_ICON, action: () => emit(EVENTS.startRun, ws.id) },
    ...worktreeMenuItems(ws),
    ...asideMenuItems(ws),
    { label: RENAME_LABEL, icon: ICONS.rename, action: () => beginWorkspaceRename(ws) },
    { label: NOTE_LABEL, icon: ICONS.todo, action: () => openTodo(workspaceList(ws)) },
    ...(repoOf(ws.cwd) ? [{ label: GIT_LABEL, icon: ICONS.gitLogo, hint: '<kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>G</kbd>', action: () => emit(EVENTS.openGit, { folder: ws.cwd }) }] : []),
    { label: 'Export layout', icon: ICONS.move, disabled: !tabsOf(ws).length, title: tabsOf(ws).length ? '' : 'No terminals to export', action: () => exportLayout(ws) },
    ...(tabsOf(ws).some(isAgentWorking) ? [{ label: 'Stop all agents here', icon: ICONS.stop, action: () => stopAllAgents(ws) }] : []),
    ...viewsFor(ws).filter(view => view !== viewOf(ws)).map(view => ({ label: `Show in ${WORKSPACE_VIEW_LABEL[view]}`, icon: ICONS.tabs, action: () => setWorkspaceView(ws, view) })),
    { label: 'Move terminals to tabs', icon: ICONS.tabs, disabled: tabsOf(ws).length < 2 || allInTabs(ws), title: tabsOf(ws).length < 2 ? 'Only one terminal here' : allInTabs(ws) ? 'They are all tabs already' : '', action: () => moveAllToTabs(ws) },
    {
      label: 'Colour', icon: ICONS.palette,
      submenu: () => WORKSPACE_COLORS.map((color, i) => ({
        label: COLOR_NAMES[i],
        icon: `<span class="ws-swatch" style="background:${color}"></span>`,
        picked: color === ws.color, pickHint: '<span class="menu-current">current</span>',
        action: () => setWorkspaceColor(ws, color),
      })),
    },
    backgroundMenuItem(ws),
    SEPARATOR,
    { label: CLOSE_WORKSPACE_LABEL, icon: ICONS.trash, danger: true, action: () => askCloseWorkspace(ws) },
  ];
}

/** @param {Workspace} ws */
function beginWorkspaceRename(ws) {
  if (!state.sidebar.open) setSidebarOpen(true);
  delete state.sidebar.localFolded;
  render();
  if (slidersOn() && !workspaceNameIn(list, ws.id)) {
    // One workspace at a time shows only the open one's name (js/sidebarslider.js): this one opens first.
    switchWorkspace(ws.id);
    render();
  }
  const name = workspaceNameIn(list, ws.id);
  if (name) editWorkspaceName(name, ws, render);
}

// ---- Events ----

for (const toggle of toggles) toggle.addEventListener('click', toggleSidebar);
byId('ws-add').addEventListener('click', () => openNewWorkspace());

/**
 * The hover of a workspace's mark: its note's first line, then its open tasks.
 * @param {Workspace} ws
 */
const workspaceHover = ws => [...(ws.note?.text ? [`Workspace note: ${firstLine(ws.note.text)}`] : []), ...hoverLines(ws.tasks)].join('\n');

/**
 * A note icon in the list: opens the note it stands for (a terminal's own, its host's or its workspace's).
 * @param {MouseEvent} e
 */
function onNoteClick(e) {
  const mark = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-note-ws], [data-note-tab]'));
  if (!mark) return false;
  if (mark.dataset.noteWs) {
    openTodo(workspaceList(/** @type {Workspace} */ (wsById(mark.dataset.noteWs))));
    return true;
  }
  const tab = /** @type {Tab} */ (state.tabs.get(/** @type {string} */ (mark.dataset.noteTab)));
  const list = markedList(tab);
  if (list) openTodo(list);
  return true;
}

/** @param {MouseEvent} e */
function onTabClick(e) {
  if (onRowPinClick(e)) return true;
  const port = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-port]'));
  if (port) {
    openPort(/** @type {string} */ (port.dataset.port));
    return true;
  }
  const stop = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-stop]'));
  if (stop) {
    stopAgent(/** @type {Tab} */ (state.tabs.get(/** @type {string} */ (stop.dataset.stop))));
    return true;
  }
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-tab]'));
  if (!row) return false;
  const tab = state.tabs.get(/** @type {string} */ (row.dataset.tab));
  focusTab(tab);
  // A subagent's or background task's row: the task viewer shows it.
  const key = row.getAttribute(TASK_KEY_ATTR);
  if (tab && key) {
    unclear(tab, key);
    openTaskViewer(tab, key);
  } else {
    flashPickedTab(tab);
  }
  return true;
}

for (const rows of [list, flyout]) fullNamesInRows(rows, `.tab-row:is([data-tab], [${TOOL_ROW}], [${GO.tab}], [data-pc-terminal])`, ROW_NAME);

wireOwnGroups(list);
for (const type of ['pointerover', 'mouseleave', 'focusin', 'focusout']) list.addEventListener(type, lightAgent);
list.addEventListener('click', e => {
  if (onPullClick(e) || onWindowClick(e) || onToolClick(e) || onSliderClick(e) || onNewWorkspaceDraftClick(e)) return;
  if (targetOf(e).closest('[data-machine]')) {
    state.sidebar.localFolded = !state.sidebar.localFolded || undefined;
    render();
    persist();
    return;
  }
  const chev = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-collapse]'));
  if (chev) {
    const ws = wsById(chev.dataset.collapse);
    if (ws) {
      ws.collapsed = !ws.collapsed;
      render();
      persist();
    }
    return;
  }
  const newIn = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-new-in]'));
  if (newIn) return openNewMenu(newIn, newIn.dataset.newIn);
  if (onBackgroundMarkClick(e, render) || onWorkerFoldClick(e, render) || onGroupClick(e) || onRunClick(e) || onNoteClick(e) || onMoreTagsClick(e) || onAgenticClick(e, { render, menu: openBalloonMenu }) || onTabClick(e)) return;
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(WS_ROW));
  if (row && !targetOf(e).closest('input')) goToWorkspace(/** @type {string} */ (row.dataset.ws));
});
/** What a terminal's row has with a click of its own: a double-click there isn't the row's. */
const ROW_CONTROLS = `[data-port], [data-stop], [data-note-tab], [data-more-tags], [data-pull], [data-row-pin], [${BACKGROUND_MARK_ATTR}], [${WORKER_FOLD_ATTR}]`;

/**
 * A double-click on a terminal's row renames it there. Not one in a window of its own: the clicks go to that window,
 * which takes the keys (its menu here still has Rename).
 * @param {MouseEvent} e
 */
function onTabDoubleClick(e) {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('.tab-row[data-tab]'));
  const tab = row && !targetOf(e).closest(ROW_CONTROLS) ? state.tabs.get(/** @type {string} */ (row.dataset.tab)) : undefined;
  if (tab && !tab.team && !tab.detached) beginRename(tab, RENAME_IN.sidebar);
}

list.addEventListener('dblclick', e => {
  onTabDoubleClick(e);
  // Not a slider's name: a click there opens its list.
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('.ws-name')?.closest(WS_ROW));
  // Nor New workspace's row, which has no name to change yet.
  if (row?.dataset.ws) beginWorkspaceRename(/** @type {Workspace} */ (wsById(row.dataset.ws)));
});
list.addEventListener('contextmenu', e => {
  // A name being edited in its row gets the text menu (js/browsermenu.js), not the row's.
  if (targetOf(e).closest('input, textarea')) return;
  e.preventDefault();
  if (onToolMenu(e) || onRunMenu(e) || onGroupMenu(e) || onSliderMenu(e)) return;
  // Anywhere on a slider's row is its name's.
  const on = barMenuTarget(e) ?? targetOf(e);
  if (on.closest('[data-machine]')) {
    showMenu([...kindMenu(THIS_PC), { label: 'Add a computer', icon: ICONS.plus, action: addComputer }], { x: e.clientX, y: e.clientY });
    return;
  }
  const tabRow = /** @type {HTMLElement | null} */ (on.closest('[data-tab]'));
  if (tabRow) return openTabMenu(/** @type {Tab} */ (state.tabs.get(/** @type {string} */ (tabRow.dataset.tab))),
    // At a balloon's foot stands its agent, not its name: that is in its title bar.
    { x: e.clientX, y: e.clientY }, tabRow.matches('.ag-foot') ? RENAME_IN.header : RENAME_IN.sidebar);
  const row = /** @type {HTMLElement | null} */ (on.closest('[data-ws]'));
  if (row) openWorkspaceMenu(/** @type {Workspace} */ (wsById(row.dataset.ws)), { x: e.clientX, y: e.clientY });
});

/** A click on a workspace's name or tile. @param {string} id */
function goToWorkspace(id) {
  leaveTools(id);
  switchWorkspace(id);
}

rail.addEventListener('click', e => {
  if (targetOf(e).closest('.rail-add')) return openNewWorkspace();
  const tile = /** @type {HTMLElement | null} */ (targetOf(e).closest(RAIL_TILE));
  if (tile) {
    goToWorkspace(/** @type {string} */ (tile.dataset.ws));
    hideFlyout();
  }
});
rail.addEventListener(MOUSE_OVER, e => {
  const tile = /** @type {HTMLElement | null} */ (targetOf(e).closest(RAIL_TILE));
  if (tile) showFlyout(tile);
});
rail.addEventListener('contextmenu', e => {
  e.preventDefault();
  const tile = /** @type {HTMLElement | null} */ (targetOf(e).closest(RAIL_TILE));
  if (tile) {
    hideFlyout();
    openWorkspaceMenu(/** @type {Workspace} */ (wsById(tile.dataset.ws)), { x: e.clientX, y: e.clientY });
  }
});
sidebar.addEventListener('mouseleave', e => {
  if (!flyout.contains(/** @type {Node | null} */ (e.relatedTarget))) hideFlyout();
});
flyout.addEventListener('mouseleave', e => {
  if (!sidebar.contains(/** @type {Node | null} */ (e.relatedTarget))) hideFlyout();
});
flyout.addEventListener('click', e => {
  if (onPullClick(e) || onMoreTagsClick(e) || onBackgroundMarkClick(e, render) || onWorkerFoldClick(e, render)) return;
  if (onToolClick(e) || onNoteClick(e) || onTabClick(e)) hideFlyout();
});

// ---- Keyboard ----

/** The sidebar's form on screen: the list, or the icon rail. */
const shownForm = () => find(sidebar, state.sidebar.open ? SIDE_OPEN : SIDE_RAIL);
addPanel({ el: sidebar, focusFirst: () => firstRow(shownForm())?.focus() });
sidebar.addEventListener('keydown', e => {
  if (!sidebarKey(e, restoreFocus)) return;
  e.preventDefault();
  e.stopPropagation();
});

// The toggles must not take keyboard focus from the terminal.
for (const toggle of toggles) toggle.addEventListener('mousedown', e => e.preventDefault());

// ---- Width (drag the gap between the sidebar and the terminals) ----

/** Its narrowest (and first) width, and its widest. */
const MIN_WIDTH = 236;
const MAX_WIDTH = 480;
const gap = byId('sidebar-gap');

function applyWidth() {
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(state.sidebar.width ?? MIN_WIDTH)));
  sidebar.style.setProperty('--sidebar-width', `${width}px`);
}

gap.addEventListener('pointerdown', e => {
  if (!state.sidebar.open || e.button !== 0) return;
  e.preventDefault();
  document.body.classList.add(RESIZING);
  const { left, right } = sidebar.getBoundingClientRect();
  const grab = e.clientX - right; // the grabbed point stays under the pointer (no jump on the first move)
  dragPointer(gap, e, ev => {
    state.sidebar.width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, ev.clientX - grab - left));
    applyWidth();
    scheduleFit();
  }, () => {
    document.body.classList.remove(RESIZING);
    persist();
    restoreFocus();
  });
});

// A double-click puts it back to its narrowest.
gap.addEventListener('dblclick', () => {
  if (!state.sidebar.open) return;
  state.sidebar.width = MIN_WIDTH;
  applyWidth();
  scheduleFit();
  persist();
});

// Terminals change size while the sidebar animates open or closed; refit when it settles.
sidebar.addEventListener('transitionend', e => {
  if (isWidthReached(e)) scheduleFit();
});

export function initSidebar() {
  overlayScrollbar(list, () => slidersHeight(list));
  applyMode();
  applyWidth();
  render();
  // Its branch marks are drawn in screen pixels: another scale needs them drawn again.
  onScaleChange(globalThis, render);
}
