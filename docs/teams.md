# Agent teams

A team is a set of roles, each with an agent and a model: an Orchestrator that plans, Builders that write code, a
Reviewer that reads each commit and changes nothing, and a Designer for design tasks. A team isn't part of a
workspace; a run gives it a goal and a git repository, in the workspace it's started in.

## Using it

- **Runs live in their workspace**: a run is a row of the workspace it was started in, after that workspace's
  terminals, with its progress or how much waits on you. Unfold the row to see its members and what each is at. A
  folded workspace shows a yellow count while one of its runs waits on you. A finished run leaves the list.
- **Start a run**: Start a team run in the + menu (the title bar's makes it in the workspace in front; the + on a
  workspace's row in the sidebar, in that one), the workspace's right-click menu, Implement with a team on To do tasks
  or GitHub issues (right-click, one or several), or by asking an agent (`start_team`, behind Settings › Agents › Let
  scripts and agents type). The start page takes the whole terminals' area: write a goal, or tick tasks from that
  workspace's To do and issues from the folder's GitHub repository (several make one run), pick the team, the folder,
  the branch to start from and the check that must pass before anything lands (the one you typed for that repository
  last, else one its files suggest; a cleared one stays cleared). Cancel, beside Save goal and Start, puts the draft away
  and goes back to the terminals. Every run belongs to a To do task,
  where its plan shows as steps, ticked as tasks land, apart from the steps it had (`js/todosteps.js`); while the run goes
  the task's count is the plan's, and a done task has none. The other tasks picked are done when the goal is closed.
- **The run's page**: a click on the run's row puts its page in front of the workspace's terminals, which keep
  running; a click on a workspace or a terminal goes back. While the Orchestrator plans it shows only that, with the goal
  in one line (the Orchestrator's `summarize_goal`), the whole goal and the Orchestrator's terminal behind two links.
  While the plan waits for you it shows the goal and the approach in short, each with its whole text in a box. Then the
  page has the goal in one line with Show the plan, and the Map (members as cards, messages travelling between them) or
  the Line (tasks moving through Planned, Building, In review, Ready to accept, Accepted). A click on a
  member's card shows its terminal on the page or hides it. Under the Map is Tasks, a row per task with who has it and what it's
  at, and at the foot Activity, one line with the newest event that opens to the list. Both fold, and are resized by
  their edge (drag, Up and Down, double-click for the usual height); on a page too short for everything the Map gives
  way first. The bar has the run's whole title, Auto accept, Pause, Close for now, and a button that moves the page
  into a window of its own.
- **A run**: the Orchestrator plans first; you approve the plan (or ask about it, or ask for a change). Each task then
  starts when what it waits on has landed, in a worktree and branch of its own off the team branch. A builder reports
  a commit; a fresh read-only Reviewer checks that commit; you press Land and Termilly merges exactly that commit into
  the team branch and runs the check. A failed check, or a merge that doesn't apply, goes back to the builder. When
  every task has landed the Orchestrator says the goal looks met, and you close it. Nothing is ever pushed.
- **Tasks that change the same files**: when two tasks of the plan list the same file and could be built at the same time, the
  plan says so above its tasks. Make one wait for the other, leave them as they are, or ask the Orchestrator to split the
  work another way. Approving without a choice leaves them as they are. A team that doesn't ask about the plan goes on, with a
  line in Activity. Only the files the plan names count.
- **The check on the starting branch**: while the Orchestrator plans, the check runs once on the branch the run starts
  from, and no task starts before it's done. The plan says whether it passes there. If it already fails, the plan asks
  (a team that doesn't ask about the plan asks on its own): Fix it first puts a task for that before the others, Run
  without the check drops it for this run, and Check again runs it once more. When a task then breaks a check that
  passed, its card says so.
- **Usage limits**: when Claude or Codex reaches its usage limit, that agent's members wait and go on by themselves
  after the reset, in the same session; the other agent's members keep working. The bar, the sidebar, the Map and Tasks
  say until when. For a wait of more than 6 hours you're asked: wait, or Close for now.
- **Accepting a task**: an approved task has a card over the Map (and in the notification center) with what it changed,
  who built and approved it, its files, View changes, Send back and Accept. The check runs on the merge, so a task that
  waits has no result yet. **Auto accept** is the run's own switch, off when it starts: on, each approved task goes in by
  itself. One that doesn't merge or fails the check waits for you at once, with why: accept it again or send it back. A task
  accepted by itself can be undone while no other was accepted after it: its merge is taken out, Auto accept turns off
  and the task waits for you again. A task built on an undone one can only be accepted after it. A team that doesn't ask
  before accepting (Settings › Teams) has no switch.
- **Allow everything**: members run every command without asking. A switch on the start page (off by default, kept in
  saved goals) and on the run bar beside Auto accept; it lasts until the run ends or you turn it off. The first turn-on
  in a run asks once ("Allow everything for the rest of this run?"); a run started with it on doesn't ask. Turning it
  on answers the members' prompts waiting now, and Activity says "Allow everything is on: N waiting commands allowed.
  Members no longer ask." Members started from then on (fixes, new builders) start with Claude Code's
  `bypassPermissions` or Codex's Full Access, and Termilly's permission hook answers allow for the rest. The Reviewer
  stays read-only. The plan, members' questions, accepting tasks (when Auto accept is off) and the end of the run still
  wait for you; deny rules in the agents' own settings still hold. While it's on, the run's sidebar row has an open
  lock. A member's permission prompt in the notification center (and on the phone) has "Allow all from now on" beside
  Allow, which turns it on for the whole run, asking once as the bar does. A single agent terminal (Claude Code,
  Codex, GitHub Copilot) has its own: Allow everything in its terminal menu, or Allow all from now on on its prompt (no extra question);
  the header then says "Allows everything" with how many it allowed (a click lists them, and Turn off is there) and its sidebar row has the lock. It plays no notification sounds. It stays on until
  turned off or the terminal closes, and is kept with the tab over a restart.
- **What needs you** is answered in the notification center's Teams tab (the page's yellow chip opens it), and shows
  as a desktop notification while Termilly isn't in front, and on the phone: the plan, a question the Orchestrator
  passed on (or one it didn't answer within 10 minutes), Land, a design pick, closing the goal, a builder that stopped
  without a report, a failed task (Retry), the cost limit, and a landing that couldn't be undone. The plan and a
  task to accept show on the page too; in a window of its own, the page shows everything that waits on you.
- **Nobody answers**: a member's permission prompt, a question or a builder that stopped is told again after 10, 20 and
  30 minutes, on the desktop and the phone. A builder waiting on a background command is told to look at it after 10
  minutes; after 20 you're asked.
- **Teams** are made and changed in Settings › Teams. A team is a set of roles and belongs to no workspace. Save and
  Cancel show only while the team differs from what's saved; picking another team asks about unsaved changes first.
- **Close for now** closes the run's terminals and keeps their sessions; Resume opens them again. After a restart,
  members that were on something resume by themselves. Closing a workspace with a run at work asks first, closes the
  run for now, and lists it in the first workspace left.

## Instructions, house rules and specialists

- **Instructions**: every member has its own, opened with the pen in its row. Orchestrator, Builder, Reviewer and
  Designer start with our default; a changed one can be reset, and says when our default has changed since.
- **House rules**: one text per team, sent to every member before its instructions.
- **Specialists** (Add specialist): a member of your own, for example a Docs writer, that works as a Builder or a
  Reviewer. The Orchestrator gives it tasks in the plan. A Builder one can be limited to some files: a commit that
  changes others goes back to it before review. A Reviewer one reviews on top of the team's Reviewer, and both must
  approve. A team without an Orchestrator gives specialists no tasks.
- **Import and export**: instructions come from and go to `.md` files in the `.claude/agents` format.
- Termilly always adds its own part after them (the goal, the task, how to report), shown read only under
  "Termilly adds this". Saving a changed built-in team makes a copy, "<name> (yours)". A run keeps the team as it was
  when it started.

## How it's built

- Host (`src/Termilly.App/Teams`): `TaskFlow` is the one place a task's state changes, so nothing skips review or
  lands unapproved whatever an agent says. `TeamEngine` runs runs (split into Flow, Agents and Lifecycle parts), saved
  after every step in `team-runs.tmw`. `PlanOverlaps` (SharedFiles.cs) finds tasks that share files and puts them in order. `TeamGit` makes the team branch, the task worktrees and the landings. `TeamApi`
  answers members' tool calls, checked against the caller's terminal, role and task.
  `TeamBriefs` puts together what a member is told (house rules, instructions, Termilly's part), `TeamDefaults` holds
  our default instructions and their versions, `Specialists` and `FileLimit` the specialists and their files, and
  `RoleFile` reads and writes the `.md` files. Teams are in `teams.json`, with
  the built-in Full team, Build and review, and Quick fix.
- To do lists are kept by the host (`TodoLists`, `todo.tmw`) so a run can write its steps; the page still edits its copy
  and each list carries a rev so a save on its way can't undo a host change.
- Members' tools (`src/Termilly.Agent/Mcp.Teams.cs`) are offered only in a member's terminal (`TERMILLY_TEAM`):
  read_board, read_brief, summarize_goal, propose_plan, report_task, answer_builder, pass_to_you, review_task, post_message, looks_done.
- A member's brief goes on its agent's command line only while it's short (`TeamEngine.Briefs.cs`): npm's `codex.cmd`
  runs through cmd, which takes 8,191 characters. A longer one is read with read_brief, in parts, and so
  is one with house rules or instructions of several lines, which a command line would run together.
- Page (`wwwroot/js/team*.js`): each run has two workspaces of its own in `state.teamSpaces`, never in the sidebar and
  never saved: the shown terminals (lent to the run's page, `teampage.js`) and the hidden ones. `teamrows.js` lists runs
  in the sidebar, `teamstart.js` is the start page, `settings/teams.js` the teams in Settings
  (`teamform.js`, drawn by `teamformview.js`, with `teamswitch.js`, `teaminstructions.js`, `teamspecialist.js` and `teamrolefiles.js`).
- Tests: `tests/Termilly.Desktop.Tests/Team*.cs`, `TodoListsTests.cs`, `tests/e2e/teams.e2e.mjs` and
  `tests/e2e/team-pages.e2e.mjs`, `tests/e2e/team-roles.e2e.mjs`, `tests/e2e/team-shared-files.e2e.mjs`, `tests/e2e/allow-everything-team.e2e.mjs`, whose fake members (`tests/e2e/fakes/teammember.mjs`) play their roles through the real pipe.

## Not yet

- The cost limit counts Claude Code only (Codex reports no cost).
- Teams work on this computer only (not on SSH hosts or paired computers).
