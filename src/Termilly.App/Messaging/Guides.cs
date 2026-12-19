namespace Termilly.Desktop.Messaging;

// A repository's own agent guides (RepoGuides.cs, js/guides.js): .termilly/guides/<kind>.md.

internal static partial class FromPage
{
    /// <summary>The guides of the repository a folder is in.</summary>
    internal sealed record RepoGuidesAsk(string? RequestId = null, string? Folder = null) : IPageMessage
    {
        public static string Type => "repoguides:get";
    }

    /// <summary>One of a repository's guides, written to its file (no text: the file goes).</summary>
    internal sealed record RepoGuidesSave(string? RequestId = null, string? Root = null, string? Kind = null, string? Text = null) : IPageMessage
    {
        public static string Type => "repoguides:save";
    }
}

internal static partial class ToPage
{
    /// <summary>The repository a folder is in (Root null when it's in none), with its guides by kind.</summary>
    internal sealed record RepoGuidesFound(string? RequestId, string? Root, IReadOnlyDictionary<string, string> Guides) : IHostMessage
    {
        public static string Type => "repoguides:found";
    }

    internal sealed record RepoGuidesSaved(string? RequestId, string? Error) : IHostMessage
    {
        public static string Type => "repoguides:saved";
    }
}
