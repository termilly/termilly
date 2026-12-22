// @ts-check
// Implement's window, for To do tasks and GitHub issues alike, one or several: the agent that does the work,
// who reviews it, where it goes, its limits, and how and when it runs; beside it, the run plan says what Start does with that.
// A team is started from its own page (js/teamstart.js). It opens with the list's plan; presets fill it in, and the user saves their own. js/implementhtml.js draws it,
// js/implementsetup.js has its rules, js/implementjobs.js runs what it starts.

import { PAGE } from './protocol.js';
import { state, persist, newId, on, EVENTS } from './store.js';
import { modal } from './dialogs.js';
import { find, targetOf } from './dom.js';
import { showMenu, SIDE } from './popups.js';
import { showToast, TOAST } from './toasts.js';
import { askGitHub, gitHubOf } from './github.js';
import { agentKind } from './agentkinds.js';
import { modelNameOf, modelsOf, pickableAgents } from './agentpicker.js';
import { openBranchList } from './branchlist.js';
import { planLimits } from './plan.js';
import { timeOf } from './teamactivity.js';
import { agentsFor, cantImplement, crewAt, keepPlan, planSavedFor } from './todoactions.js';
import { attach, takeOff } from './todofiles.js';
import { findTask } from './todo.js';
import { ALLOW, GETS, RUN, fitPlan } from './todoplan.js';
import { LIMIT, LIMITS, LIMIT_NAMES, PRESET, PRESET_NAMES, START, fitSetup, presetSetup, sameSetup, savedPlan, settle, setupIn, setupOfPlan, within } from './implementsetup.js';
import { PASS_CHOICES, RUN_CHOICES, allowChoices, countWords, finishChoices, startChoices } from './implementwords.js';
import { TEAM_ROLE } from './constants.js';
import { loadTeams, memberById, teams } from './teamstate.js';
import { membersFor, pickOfMember } from './implementmembers.js';
import { pickMember } from './implementmemberpick.js';
import { openMember } from './teammembersopen.js';
import { afterReset, isTonight, nightAt } from './implementqueue.js';
import { AT, DO, MENU, TEXT, flowHtml, windowHtml } from './implementhtml.js';
import { MENU_CLASS, openNotes, openPresets } from './implementmenus.js';
import { gone, sourceOfIssues, sourceOfTasks } from './implementsource.js';
import { startJob } from './implementjobs.js';
import { addIssueTask } from './issueimplement.js';

/** @typedef {import('./implementwords.js').Draft} Draft */
/** @typedef {import('./implementwords.js').Choices} Choices */
/** @typedef {import('./implementsource.js').Source} Source */
/** @typedef {import('./implementsource.js').SourceItem} SourceItem */
/** @typedef {import('./implementsetup.js').Setup} Setup */
/** @typedef {import('./implementsetup.js').AgentPick} AgentPick */
/** @typedef {import('./implementsetup.js').LimitName} LimitName */
/** @typedef {import('./agentpickrules.js').PickModel} PickModel */

const DIALOG = 'implement';
/** What an issue's comments are attached to its task as. */
const COMMENTS_FILE = 'comments.md';
/** What ids of presets start with. */
const PRESET_ID = 'p';
const MAIN = '.im-main';

/** What the window keeps while it's open. */
class ImplementWindow {
  /** @type {Map<string, PickModel[]>} each agent's models, once they're read */
  #models = new Map();
  #starting = false;
  #error = '';

  /**
   * @param {HTMLElement} dialog
   * @param {(started: boolean | null) => void} close
   * @param {Source} source
   */
  constructor(dialog, close, source) {
    this.dialog = dialog;
    this.close = close;
    /** @type {Draft} */
    this.draft = {
      source, items: [...source.items], preset: PRESET.list, setup: this.#presetNow(PRESET.list, source), note: '',
      branch: source.items[0].branch, gets: new Set(source.gets.map(([key]) => key)),
    };
    dialog.addEventListener('click', e => this.#clicked(e));
    dialog.addEventListener('input', e => this.#typed(e));
    this.draw();
    void this.#learn();
    loadTeams();
  }

  /** The members came or changed: the builder and reviewers are the members they are now. */
  membersChanged() {
    const { source, items } = this.draft;
    this.draft.setup = fitSetup(this.draft.setup, there(source));
    for (const item of items) {
      const member = item.by?.member ? memberById(item.by.member) : null;
      if (member) item.by = pickOfMember(member);
      else delete item.by; // gone: it takes the rest's builder
    }
    this.draw();
  }

  /** What the window shows better once it's known: the models' names and efforts, and whether the repository is on GitHub. */
  async #learn() {
    const { source } = this.draft;
    const models = pickableAgents().map(async kind => {
      this.#models.set(kind, await modelsOf(kind).catch(() => []));
      // One agent can be slow to say: only the one shown waits for its own.
      if (kind === this.draft.setup.by.agent) this.draw();
    });
    const gitHub = source.git && source.gitHub === undefined ? gitHubOf(source.folder).then(status => {
      source.gitHub = status.available;
      this.draw();
    }) : null;
    await Promise.all([...models, gitHub]);
    this.draw();
  }

  /** What there is where the work goes. @param {AgentPick} by @param {Source} [source] */
  #where(by, source = this.draft.source) {
    return { git: source.git, server: !!source.server, gitHub: source.gitHub, resets: resetAt(by) !== null };
  }

  /** A preset's setup, as it can run here. @param {string} id @param {Source} [source] */
  #presetNow(id, source = this.draft.source) {
    const setup = fitSetup(presetSetup(id, listSetup(source), state.todo.presets ?? []), there(source));
    // A preset's limit that couldn't stop its agents would only say it does.
    setup.limits = { ...setup.limits };
    for (const name of LIMIT_NAMES) if (silentOn(name, [setup.by, ...setup.reviewers], setup.run)) delete setup.limits[name];
    return settle(setup, this.#where(setup.by, source));
  }

  /** @returns {import('./implementwords.js').Names} */
  #names() {
    const { by } = this.draft.setup;
    return {
      agent: kind => agentKind(kind).name, model: modelNameOf, member: pick => memberById(pick.member)?.name ?? '',
      startAt: start => (start === START.reset ? clock(resetAt(by) ?? Date.now()) : `${isTonight(Date.now()) ? 'Tonight' : 'Tomorrow'} at ${clock(nightAt(Date.now()))}`),
    };
  }

  /** The first agent set up here that doesn't say what a limit counts, so it couldn't stop it. @param {LimitName} name */
  #silentOn(name) {
    const { setup, items } = this.draft;
    return silentOn(name, [setup.by, ...setup.reviewers, ...items.flatMap(item => item.by ?? [])], setup.run);
  }

  /** The limits that can be set: those every agent here can be held to. */
  #limits() {
    return LIMIT_NAMES.filter(name => !this.#silentOn(name));
  }

  #presetName() {
    const { preset } = this.draft;
    const name = /** @type {Record<string, string>} */ (PRESET_NAMES)[preset] ?? state.todo.presets?.find(p => p.id === preset)?.name ?? PRESET_NAMES.list;
    return this.#changed() ? `${name} (changed)` : name;
  }

  /** Whether the setup shown isn't its preset's any more. */
  #changed() {
    return !sameSetup(this.draft.setup, this.#presetNow(this.draft.preset));
  }

  /** @returns {import('./implementhtml.js').Look} */
  #look() {
    const { setup, source } = this.draft;
    return {
      names: this.#names(), presetName: this.#presetName(), builders: membersFor(teams.members, agentsFor(source.ref), TEAM_ROLE.builder).length > 0, resets: resetAt(setup.by) !== null,
      reviews: crewAt(source.ref).length > 0, limits: this.#limits(), starting: this.#starting, error: this.#error,
    };
  }

  /** Draws it all again; where it was scrolled, and what the keys were on, stay. */
  draw() {
    const { dialog, draft } = this;
    draft.setup = settle(draft.setup, this.#where(draft.setup.by));
    const top = dialog.querySelector(MAIN)?.scrollTop ?? 0;
    const active = /** @type {HTMLElement | null} */ (dialog.ownerDocument.activeElement);
    const held = active && dialog.contains(active) ? { ...active.dataset } : null;
    const caret = held?.text ? /** @type {HTMLInputElement} */ (active).selectionStart : null;
    dialog.innerHTML = windowHtml(draft, this.#look());
    find(dialog, MAIN).scrollTop = top;
    if (!held) return;
    const same = /** @type {HTMLElement[]} */ ([...dialog.querySelectorAll('[data-im], [data-text]')])
      .find(el => el.dataset.im === held.im && el.dataset.at === held.at && el.dataset.by === held.by && el.dataset.text === held.text);
    same?.focus();
    if (caret !== null) /** @type {HTMLInputElement | undefined} */ (same)?.setSelectionRange(caret, caret);
  }

  /** Changes the setup and draws. @param {Partial<Setup>} change */
  #set(change) {
    Object.assign(this.draft.setup, change);
    this.#error = '';
    this.draw();
  }

  /** @param {Event} e */
  #typed(e) {
    const box = /** @type {HTMLInputElement} */ (targetOf(e));
    const what = box.dataset.text;
    if (what === TEXT.branch) this.draft.branch = box.value;
    else if (what === TEXT.check) this.draft.setup.check = box.value;
    else return;
    // Only what says it: the field being typed in stays as it is.
    find(this.dialog, '.im-flow').innerHTML = flowHtml(this.draft, this.#names());
    find(this.dialog, `[data-im="${DO.preset}"] .dropdown-label`).textContent = this.#presetName();
  }

  /** @param {Event} e */
  #clicked(e) {
    const target = targetOf(e);
    if (target.closest('[data-cancel]')) return this.close(null);
    const button = /** @type {HTMLButtonElement | null} */ (target.closest('[data-im]'));
    if (!button || button.disabled) return undefined;
    const { im = '', at = '', by = '' } = button.dataset;
    if (im === DO.start) return void this.start();
    return this.#does[im]?.(button, at, Number(by));
  }

  /** What each control does. @type {Record<string, (button: HTMLElement, at: string, by: number) => unknown>} */
  #does = {
    [DO.menu]: (button, at) => this.#menu(button, at),
    [DO.preset]: button => this.#presets(button),
    [DO.notes]: button => openNotes(button, this.draft, () => { if (this.dialog.isConnected) this.draw(); }),
    [DO.base]: button => openBranchList(button, { root: this.draft.source.folder, picked: this.draft.setup.base, side: SIDE.below, onPick: base => this.#set({ base }) }),
    [DO.builder]: button => this.#members(button, TEAM_ROLE.builder, [this.draft.setup.by], m => this.#set({ by: pickOfMember(m) })),
    [DO.editMember]: (_button, at) => this.#toMember(at),
    [DO.pick]: (button, at) => this.#pickReviewer(button, Number(at.split('.')[1])),
    [DO.own]: (button, at) => this.#pickOwn(button, this.draft.items[Number(at)]),
    [DO.tree]: () => this.#set({ tree: !this.draft.setup.tree }),
    [DO.step]: (_button, at, by) => this.#step(at, by),
    [DO.cut]: (_button, at) => this.#cut(at),
    [DO.addReviewer]: button => this.#members(button, TEAM_ROLE.reviewer, this.draft.setup.reviewers, m => this.#set({ reviewers: [...this.draft.setup.reviewers, pickOfMember(m)] })),
    [DO.addLimit]: button => {
      const { limits } = this.draft.setup;
      this.#choose(button, this.#limits().filter(name => !limits[name]).map(name => [name, LIMITS[name].label]), null, name => {
        this.#set({ limits: { ...limits, [name]: LIMITS[/** @type {LimitName} */ (name)].first } });
      });
    },
    [DO.dropLimit]: (_button, at) => {
      const limits = { ...this.draft.setup.limits };
      delete limits[/** @type {LimitName} */ (at)];
      this.#set({ limits });
    },
  };

  /**
   * The members' menu under a field.
   * @param {HTMLElement} button @param {string} role @param {readonly AgentPick[]} picked
   * @param {(member: import('./teamstate.js').TeamMember) => void} take @param {import('./popups.js').MenuEntry[]} [first]
   */
  #members(button, role, picked, take, first) {
    const { ref } = this.draft.source;
    const agents = role === TEAM_ROLE.reviewer ? crewAt(ref) : agentsFor(ref);
    pickMember(button, { members: teams.members, agents, role, picked: picked.flatMap(p => p.member ?? []), take, edit: id => this.#toMember(id), first });
  }

  /** @param {string} at @param {number} by */
  #step(at, by) {
    const { setup } = this.draft;
    const [what, name] = at.split('.');
    if (what === AT.limits) {
      const limit = /** @type {LimitName} */ (name);
      return this.#set({ limits: { ...setup.limits, [limit]: within((setup.limits[limit] ?? 0) + by, LIMITS[limit].min, LIMITS[limit].max) } });
    }
    return what === AT.rounds ? this.#set({ rounds: setup.rounds + by }) : this.#set({ atOnce: setup.atOnce + by });
  }

  /** Takes a row away. @param {string} at the list and the row's number */
  #cut(at) {
    const [list, i] = at.split('.');
    const { draft } = this;
    const without = (/** @type {any[]} */ rows) => rows.filter((_row, n) => n !== Number(i));
    if (list === AT.reviewers) return this.#set({ reviewers: without(draft.setup.reviewers) });
    draft.items = without(draft.items);
    return this.#set({});
  }

  /**
   * A menu of choices under a field.
   * @param {HTMLElement} button @param {Choices} choices @param {string | null} value @param {(value: string) => void} take
   */
  #choose(button, choices, value, take) {
    showMenu(choices.map(([v, label]) => ({ label, ...(value === null ? {} : { picked: v === value }), action: () => take(v) })), button, { className: MENU_CLASS });
  }

  /** The menu a field opens. @param {HTMLElement} button @param {string} at */
  #menu(button, at) {
    const { draft } = this;
    const { setup } = draft;
    const [what] = at.split('.');
    /** @type {Record<string, () => [Choices, string, (value: string) => void]>} */
    const menus = {
      [MENU.pass]: () => [PASS_CHOICES, setup.oneIsEnough ? '1' : '', one => this.#set({ oneIsEnough: !!one })],
      [MENU.finish]: () => [finishChoices(draft), setup.finish, finish => this.#set({ finish })],
      [MENU.run]: () => [RUN_CHOICES, setup.run, run => this.#set({ run })],
      [MENU.allow]: () => [allowChoices(setup), setup.allow, allow => this.#set({ allow })],
      [MENU.start]: () => [startChoices(this.#names(), resetAt(setup.by) !== null), setup.start, start => this.#set({ start })],
    };
    this.#choose(button, ...menus[what]());
  }

  /**
   * Settings on a member; null: a new one. The window closes first: Settings can't open over it, and its keys are this window's while it's open.
   * @param {string | null} id
   */
  #toMember(id) {
    this.close(null);
    void openMember(id, { new: id === null });
  }

  /** Another member reviews in a reviewer's place. @param {HTMLElement} button @param {number} i */
  #pickReviewer(button, i) {
    const { reviewers } = this.draft.setup;
    this.#members(button, TEAM_ROLE.reviewer, [reviewers[i]], m => this.#set({ reviewers: reviewers.map((r, n) => (n === i ? pickOfMember(m) : r)) }));
  }

  /** The builder of one of several; Same builder gives it the rest's. @param {HTMLElement} button @param {SourceItem} item */
  #pickOwn(button, item) {
    const { by } = this.draft.setup;
    const keep = (/** @type {AgentPick | undefined} */ pick) => {
      if (!pick || pick.member === by.member) delete item.by;
      else item.by = pick;
      this.draw();
    };
    this.#members(button, TEAM_ROLE.builder, [item.by ?? by], m => keep(pickOfMember(m)), [{ label: 'Same builder', picked: !item.by, action: () => keep(undefined) }]);
  }

  /** @param {HTMLElement} button */
  #presets(button) {
    const { draft } = this;
    const mine = state.todo.presets ?? [];
    const keep = (/** @type {import('./implementsetup.js').Preset[]} */ presets, /** @type {string} */ picked) => {
      state.todo.presets = presets;
      persist();
      draft.preset = picked;
      this.draw();
    };
    openPresets(button, { picked: draft.preset, changed: this.#changed(), mine }, {
      pick: id => {
        draft.preset = id;
        this.#set(this.#presetNow(id));
      },
      saveList: () => {
        keepPlan(draft.source.ref, savedPlan(setupIn(draft.setup), agentsFor(draft.source.ref)));
        this.draw();
      },
      saveOver: preset => keep(mine.map(p => (p === preset ? { ...p, setup: setupIn(draft.setup) } : p)), preset.id),
      // A name there is already is that preset, saved again.
      saveNew: name => {
        const same = mine.find(p => p.name.toLowerCase() === name.toLowerCase());
        const id = same?.id ?? newId(PRESET_ID);
        keep([...mine.filter(p => p !== same), { id, name, setup: setupIn(draft.setup) }], id);
      },
      remove: preset => keep(mine.filter(p => p !== preset), draft.preset === preset.id ? PRESET.list : draft.preset),
    });
  }

  /** What's missing before it can start; '' when nothing is. */
  #missing() {
    const { setup, source, items, branch } = this.draft;
    if (setup.by.member === '') return 'Pick a builder';
    if (setup.tree && !source.many && !branch.trim()) return 'Enter a branch name';
    for (const name of LIMIT_NAMES.filter(limit => setup.limits[limit])) {
      const agent = this.#silentOn(name);
      if (agent) return `${agentKind(agent).name} doesn’t report its ${name}. Remove that limit`;
    }
    return items.length === 1 ? gone(items[0]) : '';
  }

  /** Start: the window closes once it's under way, and says why when it can't be. */
  async start() {
    if (this.#starting) return;
    this.#error = this.#missing();
    this.#starting = !this.#error;
    this.draw();
    if (this.#error) return;
    try {
      this.#error = capital(await startJob(await this.#job()));
    } catch (e) {
      this.#error = /** @type {Error} */ (e).message;
    }
    this.#starting = false;
    if (!this.#error) this.#said();
    if (!this.dialog.isConnected) {
      // Closed meanwhile: there's nowhere here to say it any more.
      if (this.#error) showToast({ text: `Implement didn’t start: ${this.#error}`, state: TOAST.failed });
    } else if (this.#error) this.draw();
    else this.close(true);
  }

  /** What's scheduled shows nowhere else at once. */
  #said() {
    const { setup, source, items } = this.draft;
    if (setup.start === START.now) return;
    showToast({ text: `${countWords(source, items.length)} ${items.length === 1 ? 'starts' : 'start'} ${setup.start === START.reset ? `at ${this.#names().startAt(START.reset)}` : this.#names().startAt(START.night).toLowerCase()}`, state: TOAST.done });
  }

  /** The job Start hands on: issues are To do tasks from here. */
  async #job() {
    const { draft } = this;
    const { source, setup, note, gets, branch } = draft;
    const tasks = await Promise.all(draft.items.map(item => this.#taskOf(item)));
    return {
      ref: source.ref, setup: setupIn(setup), note,
      items: draft.items.map((item, i) => ({ task: tasks[i], branch: source.many ? item.branch : branch.trim(), state: 'waiting', ...(item.line === undefined ? {} : { line: item.line, step: item.title }), ...(item.by ? { by: item.by } : {}) })),
      // An issue's comments are a file of its task. A task's agent gets all there is by then, unless something was unticked.
      gets: source.issues || (gets.size === source.gets.length && draft.items[0].line === undefined) ? null : [...gets], folder: source.folder, root: source.git ? source.folder : '',
      startAt: setup.start === START.now ? null : (setup.start === START.reset ? resetAt(setup.by) : null) ?? nightAt(Date.now()),
    };
  }

  /** The To do task of one of those picked: an issue is read in full and added, with its comments. @param {SourceItem} item */
  async #taskOf(item) {
    const { source, gets } = this.draft;
    if (!source.issues || item.number === undefined) return /** @type {string} */ (item.task);
    /** @type {import('./github.js').Issue} */
    const issue = await askGitHub(PAGE.githubIssue, { root: source.issues.root, number: item.number });
    const { task } = addIssueTask(issue, source.issues, { quiet: true });
    if (findTask(task.id)?.task.files?.some(file => file.name === COMMENTS_FILE)) takeOff(task.id, [COMMENTS_FILE]);
    if (gets.has(GETS.more) && issue.comments.length) await attach(task.id, { text: { name: COMMENTS_FILE, text: commentsText(issue) } }, { unsaid: true });
    return task.id;
  }
}

/** @param {number} at */
const clock = at => timeOf(new Date(at).toISOString());
/** Whether an agent says what a limit counts, run that way. @type {Partial<Record<LimitName, (agent: string, run: string) => boolean>>} */
const SAYS = {
  [LIMIT.cost]: agent => !!agentKind(agent).usage?.statusLine,
  [LIMIT.turns]: (agent, run) => run === RUN.silent || !agentKind(agent).usage?.uncounted,
};
/**
 * The first of these agents a limit couldn't stop, as it doesn't say what the limit counts. The one on the cost counts Claude's
 * alone, as it says, so it holds while any of them says it.
 * @param {LimitName} name
 * @param {readonly { agent: string }[]} picks
 * @param {string} run
 */
function silentOn(name, picks, run) {
  const says = (/** @type {{ agent: string }} */ pick) => SAYS[name]?.(pick.agent, run) ?? true;
  return name === LIMIT.cost && picks.some(says) ? undefined : picks.find(pick => !says(pick))?.agent;
}
/** @param {string} word */
const capital = word => word.charAt(0).toUpperCase() + word.slice(1);
/**
 * What can be picked where the work goes: the agents, those that can review, and the team members once they're loaded.
 * @param {Source} source
 */
const there = source => ({ agents: agentsFor(source.ref), reviewers: crewAt(source.ref), ...(teams.loaded ? { members: teams.members } : {}) });

/** When the 5-hour limit of an agent here lets it start again; null when that isn't known. @param {AgentPick} by */
const resetAt = by => afterReset(planLimits(by.agent, null)?.fiveHour?.resetsAt, Date.now());

/** An issue's comments as the file its agent reads. @param {import('./github.js').Issue} issue */
const commentsText = issue => issue.comments.map(c => `## ${c.author}, ${c.createdAt}\n\n${c.body.trim()}\n`).join('\n');

/**
 * What a list starts with: the setup it was saved with, else the plan it had before there was a window.
 * @param {Source} source
 * @returns {Partial<Setup>}
 */
function listSetup(source) {
  const saved = planSavedFor(source.ref);
  if (!saved) return {};
  if ('setup' in saved && saved.setup) return /** @type {Setup} */ (saved.setup);
  const setup = setupOfPlan(fitPlan(saved, agentsFor(source.ref)), !!source.issues);
  // The setting for all silent runs is what such a plan ran with.
  return setup.run === RUN.silent && state.todo.allowAll ? { ...setup, allow: ALLOW.all } : setup;
}

/** @param {Source} source @returns {Promise<boolean | null>} */
const open = source => modal(DIALOG, '', (dialog, close) => {
  const shown = new ImplementWindow(dialog, close, source);
  openWindow.shown = shown;
  return { submit: () => shown.start() };
}).finally(() => { openWindow.shown = null; });

/** The window while it's open, for the members it shows to follow Settings. @type {{ shown: ImplementWindow | null }} */
const openWindow = { shown: null };
on(EVENTS.teams, () => openWindow.shown?.membersChanged());

/**
 * Opens the window on tasks of a list, or on one step of a task. True when it started.
 * @param {import('./todo.js').ListRef} ref
 * @param {TodoTask[]} tasks
 * @param {import('./todolist.js').DetailLine} [step]
 */
export async function openImplementTasks(ref, tasks, step) {
  const source = await sourceOfTasks(ref, tasks, step);
  if (source?.items.length) return open(source);
  showToast({ text: source ? 'None of these can be started now' : `${cantImplement(ref)}.`, state: TOAST.failed });
  return null;
}

/**
 * Opens the window on issues of a repository. True when it started.
 * @param {(import('./github.js').IssueRow | import('./github.js').Issue)[]} issues
 * @param {import('./github.js').IssueContext} ctx
 */
export async function openImplementIssues(issues, ctx) {
  const source = sourceOfIssues(issues, ctx);
  const why = !agentsFor(source.ref).length ? 'Install a coding agent first' : source.items.length ? '' : 'None of these can be started now';
  if (!why) return open(source);
  showToast({ text: why, state: TOAST.failed });
  return null;
}
