namespace Termilly.Desktop.Teams;

/// <summary>One version of our instructions for a role, and the release it came with.</summary>
internal sealed record RoleDefault(int Version, string Release, string Text);

/// <summary>What the instructions editor shows for a role: our default now and before, and Termilly's part (read only).</summary>
internal sealed record RoleTexts(string Role, RoleDefault Current, IReadOnlyList<RoleDefault> Earlier, string Termilly);

/// <summary>
/// Our instructions for each role, as the Instructions field shows them. Older versions stay, so an edited copy can be
/// compared with the one it was made from. Version 1 is part of the brief's own sentences (TeamBriefs); a later one is
/// given to a member you didn't edit as written here.
/// </summary>
internal sealed class TeamDefaults(IReadOnlyDictionary<string, IReadOnlyList<RoleDefault>> versions)
{
    /// <summary>The version whose meaning TeamBriefs' own sentences carry.</summary>
    public const int InBriefVersion = 1;

    private const string FirstRelease = "1.11.0";

    public static TeamDefaults Ours { get; } = new(new Dictionary<string, IReadOnlyList<RoleDefault>>
    {
        [TeamRoles.Orchestrator] = First("Read the code you need before you plan, and keep the tasks small. Keep your turns short."),
        [TeamRoles.Builder] = First("Change only what the task needs, with tests."),
        [TeamRoles.Reviewer] = First("Read the change (git diff against the branch it started from, git log) and run its tests if you can."),
        [TeamRoles.Designer] = First("Make three different mock-ups as HTML files."),
    });

    public RoleDefault Latest(string role) => versions[role].MaxBy(d => d.Version)!;

    public RoleDefault? Find(string role, int version) => versions[role].FirstOrDefault(d => d.Version == version);

    public IReadOnlyList<RoleTexts> ForPage() => [.. TeamRoles.All.Select(role =>
    {
        var current = Latest(role);
        var earlier = versions[role].Where(d => d.Version < current.Version).OrderBy(d => d.Version);
        return new RoleTexts(role, current, [.. earlier], TeamBriefs.TermillyPart(role));
    })];

    /// <summary>
    /// A team as it's saved: instructions of our roles left blank, or the same as our default now, are ours (null), so
    /// a newer default reaches them.
    /// </summary>
    public TeamDefinition AsSaved(TeamDefinition team) =>
        team.Members.Any(IsOurs) ? team with { Members = [.. team.Members.Select(m => IsOurs(m) ? m with { Instructions = null, DefaultVersion = null } : m)] } : team;

    private bool IsOurs(TeamMemberSpec member) =>
        member is { Specialist: null, Instructions: { } text } && TeamRoles.All.Contains(member.Role)
        && (string.IsNullOrWhiteSpace(text) || text.Trim() == Latest(member.Role).Text);

    private static IReadOnlyList<RoleDefault> First(string text) => [new(InBriefVersion, FirstRelease, text)];
}
