using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>
/// Agent teams: list_teams and start_team for any agent (the user asked it to have a team do something), and the members'
/// own tools, offered only in a member's terminal (TerminalEnvironment.TeamMember).
/// </summary>
internal static partial class Mcp
{
    private static class TeamToolNames
    {
        public const string ReadBoard = "read_board";
        public const string ReadBrief = "read_brief";
        public const string SummarizeGoal = "summarize_goal";
        public const string ProposePlan = "propose_plan";
        public const string ReportTask = "report_task";
        public const string AnswerBuilder = "answer_builder";
        public const string PassToYou = "pass_to_you";
        public const string ReviewTask = "review_task";
        public const string PostMessage = "post_message";
        public const string LooksDone = "looks_done";
        public const string ListTeams = "list_teams";
        public const string StartTeam = "start_team";
    }

    private static readonly Dictionary<string, string> TeamToolMethods = new()
    {
        [TeamToolNames.ReadBoard] = ApiMethods.TeamBoard,
        [TeamToolNames.ReadBrief] = ApiMethods.TeamBrief,
        [TeamToolNames.SummarizeGoal] = ApiMethods.TeamGoalLine,
        [TeamToolNames.ProposePlan] = ApiMethods.TeamPlan,
        [TeamToolNames.ReportTask] = ApiMethods.TeamReport,
        [TeamToolNames.AnswerBuilder] = ApiMethods.TeamAnswer,
        [TeamToolNames.PassToYou] = ApiMethods.TeamPass,
        [TeamToolNames.ReviewTask] = ApiMethods.TeamReview,
        [TeamToolNames.PostMessage] = ApiMethods.TeamPost,
        [TeamToolNames.LooksDone] = ApiMethods.TeamDone,
        [TeamToolNames.ListTeams] = ApiMethods.TeamList,
        [TeamToolNames.StartTeam] = ApiMethods.TeamStart,
    };

    /// <summary>The team tools in a member's terminal; none elsewhere.</summary>
    private static IEnumerable<JsonNode> TeamToolsHere() =>
        Environment.GetEnvironmentVariable(TerminalEnvironment.TeamMember) is { Length: > 0 } ? TeamTools().Concat(StartTools()) : StartTools();

    /// <summary>propose_plan's input: the tasks, how you'd do it, what's left out, and questions for the user first.</summary>
    private static JsonObject PlanSchema()
    {
        var task = Properties((ApiFields.Title, Types.String, "The task, one line"), (ApiFields.Details, Types.String, "What it must do"),
            (ApiFields.DoneWhen, Types.String, "How the Reviewer will know it's done, in a line"),
            (ApiFields.Who, Types.String, "The specialist to give it to, by name, when your brief lists some; leave it out for a Builder. For one that reviews, the task is a review: after names exactly one earlier task that gets built (not a design or a review)"),
            (ApiFields.Design, Types.Boolean, "True for a task that needs mock-ups first (the Designer makes three, the user picks one)"));
        task[ApiFields.Files] = ListOf(Types.String, "The files it should change or add, as paths from the repository's top. Tasks that change the same file may conflict: split the work another way, or let the later one wait (after)");
        task[ApiFields.After] = ListOf(Types.Integer, "Numbers of earlier tasks (from 1) that must be accepted first");
        var question = Properties((ApiFields.Question, Types.String, "The question"), (ApiFields.Recommended, Types.String, "Your recommendation, one of the choices"));
        question[ApiFields.Choices] = ListOf(Types.String, "The answers to pick from");
        var plan = Properties((ApiFields.Note, Types.String, "How you'd do it: the whole approach"),
            (ApiFields.Short, Types.String, "The same in two sentences, 300 characters at most: the user reads it first"));
        plan[ApiFields.Plan] = new JsonObject
        {
            [Keys.Type] = Types.Array,
            [Keys.Description] = "The tasks, in order. Each is built by one builder in its own worktree and reviewed before it's accepted.",
            [Keys.Items] = new JsonObject { [Keys.Type] = Types.Object, [Keys.Properties] = task },
        };
        plan[ApiFields.LeftOut] = ListOf(Types.String, "What the plan leaves out on purpose, a line each");
        plan[ApiFields.Questions] = new JsonObject
        {
            [Keys.Type] = Types.Array,
            [Keys.Description] = "What the user should decide before the work starts (else a builder would ask later)",
            [Keys.Items] = new JsonObject { [Keys.Type] = Types.Object, [Keys.Properties] = question },
        };
        return plan;
    }

    private static JsonObject ListOf(string itemType, string description) =>
        new() { [Keys.Type] = Types.Array, [Keys.Description] = description, [Keys.Items] = new JsonObject { [Keys.Type] = itemType } };

    /// <summary>For an agent asked to have one of the user's agent teams build something.</summary>
    private static IEnumerable<JsonNode> StartTools()
    {
        yield return Tool(TeamToolNames.ListTeams, "Lists the user's agent teams in Termilly (a team plans, builds and reviews a goal together): name, id and members.", Properties());
        var start = Properties((ApiFields.Team, Types.String, "The team's name or id, from list_teams"), (ApiFields.Goal, Types.String, "What to build and how to tell it's done, with what you know"),
            (ApiFields.Folder, Types.String, "The git repository it works in: usually your working folder, as a full path"));
        start[ApiFields.Files] = ListOf(Types.String, "Markdown files (full paths) whose text is added to the goal when the run starts");
        yield return Tool(TeamToolNames.StartTeam, NeedsTyping + "Starts one of the user's agent teams on a goal, only when the user asks for it (\"use the Full team to build this\"). The plan (the Orchestrator's, or for a team without one the goal itself) waits for the user's OK on the run's page in Termilly; each task is built in its own worktree, reviewed, and accepted into a team branch when the user says. Put everything you discussed that it needs into the goal.",
            start, [ApiFields.Team, ApiFields.Goal, ApiFields.Folder]);
    }

    /// <summary>
    /// An agent team member's tools: Termilly checks each call against the member's role and task, so a builder can't
    /// review and nothing lands unreviewed. Offered only in a member's terminal.
    /// </summary>
    private static IEnumerable<JsonNode> TeamTools()
    {
        yield return Tool(TeamToolNames.ReadBoard, "Shows your agent team: the goal, every task and its state, your task, what waits, and the latest messages.", Properties());
        yield return Tool(TeamToolNames.ReadBrief, "Gives what you were started on, whole: your role, the goal, your task and how to report. A long one comes in parts.",
            Properties((ApiFields.Part, Types.Integer, "Which part, from 1 (default)")));
        yield return Tool(TeamToolNames.SummarizeGoal, "Orchestrator: call it first, before you read any code. Says the goal in one short line, which the user reads while you plan and over the plan.",
            Properties((ApiFields.Summary, Types.String, "What the team builds, in one line of plain words, 140 characters at most")), [ApiFields.Summary]);
        var plan = PlanSchema();
        yield return Tool(TeamToolNames.ProposePlan, "Orchestrator: proposes the plan for the goal. The user reads all of it and approves it (answering your questions); then Termilly starts each task when what it waits on is accepted.", plan, [ApiFields.Plan]);
        var report = Properties((ApiFields.Outcome, Types.String, "done, blocked or failed"), (ApiFields.Commit, Types.String, "The commit hash, for done"),
            (ApiFields.Summary, Types.String, "What you changed, in a sentence or two the user reads before accepting it; or why it failed"), (ApiFields.Question, Types.String, "Your question, for blocked"),
            (ApiFields.Recommended, Types.String, "For blocked: the choice you recommend, word for word"));
        report[ApiFields.Choices] = ListOf(Types.String, WholeChoices);
        yield return Tool(TeamToolNames.ReportTask, "Builder or Designer: reports on your task. done (with the commit: it goes to review), blocked (with your question, the answers you'd offer and the one you recommend: you wait for the answer) or failed (why).",
            report, [ApiFields.Outcome]);
        yield return Tool(TeamToolNames.AnswerBuilder, "Orchestrator: answers a builder's question, when the goal, the plan or earlier answers settle it.",
            Properties((ApiFields.Number, Types.Integer, TaskNumber), (ApiFields.Answer, Types.String, "The answer")), [ApiFields.Number, ApiFields.Answer]);
        var pass = Properties((ApiFields.Number, Types.Integer, TaskNumber), (ApiFields.Question, Types.String, "The question, as the user should read it"),
            (ApiFields.Recommended, Types.String, "The choice you recommend, word for word"));
        pass[ApiFields.Choices] = ListOf(Types.String, PassedChoices);
        yield return Tool(TeamToolNames.PassToYou, "Orchestrator: passes a builder's question to the user, with choices and your recommendation. Their answer goes straight to the builder.",
            pass, [ApiFields.Number, ApiFields.Question]);
        yield return Tool(TeamToolNames.ReviewTask, "Reviewer: your verdict on the commit you were given: approve, or send_back with what must change.",
            Properties((ApiFields.Commit, Types.String, "The commit you reviewed"), (ApiFields.Verdict, Types.String, "approve or send_back"), (ApiFields.Findings, Types.String, "What must change, in short lines")), [ApiFields.Commit, ApiFields.Verdict]);
        yield return Tool(TeamToolNames.PostMessage, "A note to another member of your team, typed into its terminal when its turn ends.",
            Properties((ApiFields.To, Types.String, "The member: Orchestrator, Builder 1, Reviewer"), (ApiFields.Text, Types.String, "The note")), [ApiFields.To, ApiFields.Text]);
        yield return Tool(TeamToolNames.LooksDone, "Orchestrator: sums the run up once every task is accepted. The user reads it and finishes the run.", LooksDoneProperties(), [ApiFields.Summary]);
    }

    /// <summary>How a task is named to a team tool.</summary>
    private const string TaskNumber = "The task's number from read_board";
    private const string WholeChoices = "For blocked: the answers to pick from, each a whole sentence that reads right without the question (not a letter)";
    private const string PassedChoices = "The answers to pick from, each a whole sentence; leave it out to keep the builder's";

    /// <summary>looks_done's summary: the verdict, whether the goal is met, a sentence per task, what was noticed.</summary>
    private static JsonObject LooksDoneProperties()
    {
        var done = Properties((ApiFields.Summary, Types.String, "The result in a line or two, as the user should read it first"),
            (ApiFields.Met, Types.Boolean, "Whether the goal is met; false says what isn't in summary"));
        done[ApiFields.Tasks] = new JsonObject
        {
            [Keys.Type] = Types.Array,
            [Keys.Description] = "What each task does now, for the user: one plain sentence each",
            [Keys.Items] = new JsonObject
            {
                [Keys.Type] = Types.Object,
                [Keys.Properties] = Properties((ApiFields.Number, Types.Integer, TaskNumber), (ApiFields.Says, Types.String, "What it does now, in a sentence")),
            },
        };
        done[ApiFields.Noticed] = new JsonObject
        {
            [Keys.Type] = Types.Array, [Keys.Description] = "Things you noticed but left out on purpose, one line each (the user can add them to To do)",
            [Keys.Items] = new JsonObject { [Keys.Type] = Types.String },
        };
        return done;
    }
}
