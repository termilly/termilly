using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>
/// Workers: start_worker for any agent (part of its job goes to another agent, which reports back by itself), and the
/// worker's own tools, offered only in a worker's terminal (TerminalEnvironment.Worker). The page keeps them (js/workers.js).
/// </summary>
internal static partial class Mcp
{
    private static class WorkerToolNames
    {
        public const string StartWorker = "start_worker";
        public const string ReportBack = "report_back";
        public const string AskParent = "ask_parent";
    }

    private static readonly Dictionary<string, string> WorkerToolMethods = new()
    {
        [WorkerToolNames.StartWorker] = ApiMethods.WorkerStart,
        [WorkerToolNames.ReportBack] = ApiMethods.WorkerReport,
        [WorkerToolNames.AskParent] = ApiMethods.WorkerAsk,
    };

    /// <summary>What the server's instructions say about workers.</summary>
    private const string WorkerInstructions =
        "To hand part of your job to another agent and keep working, start_worker starts one in a terminal of its own (a review by Codex, the tests, a side question): " +
        "you are told when it reports, asks you something or stops, so never wait for it or poll it. ";

    /// <summary>The worker tools for this terminal: a worker's own two in a worker's, start_worker elsewhere (a worker starts none).</summary>
    private static IEnumerable<JsonNode> WorkerToolsHere() =>
        WorkerTools(Environment.GetEnvironmentVariable(TerminalEnvironment.Worker) is { Length: > 0 });

    internal static IEnumerable<JsonNode> WorkerTools(bool inWorker)
    {
        if (!inWorker)
        {
            yield return Tool(WorkerToolNames.StartWorker, NeedsTyping + "Starts another coding agent on part of your job, in a terminal of its own, and returns at once: go on with your work or end your turn. " +
                "When the worker reports, asks you something or stops, Termilly types that to you as a prompt, so don't wait for it, poll it or read its terminal meanwhile. " +
                "It knows nothing of your conversation: put all it needs in the prompt. Its permission prompts go to the user. At most 4 at a time; a worker can't start workers. " +
                "Two workers changing files in the same folder get in each other's way: give each its own worktree (where = worktree) unless it only reads. " +
                "Where a worker's branch goes (merge, pull request) the user picks on a card in your chat, and you are told: don't merge or push it yourself unless the user asks.",
                Properties((ApiFields.Agent, Types.String, $"Which agent: {AgentDefinitions.IdList}"), (ApiFields.Name, Types.String, "Its job in a few words, as the user reads it: Review the change"),
                    (ApiFields.Prompt, Types.String, "What it must do, with everything it needs to know"),
                    (ApiFields.Where, Types.String, "here (default): your folder. worktree: a git worktree of its own on a new branch, which the result names"),
                    (ApiFields.BranchFrom, Types.String, "With where = worktree: starter (default) branches from your branch, workspace from the branch the workspace's worktrees start from (for a job apart from yours)"),
                    (ApiFields.Review, Types.String, $"With where = worktree: which agent reviews the worker's branch before its report comes to you ({AgentDefinitions.IdList}), or none. Left out: the workspace's choice. Problems go back to the worker once; you get the report with what the review found")),
                [ApiFields.Agent, ApiFields.Name, ApiFields.Prompt]);
            yield break;
        }
        yield return Tool(WorkerToolNames.ReportBack, "Worker: says you are finished, with what you did or found. The agent that started you is woken with it and reads nothing else of yours, so make it complete: results, files changed, what is left. Call it once, as your last step, then end your turn.",
            Properties((ApiFields.Summary, Types.String, "What you did or found")), [ApiFields.Summary]);
        yield return Tool(WorkerToolNames.AskParent, "Worker: asks the agent that started you for a decision you can't make yourself. Then end your turn: its answer is typed to you as your next prompt.",
            Properties((ApiFields.Question, Types.String, "The question, with what it needs to answer it")), [ApiFields.Question]);
    }
}
