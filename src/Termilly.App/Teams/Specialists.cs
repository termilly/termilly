using System.Text.RegularExpressions;

namespace Termilly.Desktop.Teams;

/// <summary>A member of your own, besides our roles; what it works as (builder or reviewer) is its spec's role.</summary>
/// <param name="Name">What it's called, in the plan and everywhere in a run.</param>
/// <param name="When">When the Orchestrator gives it a task.</param>
/// <param name="Files">Patterns of the files it may change (none: any; a builder only).</param>
/// <param name="ImportedFrom">The name of the file its instructions came from.</param>
/// <param name="EveryTask">It reviews every task, whatever the plan says (a reviewer only; Implement's window).</param>
internal sealed record Specialist(string Name, string When = "", IReadOnlyList<string>? Files = null, string? ImportedFrom = null, bool EveryTask = false);

/// <summary>The fields of a specialist a save can be refused for, as the page names them.</summary>
internal static class SpecialistFields
{
    public const string Name = "name";
    public const string Instructions = "instructions";
}

/// <summary>Which member of the team sent, and which of its fields, so the form can open there.</summary>
internal sealed record SpecialistRefusal(int Row, string Field);

/// <summary>A team not saved because of one of its specialists.</summary>
internal sealed class SpecialistRefusedException(string message, SpecialistRefusal at) : TeamRuleException(message)
{
    public SpecialistRefusal At { get; } = at;
}

/// <summary>What a team's specialists must have before it's saved. A team without any isn't checked.</summary>
internal static partial class Specialists
{
    /// <summary>Names a run already uses for others, besides our roles' and the numbered builders'.</summary>
    private static readonly string[] Taken = [.. TeamRoles.All, TeamParties.You, TeamParties.Termilly];

    /// <summary>The team as it's saved, its specialists' names trimmed; refused, saying which, when one can't be.</summary>
    public static TeamDefinition Checked(TeamDefinition team)
    {
        if (team.Members.All(m => m.Specialist is null))
        {
            return team;
        }
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        return team with { Members = [.. team.Members.Select((m, row) => m.Specialist is { } s ? Checked(m, s, names, row) : m)] };
    }

    private static TeamMemberSpec Checked(TeamMemberSpec member, Specialist specialist, HashSet<string> names, int row)
    {
        SpecialistRefusedException Refused(string why, string field = SpecialistFields.Name) => new(why, new SpecialistRefusal(row, field));
        var name = specialist.Name?.Trim() ?? "";
        if (name.Length == 0)
        {
            throw Refused("A specialist needs a name.");
        }
        if (Taken.Contains(name, StringComparer.OrdinalIgnoreCase) || NumberedBuilder().IsMatch(name) || MemberId().IsMatch(name))
        {
            throw Refused($"\"{name}\" is a name Termilly uses: give the specialist another.");
        }
        if (!names.Add(name))
        {
            throw Refused($"Two specialists are called \"{name}\".");
        }
        if (member.Role is not (TeamRoles.Builder or TeamRoles.Reviewer))
        {
            throw Refused($"{name} works as a Builder or a Reviewer.");
        }
        if (string.IsNullOrWhiteSpace(member.Instructions))
        {
            throw Refused($"{name} needs instructions.", SpecialistFields.Instructions);
        }
        return member with { Specialist = specialist with { Name = name, Files = member.Role == TeamRoles.Builder ? specialist.Files : null } };
    }

    [GeneratedRegex(@"^builder\s*\d+$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex NumberedBuilder();

    /// <summary>A builder's or specialist's id in a run ("b1", "s2"): a message can be sent to an id as to a name.</summary>
    [GeneratedRegex(@"^[bs]\d+$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex MemberId();
}
