namespace Termilly.Desktop.Messaging;

// To do (js/todopanel.js): a GitHub issue made from a task, with the GitHub CLI (Features/Todo.cs).

internal static partial class FromPage
{
    /// <summary>Whether a folder's repository is on GitHub, so an issue can be made from it.</summary>
    internal sealed record TodoRepoCheck(string? Folder = null) : IPageMessage
    {
        public static string Type => "todo:repoCheck";
    }

    /// <summary>The repository of a folder and its labels, for the form that creates an issue.</summary>
    internal sealed record TodoIssueInfo(string? RequestId = null, string? Folder = null) : IPageMessage
    {
        public static string Type => "todo:issueInfo";
    }

    /// <summary>What a GitHub issue's or pull request's address in a task is about.</summary>
    internal sealed record TodoLinkInfo(string? RequestId = null, string Url = "") : IPageMessage
    {
        public static string Type => "todo:linkInfo";
    }

    /// <summary>Creates an issue in the repository of <see cref="Folder"/>.</summary>
    internal sealed record TodoIssueCreate(
        string? RequestId = null, string? Folder = null, string Title = "", string Body = "", IReadOnlyList<string>? Labels = null) : IPageMessage
    {
        public static string Type => "todo:issueCreate";
    }
}

internal static partial class ToPage
{
    /// <summary>A To do list the host changed (an agent team's plan, a task landing): the page puts it on its owner.</summary>
    /// <param name="Owner">The terminal or workspace the list belongs to.</param>
    /// <param name="Rev">Saved with the list again, so the host knows the page has this change (TodoLists).</param>
    internal sealed record TodoChanged(string Owner, System.Text.Json.Nodes.JsonArray Tasks, int Rev) : IHostMessage
    {
        public static string Type => "todo:changed";
    }

    /// <summary>Whether <see cref="Folder"/>'s repository is on GitHub.</summary>
    internal sealed record TodoRepoChecked(string? Folder, bool OnGitHub) : IHostMessage
    {
        public static string Type => "todo:repoChecked";
    }

    /// <summary>The repository and its labels, or why there's none to use.</summary>
    internal sealed record TodoIssueInfo(string? RequestId, string? Repo, IReadOnlyList<string> Labels, string? Error = null) : IHostMessage
    {
        public static string Type => "todo:issueInfo";
    }

    /// <summary>An issue's or pull request's title, its state (<see cref="GitHubLinkStates"/>) and comments; no title when GitHub didn't say.</summary>
    internal sealed record TodoLinkInfo(string? RequestId, string? Title = null, string? State = null, int Comments = 0) : IHostMessage
    {
        public static string Type => "todo:linkInfo";
    }

    /// <summary>The issue created, or why it wasn't.</summary>
    internal sealed record TodoIssueCreated(string? RequestId, string? Url, int? Number, string? Error = null) : IHostMessage
    {
        public static string Type => "todo:issueCreated";
    }
}
