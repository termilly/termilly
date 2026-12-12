using System.Text.Json.Nodes;
using Fields = Termilly.Shared.HookMessage.Fields;

namespace Termilly.Desktop;

/// <summary>
/// What a status line message reports (Termilly.Agent/StatusLine.cs on this PC, shell/remote/termilly-hook.sh on a
/// server): the plan's limits, the context, Claude's cost, its model and its effort. A server's comes as text in its terminal,
/// which anything printed there can forge, so every figure is kept within bounds here, not only where it was sent.
/// </summary>
internal static class AgentStatus
{
    /// <summary>Percentages (context, plan limits) are kept within this.</summary>
    private const double MaxPercent = 100;
    /// <summary>The most a session's cost may say, in dollars: it goes into the day's totals.</summary>
    private const double MaxCostUsd = 100_000;
    /// <summary>The longest model id passed on.</summary>
    private const int MaxModel = 100;

    /// <summary>A status line's report; null for other messages.</summary>
    public static StatusReport? Of(JsonObject message)
    {
        var limits = Limits(message);
        var context = Context(message);
        var cost = CostOf(message, Fields.Usd) is { } usd
            ? new ClaudeCost(Math.Clamp(usd, 0, MaxCostUsd), CostOf(message, Fields.DurationMs) is { } ms ? Math.Max(0, ms) : null)
            : null;
        var model = message[Fields.Model] is JsonValue m && m.TryGetValue<string>(out var id) && id.Length is > 0 and <= MaxModel ? id : null;
        var effort = message[Fields.Effort] is JsonValue e && e.TryGetValue<string>(out var level) && EffortLevels.Has(level) ? level : null;
        return limits is null && context is null && cost is null && model is null && effort is null
            ? null
            : new StatusReport(limits, context, cost, model, effort);
    }

    /// <summary>The context figures a status line message carries; null for other messages and older Claude Code.</summary>
    private static ContextFigures? Context(JsonObject message) =>
        message[Fields.Context] is JsonObject c && Number(c[Fields.Used]) is { } used && Number(c[Fields.Size]) is { } size && size > 0
            ? new ContextFigures(Math.Clamp(used, 0, MaxPercent), (long)size, Number(c[Fields.Tokens]) is { } t ? (long)t : null)
            : null;

    /// <summary>The plan limits a status line message carries; null for other messages.</summary>
    private static PlanLimits? Limits(JsonObject message)
    {
        if (message[Fields.Limits] is not JsonObject limits)
        {
            return null;
        }
        static PlanWindow? Window(JsonNode? node) =>
            node is JsonObject w && Number(w[Fields.Used]) is { } used
                ? new PlanWindow(Math.Clamp(used, 0, MaxPercent), Number(w[Fields.ResetsAt]) is { } at ? (long)at : null)
                : null;
        return new PlanLimits(Window(limits[Fields.FiveHour]), Window(limits[Fields.SevenDay]));
    }

    /// <summary>A figure from a status line message's cost (Claude's own: dollars, duration), or null.</summary>
    private static double? CostOf(JsonObject message, string name) =>
        message[Fields.Cost] is JsonObject cost ? Number(cost[name]) : null;

    private static double? Number(JsonNode? node) =>
        node is JsonValue v && v.TryGetValue<double>(out var n) && double.IsFinite(n) ? n : null;
}
