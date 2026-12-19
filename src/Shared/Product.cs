namespace Termilly.Shared;

/// <summary>Termilly's own name: for its folders, window, notifications and what it tells programs it is.</summary>
internal static class Product
{
    public const string Name = "Termilly";
    /// <summary>The docs on the website; a section is its #id (Settings’ help button opens one).</summary>
    public const string DocsUrl = "https://termilly.com/docs/";
    /// <summary>What changed in each version, on the website; a version is its #v1.2.3.</summary>
    public const string ChangelogUrl = "https://termilly.com/changelog/";
    /// <summary>The source, on GitHub.</summary>
    public const string RepositoryUrl = "https://github.com/termilly/termilly/";
    /// <summary>The invitation to Termilly's Discord.</summary>
    public const string DiscordUrl = "https://discord.gg/5pqWUdMCeN";
    /// <summary>Termilly's page on LinkedIn.</summary>
    public const string LinkedInUrl = "https://www.linkedin.com/company/termilly";
    /// <summary>Termilly's subreddit.</summary>
    public const string RedditUrl = "https://www.reddit.com/r/termilly/";
    /// <summary>Termilly's page on Product Hunt.</summary>
    public const string ProductHuntUrl = "https://www.producthunt.com/products/termilly";
    /// <summary>The environment variable that puts the data folder elsewhere (test runs, test installs).</summary>
    public const string DataDirVariable = "TERMILLY_DATA_DIR";
}

/// <summary>The platform names .NET's platform attributes take (SupportedOSPlatform and its kin).</summary>
internal static class OsPlatforms
{
    public const string Windows = "windows";
}

/// <summary>Where Git for Windows installs, and Git Bash in it (Windows only).</summary>
internal static class GitForWindows
{
    /// <summary>Its folder under Program Files, or the user's Programs.</summary>
    public const string Folder = "Git";
    public const string UserPrograms = "Programs";
    public const string Bin = "bin";
    public const string BashExe = "bash.exe";
    public const string GitExe = "git.exe";
}
