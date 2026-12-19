using System.IO;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Features;

/// <summary>Import and Export of a member's instructions in Settings › Teams.</summary>
internal sealed class RoleFilesHandler(PageChannel page, IFileDialogs dialogs, IRoleFiles files, ITeamRuns runs) : IMessageHandler
{
    public void Register(MessageRouter router)
    {
        router.On<FromPage.RoleFilesList>(m => ListAsync(m));
        router.On<FromPage.RoleFilesImport>(m => ImportAsync(m));
        router.On<FromPage.RoleFilesExport>(m => ExportAsync(m));
    }

    internal Task ListAsync(FromPage.RoleFilesList m)
    {
        page.Post(new ToPage.RoleFilesListed(m.RequestId, files.List(LastFolder(m.TeamId))));
        return Task.CompletedTask;
    }

    internal async Task ImportAsync(FromPage.RoleFilesImport m)
    {
        var path = string.IsNullOrEmpty(m.Path) ? await dialogs.PickRoleToOpenAsync().ConfigureAwait(false) : m.Path;
        ImportedRole? imported = null;
        string? error = null;
        if (path is not null)
        {
            try
            {
                var role = files.Read(path);
                imported = new ImportedRole(Path.GetFileName(path), role.Name, role.Description, role.Model, role.Instructions);
            }
            catch (TeamRuleException e)
            {
                error = e.Message;
            }
        }
        page.Post(new ToPage.RoleFilesImported(m.RequestId, imported, error));
    }

    /// <summary>The save dialog asks before replacing a file, on every system.</summary>
    internal async Task ExportAsync(FromPage.RoleFilesExport m)
    {
        var path = await dialogs.PickRoleToSaveAsync(FileName(m.Name), files.SaveFolder(LastFolder(m.TeamId))).ConfigureAwait(false);
        string? error = null;
        if (path is not null)
        {
            try
            {
                files.Write(path, new RoleFile(m.Name, m.Description, m.Model, m.Instructions));
            }
            catch (TeamRuleException e)
            {
                error = e.Message;
            }
        }
        page.Post(new ToPage.RoleFilesExported(m.RequestId, error is null && path is not null ? Path.GetFileName(path) : null, error));
    }

    /// <summary>The folder of the team's last run, else of any team's.</summary>
    private string? LastFolder(string teamId)
    {
        var all = runs.All();
        return (all.Where(r => r.TeamId == teamId).MaxBy(r => r.Started) ?? all.MaxBy(r => r.Started))?.Folder;
    }

    /// <summary>"Docs writer" is offered as docs-writer.md.</summary>
    internal static string FileName(string name)
    {
        var words = new string([.. name.ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : ' ')]).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return (words.Length > 0 ? string.Join('-', words) : "role") + MediaTypes.Extensions.Markdown;
    }
}
