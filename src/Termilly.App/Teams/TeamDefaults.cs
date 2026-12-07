namespace Termilly.Desktop.Teams;

/// <summary>One version of our instructions for a role, and the release it came with.</summary>
internal sealed record RoleDefault(int Version, string Release, string Text);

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

    private static IReadOnlyList<RoleDefault> First(string text) => [new(InBriefVersion, FirstRelease, text)];
}
