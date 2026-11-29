# Agent teams

A team is a set of roles, each with an agent and a model: an Orchestrator that plans, Builders that write code, a
Reviewer that reads each commit and changes nothing, and a Designer for design tasks. A team isn't part of a
workspace; a run gives it a goal and a git repository.

## Using it

- **Teams window**: the title bar's Teams button (its count is what waits on you). It docks on an edge or goes out into
  a window of its own. The left side lists your teams and runs; the right side shows a run, a new run, or a team being
  edited.
- **Start a run**: in the Teams window (the goal, the team, the folder, the branch to start from, the check that must
  pass before anything lands), from To do's Implement card (Or a team), from a GitHub issue's Implement (Who does it),
  or by asking an agent (`start_team`, behind Settings › Terminal › Let scripts and agents type). Every run belongs to a
  To do task, where its plan shows as steps, ticked as tasks land.
- **A run**: the Orchestrator plans first; you approve the plan (or ask about it, or ask for a change). Each task then
  starts when what it waits on has landed, in a worktree and branch of its own off the team branch. A builder reports
  a commit; a fresh read-only Reviewer checks that commit; you press Land and Termilly merges exactly that commit into
  the team branch and runs the check. A failed check, or a merge that doesn't apply, goes back to the builder. When
  every task has landed the Orchestrator says the goal looks met, and you close it. Nothing is ever pushed.
- **What you see**: the Map (members as cards, messages travelling between them) or the Line (tasks moving through
  Planned, Building, In review, Ready to land, Landed). Members' terminals run hidden; Show puts one in the Teams window.
- **What needs you** shows in the run, in the notification center's Teams tab, as a desktop notification while
  Termilly isn't in front, and on the phone: the plan, a question the Orchestrator passed on (or one it didn't answer
  within 10 minutes), Land, a design pick, closing the goal, a builder that stopped without a report, a failed task
  (Retry), the cost limit, and a landing that couldn't be undone.
- **Close for now** closes the run's terminals and keeps their sessions; Resume opens them again. After a restart,
  members that were on something resume by themselves.

## How it's built

- Host (`src/Termilly.App/Teams`): `TaskFlow` is the one place a task's state changes, so nothing skips review or
  lands unapproved whatever an agent says. `TeamEngine` runs runs (split into Flow, Agents and Lifecycle parts), saved
  after every step in `team-runs.tmw`. `TeamGit` makes the team branch, the task worktrees and the landings. `TeamApi`
  answers members' tool calls, checked against the caller's terminal, role and task. Teams are in `teams.json`, with
  the built-in Full team, Build and review, and Quick fix.
- To do lists are kept by the host (`TodoLists`, `todo.tmw`) so a run can write its steps; the page still edits its copy
  and each list carries a rev so a save on its way can't undo a host change.
- Members' tools (`src/Termilly.Agent/Mcp.Teams.cs`) are offered only in a member's terminal (`TERMILLY_TEAM`):
  read_board, propose_plan, report_task, answer_builder, pass_to_you, review_task, post_message, looks_done.
- Page (`wwwroot/js/team*.js`): each run has two workspaces of its own in `state.teamSpaces`, never in the sidebar and
  never saved: the shown terminals (lent to the Teams window) and the hidden ones.
- Tests: `tests/Termilly.Desktop.Tests/Team*.cs`, `TodoListsTests.cs`, and `tests/e2e/teams.e2e.mjs`, whose fake
  members (`tests/e2e/fakes/teammember.mjs`) play their roles through the real pipe.

## Not yet

- The cost limit counts Claude Code only (Codex reports no cost).
- Teams work on this computer only (not on SSH hosts or paired computers).
