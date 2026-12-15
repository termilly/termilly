namespace Termilly.Desktop;

/// <summary>
/// A theme's colours for the window and start-up loader (#RRGGBB), whether it's a light theme, and its id (none in
/// colours saved before 1.10).
/// </summary>
internal sealed record ThemeWindowColors(string Background, string Frame, string Text, string Accent, bool Light, string? Id = null);

/// <summary>The rules for imported colour schemes, which the page follows too (js/constants.js's CUSTOM_THEME).</summary>
internal static class CustomThemeLimits
{
    /// <summary>What every imported theme's id starts with, so none takes a built-in one's.</summary>
    public const string IdPrefix = "custom-";
    public const int AnsiCount = 16;
    public const int MaxName = 60;
    /// <summary>The most imported schemes kept.</summary>
    public const int MaxThemes = 500;
    /// <summary>The biggest file read: a scheme is a few kilobytes; a whole Windows Terminal settings file fits too.</summary>
    public const int MaxFileBytes = 524288; // 512 KB
    /// <summary>The most files read at once (picked, or found in a folder), and all of them together at most.</summary>
    public const int MaxFiles = 1000;
    public const int MaxTotalBytes = 16777216; // 16 MB
    /// <summary>How deep into a folder's folders the files are looked for.</summary>
    public const int FolderDepth = 3;
}

/// <summary>
/// The kinds of line the Custom view shows (js/customview.js); your prompts and the final answer always show. As it
/// starts: every kind, and under a step only why a command failed.
/// </summary>
internal sealed record ViewPicks
{
    /// <summary>What the agent says before its final answer.</summary>
    public bool Words { get; init; } = true;
    public bool Thinking { get; init; } = true;
    /// <summary>Steps that read or list files.</summary>
    public bool Read { get; init; } = true;
    /// <summary>Searches, in the files and on the web.</summary>
    public bool Search { get; init; } = true;
    /// <summary>Edits and new files.</summary>
    public bool Edit { get; init; } = true;
    /// <summary>Commands and tests.</summary>
    public bool Run { get; init; } = true;
    /// <summary>Every other step: subagents, plans, questions, MCP tools.</summary>
    public bool Other { get; init; } = true;
    /// <summary>When a prompt or a reply was written.</summary>
    public bool Time { get; init; } = true;
    /// <summary>A turn's footer: how long it took and what it changed.</summary>
    public bool End { get; init; } = true;
    /// <summary>What shows under a step (SettingValues.ViewUnder).</summary>
    public string Under { get; init; } = SettingValues.ViewUnder.Default;

    /// <summary>Only what is said: no steps, and so nothing under them.</summary>
    public static ViewPicks WithoutSteps => new() { Read = false, Search = false, Edit = false, Run = false, Other = false, Under = SettingValues.ViewUnder.None };

    public ViewPicks Normalize() => this with { Under = SettingChecks.OneOf(Under, SettingValues.ViewUnder.All, SettingValues.ViewUnder.Default) };
}

/// <summary>
/// The Custom view's picks: the ones all agents show, and those of each agent set apart, by its kind (AgentKinds). An
/// agent with none follows All.
/// </summary>
internal sealed record CustomView
{
    public ViewPicks All { get; init; } = new();
    public IReadOnlyDictionary<string, ViewPicks>? Agents { get; init; }

    private static readonly string[] Kinds = [AgentKinds.Claude, AgentKinds.Codex, AgentKinds.Copilot, AgentKinds.OpenCode];

    public CustomView Normalize() => this with
    {
        All = (All ?? new()).Normalize(),
        Agents = (Agents ?? new Dictionary<string, ViewPicks>())
            .Where(a => Kinds.Contains(a.Key) && a.Value is not null)
            .ToDictionary(a => a.Key, a => a.Value.Normalize()),
    };
}

/// <summary>
/// A colour scheme imported from another terminal (Settings › Appearance › Theme): its terminal colours (#RRGGBB, the
/// 16 ANSI ones in order); the page works out the app's colours from them (js/themes.js).
/// </summary>
internal sealed record CustomTheme(string Id, string Name, string Background, string Foreground, string? Cursor, IReadOnlyList<string> Ansi)
{
    /// <summary>The theme as saved, or null when it isn't one (a bad id or colour, or not 16 ANSI colours).</summary>
    public CustomTheme? Normalize()
    {
        var colours = Ansi ?? [];
        if (SettingChecks.Trimmed(Name) is not { } name || Id is null || !Id.StartsWith(CustomThemeLimits.IdPrefix, StringComparison.Ordinal)
            || !SettingChecks.IsHexColour(Background) || !SettingChecks.IsHexColour(Foreground)
            || (Cursor is not null && !SettingChecks.IsHexColour(Cursor))
            || colours.Count != CustomThemeLimits.AnsiCount || !colours.All(SettingChecks.IsHexColour))
        {
            return null;
        }
        return this with { Name = name[..Math.Min(name.Length, CustomThemeLimits.MaxName)], Ansi = [.. colours] };
    }
}

/// <summary>One day in the agent cost ledger (js/cost.js): the total, and per workspace name.</summary>
internal sealed record CostDay(double Total, IReadOnlyDictionary<string, double>? Ws = null);

/// <summary>
/// A saved command or prompt with {{placeholders}} (js/snippets.js); Enter pressed after it unless told not to. Kind is
/// SettingValues.SnippetKind's (none: a command). Fill: whether the values Termilly knows ({{repo}}, {{branch}}) are
/// filled in rather than asked for; none means a prompt's are and a command's aren't, as before there were any.
/// </summary>
internal sealed record SnippetSetting(
    string Id,
    string Name,
    string Command,
    string? Description = null,
    bool Enter = true,
    string? Kind = null,
    bool? Fill = null);

/// <summary>
/// An environment terminals can be on (js/environments.js): production, staging. A terminal is on it when tagged
/// with its id, or its SSH host matches one of the glob patterns (*-prod*, 10.20.*).
/// </summary>
internal sealed record EnvironmentSetting(
    string Id,
    string Label,
    string Color,
    IReadOnlyList<string>? Patterns = null);

/// <summary>
/// A regular expression run over each new output line (js/triggers.js). Action: highlight, capture (highlight and
/// keep in the captured-lines panel), notify or attention. Scope: all, tag:&lt;name&gt; or profile:&lt;id&gt;.
/// </summary>
internal sealed record TriggerSetting(
    string Id,
    string Pattern,
    string Action = SettingValues.TriggerAction.Default,
    string Scope = SettingValues.TriggerScope.Default,
    bool Enabled = true,
    string? Name = null,
    string? Color = null,
    bool CaseSensitive = false);

/// <summary>A shell the user defined in Settings: any command line, with its own folder, variables and tags.</summary>
/// <param name="Icon">Badge to show: one of SettingValues.ProfileIcon.</param>
internal sealed record CustomProfile(
    string Id,
    string Name,
    string CommandLine,
    string? WorkingDirectory = null,
    IReadOnlyDictionary<string, string>? Environment = null,
    IReadOnlyList<string>? Tags = null,
    string Icon = SettingValues.ProfileIcon.Default);

/// <summary>
/// A web page or program started from Termilly (Actions.cs, js/actions.js): from the palette, a shortcut, or the
/// terminal's right-click menu. Target and Arguments may hold {placeholders} (ActionPlaceholders).
/// </summary>
/// <param name="Target">A web address (http://, https://, {repo}) or a program: a name on the PATH or a full path.</param>
/// <param name="Arguments">A program's arguments, split as a shell would.</param>
/// <param name="Shortcut">Keys that run it while Termilly has focus, as "Ctrl+Alt+B".</param>
/// <param name="Menu">On the terminal's right-click menu, when what it needs is there.</param>
internal sealed record ActionSetting(
    string Id,
    string Name,
    string Target,
    string? Arguments = null,
    string? Shortcut = null,
    bool Menu = false,
    bool Enabled = true);

/// <summary>
/// The user's own text for one of the agent guides (SettingValues.GuideKind), and the version of our default it was
/// made from: when our default changes later, Settings says so and keeps the user's (js/guiderules.js).
/// </summary>
internal sealed record GuideEdit(string Text, int Version)
{
    /// <summary>The longest guide kept: a few paragraphs, not a manual (each is sent with an agent's first prompt).</summary>
    public const int MaxText = 8000;

    /// <summary>Null when there's too much text. An empty one stays: the user wants none of ours.</summary>
    public GuideEdit? Normalize() => Text is { Length: <= MaxText } ? this with { Version = Math.Max(Version, 1) } : null;
}

/// <summary>
/// An agent picked to start on something later (the done card's reviewer, js/worktreereviewrules.js): its kind
/// (ProfileIcons' agents), its model and its effort, each empty for the agent's own.
/// </summary>
internal sealed record AgentPick(string Agent, string? Model, string? Effort)
{
    private const int MaxModel = 200;
    private const int MaxEffort = 16;
    private const string ModelMarks = "._/:-";
    private static readonly string[] Agents = [ProfileIcons.Claude, ProfileIcons.Codex, ProfileIcons.Copilot, ProfileIcons.OpenCode];

    /// <summary>A model's name as the agents write them: letters, digits and . _ / : - only.</summary>
    private static bool IsModel(string? model) => model is { Length: > 0 and <= MaxModel } && model.All(c => char.IsAsciiLetterOrDigit(c) || ModelMarks.Contains(c));

    /// <summary>An effort level: a lower-case word (the agents' own lists differ, Codex's has none and minimal).</summary>
    private static bool IsEffort(string? effort) => effort is { Length: > 0 and <= MaxEffort } && effort.All(char.IsAsciiLetterLower);

    /// <summary>This pick as it can be started, or null when its agent isn't one Termilly starts.</summary>
    public AgentPick? Normalize() => Agents.Contains(Agent, StringComparer.Ordinal)
        ? new AgentPick(Agent, IsModel(Model) ? Model : "", IsEffort(Effort) ? Effort : "")
        : null;
}
