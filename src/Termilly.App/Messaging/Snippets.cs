namespace Termilly.Desktop.Messaging;

// A repository's snippets and tasks (RepoSnippets.cs, js/reposnippets.js): the snippets it keeps in
// .termilly/snippets.yml, the ones its .termilly.yml shares, and its VS Code tasks (.vscode/tasks.json and the
// workspace files in its folder, *.code-workspace).

/// <summary>
/// A saved command or prompt as a repository keeps it: name and command, optionally a description, enter: false, its
/// kind (SettingValues.SnippetKind's, none for a command) and fill (SnippetSetting's).
/// </summary>
internal sealed record RepoSnippet(string Name, string Command, string? Description = null, bool? Enter = null,
    string? Kind = null, bool? Fill = null);

/// <summary>
/// A VS Code task, as Termilly runs it: its command with args (quoted), variables filled in and each ${input:id} as a
/// {{id}} placeholder.
/// </summary>
/// <param name="Cwd">options.cwd, with its variables filled in; null for the repository's folder.</param>
/// <param name="Group">Its group's kind ("build", "test"), or null.</param>
/// <param name="Hidden">hide: true. It isn't listed, but a task that depends on it still runs it.</param>
/// <param name="DependsOn">The labels of the tasks that run before it, in order (tasks of its own file).</param>
/// <param name="File">The file it's in, relative to the repository with "/": .vscode/tasks.json or a workspace file.</param>
internal sealed record RepoTask(string Label, string Command, string? Cwd, IReadOnlyDictionary<string, string>? Env,
    string? Group, bool IsDefault, bool Hidden, IReadOnlyList<string> DependsOn, string File);

/// <summary>A task's ${input:id}: what to ask (promptString), or what to pick from (pickString).</summary>
/// <param name="File">The file it's in: it's asked for that file's tasks only.</param>
internal sealed record TaskInput(string Id, string? Description, string? Default, IReadOnlyList<string>? Options, bool Password, string File);

internal static partial class FromPage
{
    /// <summary>The snippets and tasks of the repository a folder is in.</summary>
    internal sealed record RepoSnippetsAsk(string? RequestId = null, string? Folder = null) : IPageMessage
    {
        public static string Type => "reposnippets:get";
    }

    /// <summary>A repository's snippets, written to its .termilly/snippets.yml (none left: the file goes).</summary>
    /// <param name="OnlyMe">Kept out of git: .termilly/ is in the repository's own .git/info/exclude.</param>
    internal sealed record RepoSnippetsSave(string? RequestId = null, string? Root = null, IReadOnlyList<RepoSnippet>? Snippets = null,
        bool OnlyMe = false) : IPageMessage
    {
        public static string Type => "reposnippets:save";
    }
}

internal static partial class ToPage
{
    /// <summary>The repository a folder is in (Root null when it's in none), with its snippets and tasks.</summary>
    /// <param name="Shared">The snippets: list of its .termilly.yml (the workspace layout a team shares).</param>
    /// <param name="SnippetsRoot">The checkout its .termilly/snippets.yml is in, and saved to: for a worktree without one, the main checkout.</param>
    /// <param name="TasksRoot">The checkout its .vscode/tasks.json is in, the same way.</param>
    internal sealed record RepoSnippetsFound(string? RequestId, string? Root, IReadOnlyList<RepoSnippet> Snippets,
        IReadOnlyList<RepoSnippet> Shared, IReadOnlyList<RepoTask> Tasks, IReadOnlyList<TaskInput> Inputs, bool OnlyMe,
        IReadOnlyList<string> Warnings, string? SnippetsRoot = null, string? TasksRoot = null) : IHostMessage
    {
        public static string Type => "reposnippets:found";
    }

    internal sealed record RepoSnippetsSaved(string? RequestId, string? Error) : IHostMessage
    {
        public static string Type => "reposnippets:saved";
    }

    /// <summary>A repository's snippet or task files changed (a git pull, an editor): the page reads them again.</summary>
    internal sealed record RepoSnippetsChanged(string Root) : IHostMessage
    {
        public static string Type => "reposnippets:changed";
    }
}
