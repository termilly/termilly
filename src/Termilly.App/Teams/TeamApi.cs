using System.Text.Json.Nodes;
using Termilly.Shared;

namespace Termilly.Desktop.Teams;

/// <summary>
/// The team tools' calls (ApiMethods.Team), from a member's MCP server through the pipe: read from the request, checked
/// and done by the engine, answered with a line the agent reads. The caller is its terminal (from), never what it says.
/// </summary>
internal sealed class TeamApi(TeamEngine engine, TeamChecks checks)
{
    /// <summary>review_task's verdict that approves; anything else sends it back.</summary>
    public const string Approve = "approve";

    /// <summary>The engine's answer, or why the call was refused.</summary>
    internal sealed record Reply(string? Text, string? Error);

    public Reply Handle(JsonObject request)
    {
        var pane = request[ApiFields.From].AsText() ?? "";
        try
        {
            return new Reply(Call(request[ApiFields.Method].AsText() ?? "", pane, request), null);
        }
        catch (TeamRuleException e)
        {
            return new Reply(null, e.Message);
        }
    }

    private string Call(string method, string pane, JsonObject r) => method switch
    {
        ApiMethods.TeamBoard => engine.Board(pane),
        ApiMethods.TeamBrief => engine.Brief(pane, r[ApiFields.Part].AsInt() ?? (int.TryParse(Text(r, ApiFields.Part), out var part) ? part : 1)),
        ApiMethods.TeamGoalLine => engine.SummarizeGoal(pane, Text(r, ApiFields.Summary)),
        ApiMethods.TeamPlan => engine.ProposePlan(pane, Plan(r), Text(r, ApiFields.Note), new PlanExtras(Lines(r, ApiFields.LeftOut), Questions(r), Text(r, ApiFields.Short))),
        ApiMethods.TeamReport => engine.Report(pane, Text(r, ApiFields.Outcome), Text(r, ApiFields.Commit), Text(r, ApiFields.Summary), Text(r, ApiFields.Question), Lines(r, ApiFields.Choices), Text(r, ApiFields.Recommended)),
        ApiMethods.TeamAnswer => engine.AnswerBuilder(pane, Number(r), Text(r, ApiFields.Answer)),
        ApiMethods.TeamPass => engine.PassToYou(pane, Number(r), Text(r, ApiFields.Question), Lines(r, ApiFields.Choices), Text(r, ApiFields.Recommended)),
        ApiMethods.TeamReview => engine.Review(pane, Text(r, ApiFields.Commit), Text(r, ApiFields.Verdict) == Approve, Text(r, ApiFields.Findings)),
        ApiMethods.TeamPost => engine.Post(pane, Text(r, ApiFields.To), Text(r, ApiFields.Text)),
        ApiMethods.TeamDone => Done(pane, SummaryOf(r)),
        ApiMethods.TeamList => engine.TeamList(),
        ApiMethods.TeamStart => engine.StartFromAgent(pane, Text(r, ApiFields.Team), Text(r, ApiFields.Goal), Text(r, ApiFields.Folder), Lines(r, ApiFields.Files), checks.Typed(Text(r, ApiFields.Folder))),
        _ => throw new TeamRuleException($"Unknown team call {method}."),
    };

    private static string Text(JsonObject r, string field) => r[field].AsText()?.Trim() ?? "";

    /// <summary>
    /// looks_done's summary: the verdict line, whether the goal is met (unless it says not), a sentence per task
    /// ([{number, says}]) and what was noticed (a list); lists may come as JSON text.
    /// </summary>
    internal static LooksDoneSaid SummaryOf(JsonObject r)
    {
        var notes = ListNode(r, ApiFields.Tasks) is JsonArray tasks
            ? tasks.OfType<JsonObject>().Select(t => new TaskNote(t[ApiFields.Number].AsInt() ?? 0, Text(t, ApiFields.Says))).Where(n => n.Number > 0 && n.Says.Length > 0).ToList()
            : [];
        IReadOnlyList<string> noticed = ListNode(r, ApiFields.Noticed) is JsonArray list
            ? [.. list.Select(n => n.AsText()?.Trim() ?? "").Where(s => s.Length > 0)]
            : Text(r, ApiFields.Noticed) is { Length: > 0 } one ? [one] : [];
        return new LooksDoneSaid(Text(r, ApiFields.Summary), r[ApiFields.Met].AsBool() ?? !string.Equals(Text(r, ApiFields.Met), bool.FalseString, StringComparison.OrdinalIgnoreCase), notes, noticed);
    }

    private string Done(string pane, LooksDoneSaid said) => engine.Done(pane, said.Text, said.Met, said.Tasks, said.Noticed);

    /// <summary>A list field as given, or parsed from the JSON text an agent sent instead.</summary>
    private static JsonNode? ListNode(JsonObject r, string field) => r[field] is JsonValue v && v.AsText() is { } text ? Parse(text) : r[field];

    private static int Number(JsonObject r) => r[ApiFields.Number].AsInt() ?? (int.TryParse(Text(r, ApiFields.Number).TrimStart('#'), out var n) ? n : throw new TeamRuleException("Which task: its number."));

    /// <summary>A list given as an array or as comma-separated text (agents send either).</summary>
    private static IReadOnlyList<string> List(JsonObject r, string field) => r[field] switch
    {
        JsonArray a => [.. a.Select(n => n.AsText()?.Trim() ?? "").Where(s => s.Length > 0)],
        var n => [.. (n.AsText() ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)],
    };

    /// <summary>propose_plan's tasks: [{title, details, after: [1, 2], design}], or the same as JSON text.</summary>
    private static List<PlannedTask> Plan(JsonObject r)
    {
        var node = r[ApiFields.Plan] is JsonValue v && v.AsText() is { } text ? Parse(text) : r[ApiFields.Plan];
        if (node is not JsonArray tasks)
        {
            throw new TeamRuleException("plan is a list of tasks: [{\"title\": ..., \"details\": ..., \"after\": [1], \"design\": false}].");
        }
        return [.. tasks.OfType<JsonObject>().Select(t => new PlannedTask(
            Text(t, ApiFields.Title), Text(t, ApiFields.Details), After(t[ApiFields.After]), t[ApiFields.Design].AsBool() == true,
            Text(t, ApiFields.DoneWhen), Lines(t, ApiFields.Files), Text(t, ApiFields.Who)))
            .Where(t => t.Title.Length > 0)];
    }

    /// <summary>A list given as an array, as JSON text, or as comma-separated text.</summary>
    private static IReadOnlyList<string> Lines(JsonObject r, string field) => ListNode(r, field) is JsonArray a ? List(new JsonObject { [field] = a.DeepClone() }, field) : List(r, field);

    /// <summary>The plan's questions for you: each {question, choices, recommended}, or just the question as text.</summary>
    private static List<PlanQuestion> Questions(JsonObject r) => ListNode(r, ApiFields.Questions) is JsonArray a
        ? [.. a.Select(n => n is JsonObject q
                ? new PlanQuestion(Text(q, ApiFields.Question), Lines(q, ApiFields.Choices), Text(q, ApiFields.Recommended))
                : new PlanQuestion(n.AsText()?.Trim() ?? "", [], ""))
            .Where(q => q.Question.Length > 0)]
        : [];

    private static IReadOnlyList<int> After(JsonNode? node) => node switch
    {
        JsonArray a => [.. a.Select(n => n.AsInt() ?? (int.TryParse(n.AsText()?.TrimStart('#'), out var x) ? x : 0)).Where(n => n > 0)],
        _ => [.. (node.AsText() ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(s => int.TryParse(s.TrimStart('#'), out var x) ? x : 0).Where(n => n > 0)],
    };

    private static JsonNode? Parse(string text)
    {
        try
        {
            return JsonNode.Parse(text);
        }
        catch (System.Text.Json.JsonException)
        {
            return null;
        }
    }
}
