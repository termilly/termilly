// @ts-check
// The code blocks in a chat's replies: which step each is at, its versions and its runs, the panel beside the chat, and
// what their buttons do. js/codehtml.js draws them.

import { state } from './store.js';
import { SETTING_VALUES, COMPACT_KIND } from './constants.js';
import { blocksIn, codeText, isOneLine } from './codeblocks.js';
import { versionsIn, changesOf, countsOf } from './codeversions.js';
import { codeSteps } from './codesteps.js';
import { codeHtml, besideHtml, CODE_BLOCK, CODE_ID, CODE_DO, DO } from './codehtml.js';
import { codeMenu } from './codemenu.js';
import { planFor, runCode, showRun, stopRun } from './coderun.js';
import { showMenu } from './popups.js';
import { copyOut } from './textmenu.js';
import { showToast } from './toasts.js';
import { COPIED } from './ui.js';
import { fragmentOf, patchChildren } from './patchdom.js';

/** @typedef {import('./compactsteps.js').CompactLine} CompactLine */
/** @typedef {import('./codeblocks.js').CodeBlock} CodeBlock */
/** @typedef {import('./chatlinktext.js').TextLink} TextLink */
/** @typedef {import('./codehtml.js').CodeView} CodeView */
/** @typedef {{ id: string, block: CodeBlock, name: string, lines: string[] }} Placed */
/** @typedef {{ added: number, removed: number, changes: import('./codeversions.js').Change[] }} Compared */
/**
 * One chat's code: the session it's of, its steps, the blocks and versions of the lines last drawn, its runs and links,
 * and how to draw the chat again.
 * @typedef {{ session: string | null, steps: ReturnType<typeof codeSteps>, from: CompactLine[], blocks: Placed[], before: Map<string, Placed>, runs: Map<string, import('./coderun.js').CodeRun>, links: Map<string, TextLink[]>, redraw: () => void }} ChatCode
 */

const { codeStep: STEP, codeBar: BAR } = SETTING_VALUES;
const COPY_SOURCE = 'Chat';
/** The panel, and its class on the chat's view while it's there. */
const PANEL = 'cv-code-beside';
const WITH_PANEL = 'with-code';
/** What opens a code block; a reply without it has none. */
const MARKS = /```|~~~/;
/** @type {readonly TextLink[]} */
const NO_LINKS = Object.freeze([]);
const ESCAPE = 'Escape';

/** @type {WeakMap<Tab, ChatCode>} */
const chats = new WeakMap();
/** Each line's blocks: a line is read once. @type {WeakMap<CompactLine, Placed[]>} */
const read = new WeakMap();
/** What changed in each new version, against the one before it. @type {WeakMap<Placed, { before: Placed, compared: Compared }>} */
const comparisons = new WeakMap();

const startsAt = () => (STEP.all.includes(state.settings.agents.codeStart) ? state.settings.agents.codeStart : STEP.default);
/** How long a collapsed block's title bar is. */
export const codeBarNow = () => (BAR.all.includes(state.settings.agents.codeBar) ? state.settings.agents.codeBar : BAR.default);
/** Whether a chat has a code block open beside it. @param {Element | null | undefined} chat its view */
export const hasCodeBeside = chat => !!chat?.classList.contains(WITH_PANEL);

/** @param {CompactLine} line */
function placedIn(line) {
  const had = read.get(line);
  if (had) return had;
  const placed = line.kind === COMPACT_KIND.reply && MARKS.test(line.text)
    ? blocksIn(line.text).map((block, i) => ({ id: `${line.key}:${i}`, block, name: block.name, lines: block.lines })) : [];
  read.set(line, placed);
  return placed;
}

/** The chat's code, with the blocks its lines have now. @param {Tab} tab @returns {ChatCode} */
function codeOf(tab) {
  const session = tab.compact?.session ?? null, lines = tab.compact?.lines ?? [];
  let code = chats.get(tab);
  if (!code || code.session !== session) {
    code = { session, steps: codeSteps(), from: [], blocks: [], before: new Map(), runs: new Map(), links: new Map(), redraw: () => {} };
    chats.set(tab, code);
  }
  const from = lines.filter(line => placedIn(line).length);
  if (from.length !== code.from.length || from.some((line, i) => line !== code.from[i])) {
    const blocks = from.flatMap(placedIn);
    Object.assign(code, { from, blocks, before: versionsIn(blocks) });
    const ids = new Set(blocks.map(b => b.id));
    for (const id of code.links.keys()) if (!ids.has(id)) code.links.delete(id);
  }
  return code;
}

/** @param {Placed} placed @param {Placed | undefined} before @returns {Compared} */
function comparedWith(placed, before) {
  if (!before) return { added: 0, removed: 0, changes: [] };
  const had = comparisons.get(placed);
  if (had?.before === before) return had.compared;
  const changes = changesOf(before.lines, placed.lines), compared = { ...countsOf(changes), changes };
  comparisons.set(placed, { before, compared });
  return compared;
}

/** All versions of a block, oldest first. @param {ChatCode} code @param {string} id */
function versionsOf({ blocks, before }, id) {
  const firstOf = (/** @type {string} */ of) => {
    let first = of;
    for (let was = before.get(first); was; was = before.get(first)) first = was.id;
    return first;
  };
  const first = firstOf(id);
  return blocks.filter(b => firstOf(b.id) === first).map(b => b.id);
}

/** @param {Tab} tab @param {ChatCode} code @param {Placed} placed @returns {CodeView} */
function viewOf(tab, code, placed) {
  const { id, block } = placed, before = code.before.get(id);
  return {
    id, block, step: code.steps.stepOf(placed, code.blocks, startsAt()), whole: code.steps.isWhole(id),
    before: before?.block ?? null, ...comparedWith(placed, before), comparing: !!before && code.steps.isComparing(id),
    run: code.runs.get(id)?.stands ?? null, runs: !!planFor(tab, block), links: code.links.get(id) ?? [...NO_LINKS], linksBefore: (before && code.links.get(before.id)) ?? [...NO_LINKS], versions: [],
  };
}

/** What js/compactlines.js draws a chat's code blocks with. @param {Tab} tab @returns {import('./compactsteps.js').ReplyCode} */
export function replyCode(tab) {
  const code = codeOf(tab);
  return {
    madeFrom: line => placedIn(line).map(placed => {
      const { step, whole, comparing, run, runs, added, removed } = viewOf(tab, code, placed);
      return [step, whole, comparing, run, runs, code.before.get(placed.id)?.id, added, removed].join();
    }).join(';'),
    html(line, index, links) {
      const placed = placedIn(line)[index];
      if (!placed) return '';
      code.links.set(placed.id, links);
      return codeHtml(viewOf(tab, code, placed), line.text.slice(placed.block.from, placed.block.to));
    },
  };
}

/** Draws the panel beside the chat, or takes it away. @param {Tab} tab @param {HTMLElement} chat its view */
export function drawCodeBeside(tab, chat) {
  const code = codeOf(tab), id = code.steps.besideId(code.blocks, startsAt());
  const placed = code.blocks.find(b => b.id === id);
  const panel = /** @type {HTMLElement | null} */ (chat.querySelector(`:scope > .${PANEL}`));
  chat.classList.toggle(WITH_PANEL, !!placed);
  if (!placed) {
    panel?.remove();
    return;
  }
  const html = besideHtml({ ...viewOf(tab, code, placed), versions: versionsOf(code, placed.id) });
  const shown = panel ?? chat.appendChild(buildPanel(tab, chat));
  if (drawn.get(shown) === html) return;
  const same = shown.dataset.shows === placed.id;
  if (same) patchChildren(shown, fragmentOf(chat.ownerDocument, html));
  else shown.replaceChildren(fragmentOf(chat.ownerDocument, html));
  shown.dataset.shows = placed.id;
  drawn.set(shown, html);
}
/** What each panel was last drawn from. @type {WeakMap<HTMLElement, string>} */
const drawn = new WeakMap();

/** @param {Tab} tab @param {HTMLElement} chat */
function buildPanel(tab, chat) {
  const panel = chat.ownerDocument.createElement('div');
  panel.className = PANEL;
  // Only from inside it: in the prompt box Esc is the agent's.
  panel.addEventListener('keydown', e => {
    if (e.key !== ESCAPE) return;
    e.preventDefault();
    e.stopPropagation();
    const code = codeOf(tab);
    if (panel.dataset.shows) code.steps.go(panel.dataset.shows, STEP.card, code.blocks, startsAt());
    code.redraw();
  });
  return panel;
}

/** @param {ChatCode} code @param {Tab} tab @param {Placed} placed */
async function run(code, tab, placed) {
  const started = await runCode(tab, placed.block, () => {
    if (started && !started.stands && code.runs.get(placed.id) === started) code.runs.delete(placed.id);
    code.redraw();
  });
  if (!started) return;
  code.runs.set(placed.id, started);
  code.redraw();
}

/** @param {Tab} tab @param {Element} target a click's @param {() => void} redraw @returns {boolean} whether it was a code block's button */
export function clickCode(tab, target, redraw) {
  const button = /** @type {HTMLElement | null} */ (target.closest?.(`[${CODE_DO}]`));
  const id = button?.closest(`[${CODE_ID}]`)?.getAttribute(CODE_ID);
  if (!button || !id) return false;
  const code = codeOf(tab), placed = code.blocks.find(b => b.id === id);
  if (!placed) return true;
  code.redraw = redraw;
  const chat = tab.compact?.el;
  /** Draws again; the block stays in sight, whatever its height is now. @param {() => void} change */
  const after = change => {
    change();
    redraw();
    chat?.querySelector(`${CODE_BLOCK}[${CODE_ID}="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const go = (/** @type {string} */ step, of = id) => after(() => code.steps.go(of, step, code.blocks, startsAt()));
  const [what, ...rest] = (button.getAttribute(CODE_DO) ?? '').split(':'), value = rest.join(':');
  const started = code.runs.get(id);
  /** @type {Record<string, () => void>} */
  const does = {
    [DO.step]: () => go(value),
    [DO.version]: () => go(STEP.beside, value),
    [DO.whole]: () => after(() => code.steps.flipWhole(id)),
    [DO.compare]: () => after(() => code.steps.flipComparing(id)),
    [DO.copy]: () => {
      copyOut(isOneLine(placed.block) ? codeText(placed.block).trim() : codeText(placed.block), COPY_SOURCE);
      showToast({ text: COPIED }, target.ownerDocument);
    },
    [DO.run]: () => { run(code, tab, placed); },
    [DO.show]: () => started && showRun(started),
    [DO.stop]: () => started && stopRun(started),
    [DO.menu]: () => showMenu(codeMenu(tab, viewOf(tab, code, placed), { go: step => go(step), all: step => after(() => code.steps.all(step, code.blocks)), run: () => { run(code, tab, placed); } }), button),
  };
  does[what]?.();
  return true;
}
