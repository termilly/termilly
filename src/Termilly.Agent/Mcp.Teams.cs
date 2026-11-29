using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>The team tools, offered only in an agent team member's terminal (TerminalEnvironment.TeamMember).</summary>
internal static partial class Mcp
{
    private static class TeamToolNames
    {
        public const string ReadBoard = "read_board";
        public const string ProposePlan = "propose_plan";
        public const string ReportTask = "report_task";
        public const string AnswerBuilder = "answer_builder";
        public const string PassToYou = "pass_to_you";
        public const string ReviewTask = "review_task";
        public const string PostMessage = "post_message";
        public const string LooksDone = "looks_done";
    }

    private static readonly Dictionary<string, string> TeamToolMethods = new()
    {
        [TeamToolNames.ReadBoard] = ApiMethods.TeamBoard,
        [TeamToolNames.ProposePlan] = ApiMethods.TeamPlan,
        [TeamToolNames.ReportTask] = ApiMethods.TeamReport,
        [TeamToolNames.AnswerBuilder] = ApiMethods.TeamAnswer,
        [TeamToolNames.PassToYou] = ApiMethods.TeamPass,
        [TeamToolNames.ReviewTask] = ApiMethods.TeamReview,
        [TeamToolNames.PostMessage] = ApiMethods.TeamPost,
        [TeamToolNames.LooksDone] = ApiMethods.TeamDone,
    };

    /// <summary>The team tools in a member's terminal; none elsewhere.</summary>
    private static IEnumerable<JsonNode> TeamToolsHere() =>
        Environment.GetEnvironmentVariable(TerminalEnvironment.TeamMember) is { Length: > 0 } ? TeamTools() : [];

    /// <summary>
    /// An agent team member's tools: Termilly checks each call against the member's role and task, so a builder can't
    /// review and nothing lands unreviewed. Offered only in a member's terminal.
    /// </summary>
    private static IEnumerable<JsonNode> TeamTools()
    {
        const string TaskNumber = "The task's number from read_board";
        yield return Tool(TeamToolNames.ReadBoard, "Shows your agent team: the goal, every task and its state, your task, what waits, and the latest messages.", Properties());
        var plan = Properties((ApiFields.Note, Types.String, "Anything the user should know about the plan, in a line"));
        plan[ApiFields.Plan] = new JsonObject
        {
            [Keys.Type] = Types.Array,
            [Keys.Description] = "The tasks, in order. Each is built by one builder in its own worktree and reviewed before it lands.",
            [Keys.Items] = new JsonObject
            {
                [Keys.Type] = Types.Object,
                [Keys.Properties] = Properties((ApiFields.Title, Types.String, "The task, one line"), (ApiFields.Details, Types.String, "What it must do, and how to tell it's done"),
                    (ApiFields.Design, Types.Boolean, "True for a task that needs mock-ups first (the Designer makes three, the user picks one)")),
            },
        };
        ((JsonObject)((JsonObject)plan[ApiFields.Plan]!)[Keys.Items]![Keys.Properties]!)[ApiFields.After] = new JsonObject
        {
            [Keys.Type] = Types.Array, [Keys.Description] = "Numbers of earlier tasks (from 1) that must land first", [Keys.Items] = new JsonObject { [Keys.Type] = Types.Integer },
        };
        yield return Tool(TeamToolNames.ProposePlan, "Orchestrator: proposes the plan for the goal. The user approves it; then Termilly starts each task when what it waits on has landed.", plan, [ApiFields.Plan]);
        yield return Tool(TeamToolNames.ReportTask, "Builder or Designer: reports on your task. done (with the commit: it goes to review), blocked (with your question: you wait for the answer) or failed (why).",
            Properties((ApiFields.Outcome, Types.String, "done, blocked or failed"), (ApiFields.Commit, Types.String, "The commit hash, for done"),
                (ApiFields.Summary, Types.String, "What you did, or why it failed, in a line"), (ApiFields.Question, Types.String, "Your question, for blocked")), [ApiFields.Outcome]);
        yield return Tool(TeamToolNames.AnswerBuilder, "Orchestrator: answers a builder's question, when the goal, the plan or earlier answers settle it.",
            Properties((ApiFields.Number, Types.Integer, TaskNumber), (ApiFields.Answer, Types.String, "The answer")), [ApiFields.Number, ApiFields.Answer]);
        yield return Tool(TeamToolNames.PassToYou, "Orchestrator: passes a builder's question to the user, with choices and your recommendation. Their answer goes straight to the builder.",
            Properties((ApiFields.Number, Types.Integer, TaskNumber), (ApiFields.Question, Types.String, "The question, as the user should read it"),
                (ApiFields.Choices, Types.String, "Choices, comma-separated"), (ApiFields.Recommended, Types.String, "The choice you recommend")), [ApiFields.Number, ApiFields.Question]);
        yield return Tool(TeamToolNames.ReviewTask, "Reviewer: your verdict on the commit you were given: approve, or send_back with what must change.",
            Properties((ApiFields.Commit, Types.String, "The commit you reviewed"), (ApiFields.Verdict, Types.String, "approve or send_back"), (ApiFields.Findings, Types.String, "What must change, in short lines")), [ApiFields.Commit, ApiFields.Verdict]);
        yield return Tool(TeamToolNames.PostMessage, "A note to another member of your team, typed into its terminal when its turn ends.",
            Properties((ApiFields.To, Types.String, "The member: Orchestrator, Builder 1, Reviewer"), (ApiFields.Text, Types.String, "The note")), [ApiFields.To, ApiFields.Text]);
        yield return Tool(TeamToolNames.LooksDone, "Orchestrator: says the goal is met, once every task has landed. The user closes it.",
            Properties((ApiFields.Summary, Types.String, "What the team did, in a few lines")), [ApiFields.Summary]);
    }
}
