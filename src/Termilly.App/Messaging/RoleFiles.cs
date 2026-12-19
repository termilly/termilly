using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Messaging;

// A member's instructions imported from and exported to .md files (js/teamrolefiles.js, Features/RoleFiles.cs).

internal static partial class FromPage
{
    /// <summary>The role files Import offers for a team.</summary>
    internal sealed record RoleFilesList(string? RequestId = null, string TeamId = "") : IPageMessage
    {
        public static string Type => "roleFiles:list";
    }

    /// <summary>A listed file to import, or with no <see cref="Path"/> one picked in the open dialog.</summary>
    internal sealed record RoleFilesImport(string? RequestId = null, string? Path = null) : IPageMessage
    {
        public static string Type => "roleFiles:import";
    }

    /// <summary>A member's role to save as a file, where the save dialog says.</summary>
    internal sealed record RoleFilesExport(
        string? RequestId = null, string TeamId = "", string Name = "", string Description = "", string Model = "", string Instructions = "") : IPageMessage
    {
        public static string Type => "roleFiles:export";
    }
}

/// <summary>What a file gave: its name, and what it holds.</summary>
internal sealed record ImportedRole(string File, string? Name, string? Description, string? Model, string Instructions);

internal static partial class ToPage
{
    internal sealed record RoleFilesListed(string? RequestId, IReadOnlyList<RoleFileGroup> Groups) : IHostMessage
    {
        public static string Type => "roleFiles:listed";
    }

    /// <summary>No role and no error: the dialog was cancelled.</summary>
    internal sealed record RoleFilesImported(string? RequestId, ImportedRole? Role, string? Error = null) : IHostMessage
    {
        public static string Type => "roleFiles:imported";
    }

    /// <summary>No file and no error: the dialog was cancelled.</summary>
    internal sealed record RoleFilesExported(string? RequestId, string? File, string? Error = null) : IHostMessage
    {
        public static string Type => "roleFiles:exported";
    }
}
