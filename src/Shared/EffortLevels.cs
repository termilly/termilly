namespace Termilly.Shared;

/// <summary>
/// Claude Code's effort levels (/effort, --effort, its status line's effort.level): how hard its model thinks. The page
/// names them (js/agentmodels.js CLAUDE_EFFORTS); anything else a status line says is dropped.
/// </summary>
internal static class EffortLevels
{
    public const string Low = "low";
    public const string Medium = "medium";
    public const string High = "high";
    public const string ExtraHigh = "xhigh";
    public const string Max = "max";

    /// <summary>Every level, least first.</summary>
    public static readonly IReadOnlyList<string> All = [Low, Medium, High, ExtraHigh, Max];

    /// <summary>Whether Claude Code has this level.</summary>
    public static bool Has(string? level) => level is not null && All.Contains(level, StringComparer.Ordinal);
}
