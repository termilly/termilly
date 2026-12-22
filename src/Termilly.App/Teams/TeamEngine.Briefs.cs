namespace Termilly.Desktop.Teams;

/// <summary>
/// How a member gets what it's told when it starts: on its command line when it's short, else it reads it with
/// read_brief. On Windows npm's codex.cmd runs through cmd, which refuses a command line over 8,191 characters, and the
/// agent never started.
/// </summary>
internal sealed partial class TeamEngine
{
    /// <summary>
    /// The longest brief that goes on a command line: half of what cmd takes, as Codex's hooks (CodexStarter),
    /// the program's path and quoting share it.
    /// </summary>
    internal const int MaxTypedBrief = 4000;

    /// <summary>How much read_brief gives at once: agents cut a tool's answer that is much longer.</summary>
    private const int BriefPartLength = 20_000;

    /// <summary>
    /// Opens a member's terminal with its agent on a prompt, its session resumed when it has one. The whole brief is kept
    /// for read_brief, also for a resumed session: it may have been cut off before it had read all of it.
    /// </summary>
    private void Open(TeamRun run, RunMember member, string folder, string prompt, string brief)
    {
        member.State = MemberStates.Starting;
        member.Brief = brief;
        var typed = prompt.Length <= MaxTypedBrief && !LosesYourLines(run.Team, prompt) ? prompt : TeamBriefs.ReadBrief(member);
        member.Launch = NewId();
        var reviewer = member.Role == TeamRoles.Reviewer;
        terminals.Open(new MemberLaunch(run.Id, member.Id, member.Name, member.Agent, member.Model, reviewer, folder, Plain(typed), member.Session, member.Shown, member.Launch,
            AllowEverything: run.AllowEverything && !reviewer, AllowEdits: run.AllowEdits && !reviewer, Effort: member.Effort));
    }

    /// <summary>
    /// Whether typing it would run your lines together: <see cref="Plain"/> makes it one line. Our own text is typed as
    /// it always was.
    /// </summary>
    private static bool LosesYourLines(TeamDefinition team, string prompt) =>
        team.Members.Select(m => m.Instructions).Append(team.HouseRules)
            .Any(text => text?.Trim() is { } yours && yours.AsSpan().IndexOfAny('\r', '\n') >= 0 && prompt.Contains(yours, StringComparison.Ordinal));

    /// <summary>What the caller was started on, a part at a time (from 1).</summary>
    public string Brief(string pane, int part) => AsMember(pane, null, (_, member) =>
    {
        var parts = PartsOf(member.Brief);
        if (part < 1 || part > parts.Count)
        {
            throw new TeamRuleException(parts.Count == 0 ? "You have no brief: read_board shows where things are." : $"Your brief has parts 1 to {parts.Count}.");
        }
        return part == parts.Count ? parts[part - 1] : $"{parts[part - 1]}\n\n(Part {part} of {parts.Count}: call read_brief with part {part + 1} for the next.)";
    });

    /// <summary>A text in parts read_brief can give, each ending at a line's end or a space when there's one.</summary>
    private static List<string> PartsOf(string text)
    {
        var parts = new List<string>();
        while (text.Length > BriefPartLength)
        {
            var end = text.LastIndexOf('\n', BriefPartLength - 1);
            end = end > 0 ? end : text.LastIndexOf(' ', BriefPartLength - 1);
            end = end > 0 ? end : BriefPartLength - 1;
            end -= char.IsHighSurrogate(text[end]) ? 1 : 0; // an emoji stays whole
            parts.Add(text[..(end + 1)]);
            text = text[(end + 1)..];
        }
        return text.Length > 0 ? [.. parts, text] : parts;
    }
}
