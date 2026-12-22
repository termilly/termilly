namespace Termilly.Desktop.Teams;

/// <summary>
/// The teams with their members' details read from the saved members, so a member changed once is changed in every
/// team it's in. Before the first members are made, today's teams give them.
/// </summary>
internal sealed class LinkedTeams(ITeamDefinitions saved, IMemberLibrary members, TeamDefaults defaults) : ITeamDefinitions, ITeamMembers
{
    private readonly Lock _lock = new();

    public IReadOnlyList<TeamDefinition> All()
    {
        MakeMembersOnce();
        var byId = members.All().ToDictionary(m => m.Id);
        return [.. saved.All().Select(t => Filled(t, byId))];
    }

    public TeamDefinition? Find(string id) => All().FirstOrDefault(t => t.Id == id);

    public void Save(TeamDefinition team)
    {
        MakeMembersOnce();
        var filled = Filled(team, members.All().ToDictionary(m => m.Id));
        OneOfEachRole(filled);
        saved.Save(filled);
    }

    public void Delete(string id) => saved.Delete(id);

    public IReadOnlyList<TeamMember> Members()
    {
        MakeMembersOnce();
        return members.All();
    }

    public void SaveMember(TeamMember member)
    {
        MakeMembersOnce();
        var all = members.All();
        var id = string.IsNullOrWhiteSpace(member.Id) ? NewId() : member.Id;
        members.Save(MemberRules.Checked(member with { Id = id }, all, defaults));
    }

    public void DeleteMember(string id)
    {
        MakeMembersOnce();
        foreach (var team in saved.All().Where(t => t.Members.Any(m => m.Member == id)))
        {
            saved.Save(team with { Members = [.. team.Members.Where(m => m.Member != id)] });
        }
        members.Delete(id);
    }

    private void MakeMembersOnce()
    {
        lock (_lock)
        {
            if (members.Made)
            {
                return;
            }
            var made = MembersFromTeams.Make(saved.All(), NewId);
            members.SaveAll(made.Members);
            foreach (var team in made.Teams)
            {
                saved.Save(team);
            }
        }
    }

    private static TeamDefinition Filled(TeamDefinition team, Dictionary<string, TeamMember> byId) =>
        team.Members.Any(m => m.Member is { } id && byId.ContainsKey(id))
            ? team with { Members = [.. team.Members.Select(m => m.Member is { } id && byId.TryGetValue(id, out var member) ? member.InTeam(m.Starts) : m)] }
            : team;

    /// <summary>A run names our roles' members by their role, so a team has one of each; a second one is a specialist.</summary>
    private static void OneOfEachRole(TeamDefinition team)
    {
        var twice = team.Members.Where(m => m.Specialist is null).GroupBy(m => m.Role).FirstOrDefault(g => g.Count() > 1);
        if (twice is not null)
        {
            throw new TeamRuleException($"{team.Name} has two {TeamRoles.NameOf(twice.Key)}s. A team has one of each; make the other a specialist.");
        }
    }

    private static string NewId() => "m" + Guid.NewGuid().ToString("N")[..10];
}

/// <summary>The first members, made from the teams as they were: one for each different line, linked from its teams.</summary>
internal static class MembersFromTeams
{
    /// <summary>The members, and the teams linking them.</summary>
    public sealed record Made(IReadOnlyList<TeamMember> Members, IReadOnlyList<TeamDefinition> Teams);

    public static Made Make(IReadOnlyList<TeamDefinition> teams, Func<string> newId)
    {
        var made = new List<TeamMember>();
        var linked = teams.Select(team => team with { Members = [.. team.Members.Select(spec => spec with { Member = MemberFor(spec, made, newId).Id })] }).ToList();
        return new(made, linked);
    }


    private static TeamMember MemberFor(TeamMemberSpec spec, List<TeamMember> made, Func<string> newId)
    {
        var same = made.FirstOrDefault(m => SameAs(m, spec));
        if (same is not null)
        {
            return same;
        }
        var name = FreeName(spec, made);
        var member = new TeamMember(newId(), name, spec.Role, spec.Agent, spec.Model, spec.Effort, spec.Starts, spec.Instructions, spec.DefaultVersion, spec.Specialist is { } s ? s with { Name = name } : null);
        made.Add(member);
        return member;
    }

    private static bool SameAs(TeamMember m, TeamMemberSpec s) =>
        m.Role == s.Role && m.Agent == s.Agent && m.Model == s.Model && m.Effort == s.Effort && m.Instructions == s.Instructions
        && m.Specialist?.Name == s.Specialist?.Name && m.Specialist?.When == s.Specialist?.When && m.Specialist?.EveryTask == s.Specialist?.EveryTask
        && (m.Specialist?.Files ?? []).SequenceEqual(s.Specialist?.Files ?? []);

    /// <summary>Its role's name, or the specialist's; when that's taken, with its model or agent after it, then a number.</summary>
    private static string FreeName(TeamMemberSpec spec, List<TeamMember> made)
    {
        var plain = spec.Specialist?.Name ?? TeamRoles.NameOf(spec.Role);
        var what = spec.Model.Length > 0 ? spec.Model : spec.Agent;
        var tries = new[] { plain, $"{plain} ({char.ToUpperInvariant(what[0])}{what[1..]})" }.Concat(Enumerable.Range(2, int.MaxValue - 2).Select(n => $"{plain} {n}"));
        return tries.First(name => !made.Any(m => string.Equals(m.Name, name, StringComparison.OrdinalIgnoreCase)));
    }
}
