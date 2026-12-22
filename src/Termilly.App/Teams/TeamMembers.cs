using System.IO;
using System.Text.Json;

namespace Termilly.Desktop.Teams;

/// <summary>
/// A team member saved once (Settings › Teams › Team members), picked by teams and by Implement: what it does, the
/// agent and model it runs, and its instructions. A team links it by <see cref="Id"/> and sets only when it starts.
/// </summary>
/// <param name="Starts">When it starts in a team it's added to; each team can change it.</param>
/// <param name="Instructions">What you wrote for it; null: ours for its role.</param>
/// <param name="DefaultVersion">The version of our default your instructions were made from.</param>
/// <param name="Specialist">Set for a member of your own beside our roles; its name is the member's.</param>
internal sealed record TeamMember(
    string Id, string Name, string Role, string Agent, string Model, string Effort, string Starts,
    string? Instructions = null, int? DefaultVersion = null, Specialist? Specialist = null)
{
    /// <summary>The member as a team's line: its details, and when it starts in that team.</summary>
    public TeamMemberSpec InTeam(string starts) => new(Role, Agent, Model, starts, Instructions, DefaultVersion, Specialist, Effort, Id);
}

/// <summary>The saved team members.</summary>
internal interface IMemberLibrary
{
    /// <summary>Whether members were made yet: false only before the first start with them, when today's teams give them.</summary>
    bool Made { get; }
    IReadOnlyList<TeamMember> All();
    TeamMember? Find(string id);
    /// <summary>Adds a member, or replaces the one with its id.</summary>
    void Save(TeamMember member);
    void SaveAll(IReadOnlyList<TeamMember> members);
    void Delete(string id);
}

/// <summary>The members, as the page edits them; a change reaches every team the member is in.</summary>
internal interface ITeamMembers
{
    /// <summary>The members, made from today's teams the first time.</summary>
    IReadOnlyList<TeamMember> Members();
    /// <summary>Adds a member, or saves changes to one.</summary>
    void SaveMember(TeamMember member);
    /// <summary>Deletes a member and takes it out of every team it was in.</summary>
    void DeleteMember(string id);
}

/// <summary>members.json in the data folder.</summary>
internal sealed class MemberLibraryFile(string path) : IMemberLibrary
{
    public const string FileName = "members.json";
    private readonly Lock _lock = new();

    private sealed record Saved(List<TeamMember> Members);

    public bool Made => File.Exists(path);

    public IReadOnlyList<TeamMember> All()
    {
        lock (_lock)
        {
            return Read().Members;
        }
    }

    public TeamMember? Find(string id) => All().FirstOrDefault(m => m.Id == id);

    public void Save(TeamMember member)
    {
        lock (_lock)
        {
            var saved = Read();
            var at = saved.Members.FindIndex(m => m.Id == member.Id);
            if (at < 0)
            {
                saved.Members.Add(member);
            }
            else
            {
                saved.Members[at] = member;
            }
            Write(saved);
        }
    }

    public void SaveAll(IReadOnlyList<TeamMember> members)
    {
        lock (_lock)
        {
            Write(new Saved([.. members]));
        }
    }

    public void Delete(string id)
    {
        lock (_lock)
        {
            var saved = Read();
            saved.Members.RemoveAll(m => m.Id == id);
            Write(saved);
        }
    }

    private Saved Read()
    {
        try
        {
            return File.Exists(path) ? JsonSerializer.Deserialize<Saved>(File.ReadAllText(path), TeamJson.Options) ?? new([]) : new([]);
        }
        catch (JsonException)
        {
            return new([]); // a damaged file: no members, and the teams keep the details they last had
        }
    }

    private void Write(Saved saved) => AppPaths.WriteAtomically(path, JsonSerializer.Serialize(saved, TeamJson.Options));
}

/// <summary>What a member needs before it's saved.</summary>
internal static class MemberRules
{
    /// <summary>The member as it's saved, its name trimmed; refused, saying why, when it can't be.</summary>
    public static TeamMember Checked(TeamMember member, IReadOnlyList<TeamMember> others, TeamDefaults defaults)
    {
        var name = member.Name?.Trim() ?? "";
        if (name.Length == 0)
        {
            throw Refused("A member needs a name.");
        }
        if (others.Any(o => o.Id != member.Id && string.Equals(o.Name.Trim(), name, StringComparison.OrdinalIgnoreCase)))
        {
            throw Refused($"There's a member called \"{name}\" already.");
        }
        if (!TeamRoles.All.Contains(member.Role) || !TeamAgents.All.Contains(member.Agent) || !TeamStarts.All.Contains(member.Starts))
        {
            throw new TeamRuleException($"{name}'s role, agent or start isn't one Termilly knows.");
        }
        var named = member with { Name = name, Specialist = member.Specialist is { } s ? s with { Name = name } : null };
        var asTeam = new TeamDefinition("", name, [named.InTeam(named.Starts)], new TeamAsks(), 1, 0, 0);
        var spec = defaults.AsSaved(Specialists.Checked(asTeam)).Members[0];
        return named with { Instructions = spec.Instructions, DefaultVersion = spec.DefaultVersion, Specialist = spec.Specialist };
    }

    private static SpecialistRefusedException Refused(string why) => new(why, new SpecialistRefusal(0, SpecialistFields.Name));
}
