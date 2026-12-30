namespace Termilly.Desktop;

/// <summary>
/// git's own words as Termilly runs it (GitView, GitStatus, Worktrees, the change preview's HEAD copies): the
/// program, its subcommands, the options used in more than one place and the names of refs and files.
/// </summary>
internal static class GitCommands
{
    public const string Short = "--short";
    public const string ListTree = "ls-tree";
    public const string NameOnly = "--name-only";
    public const string Stage = "--stage";
    public const string UpdateRef = "update-ref";
    public const string DeleteRef = "-d";
    /// <summary>update-ref reads its changes from input, one per line, and makes them in one run.</summary>
    public const string RefChangesFromInput = "--stdin";
    /// <summary>The input line that deletes a ref, for <see cref="RefChangesFromInput"/>.</summary>
    public const string DeleteRefLine = "delete ";
    public const string List = "list";
    public const string Porcelain = "--porcelain";
    public const string RemoveWorktree = "remove";
    public const string SymbolicRef = "symbolic-ref";
    public const string DeleteBranch = "-D";
    public const string MergeBase = "merge-base";
    /// <summary>merge-base: exits 0 when the first commit is in the second's history (merged into it).</summary>
    public const string IsAncestor = "--is-ancestor";
    public const string Parent = "-p";
    public const string ListFiles = "ls-files";
    public const string Cached = "--cached";
    /// <summary>ls-files: the files git doesn't have yet.</summary>
    public const string OtherFiles = "--others";
    /// <summary>ls-files: without the ignored ones.</summary>
    public const string ExcludeIgnored = "--exclude-standard";
    public const string ConfigOption = "-c";
    public const string RootCommit = "--root";
    public const string Recursive = "-r";
    public const string Blob = "blob";
    public const string Range = "..";

    public const string Verify = "--verify";
    public const string QuietLong = "--quiet";
    public const string Push = "push";
    public const string GitPath = "--git-path";
    public const string PrePushHook = "hooks/pre-push";

    public const string Program = "git";
    /// <summary>A repository's own folder (a file in a worktree).</summary>
    public const string DotGit = ".git";
    public const string GitIgnore = ".gitignore";
    public const string Head = "HEAD";

    public const string Status = "status";
    public const string Log = "log";
    public const string Show = "show";
    public const string Grep = "grep";
    public const string CatFile = "cat-file";
    public const string DiffTree = "diff-tree";
    public const string ForEachRef = "for-each-ref";
    public const string RevParse = "rev-parse";
    public const string RevList = "rev-list";
    public const string Add = "add";
    public const string Restore = "restore";
    public const string Remove = "rm";
    public const string Clean = "clean";
    public const string Switch = "switch";
    public const string Fetch = "fetch";
    public const string Worktree = "worktree";
    public const string Branch = "branch";
    public const string Merge = "merge";
    public const string Checkout = "checkout";
    public const string Reset = "reset";
    public const string Remote = "remote";
    /// <summary>The remote a clone starts with.</summary>
    public const string Origin = "origin";

    /// <summary>The options used in more than one place.</summary>
    public static class Options
    {
        /// <summary>What follows is a path, never an option.</summary>
        public const string Paths = "--";
        /// <summary>What follows is a ref or hash, never an option.</summary>
        public const string EndOfOptions = "--end-of-options";
        public const string NulTerminated = "-z";
        public const string Quiet = "-q";
        public const string Force = "--force";
        public const string Staged = "--staged";
        public const string ShowTopLevel = "--show-toplevel";
        public const string AbbrevRef = "--abbrev-ref";
        public const string Porcelain = "--porcelain";
        /// <summary>A new branch, for worktree add.</summary>
        public const string NewBranch = "-b";
        /// <summary>git status's machine-readable format, with the branch lines first.</summary>
        public const string PorcelainV2 = "--porcelain=v2";
        public const string WithBranch = "--branch";
        /// <summary>Only the size (cat-file), or no diff (show).</summary>
        public const string SizeOnly = "-s";
        public const string NoOptionalLocks = "--no-optional-locks";
        /// <summary>A remote’s address (remote get-url).</summary>
        public const string GetUrl = "get-url";
        /// <summary>The branch checked out (branch --show-current); nothing when detached.</summary>
        public const string ShowCurrent = "--show-current";
        /// <summary>switch: make the branch and check it out.</summary>
        public const string Create = "--create";
        /// <summary>fetch: from every remote.</summary>
        public const string AllRemotes = "--all";
    }

    /// <summary>Where branches live among the refs.</summary>
    public static class Refs
    {
        public const string Heads = "refs/heads";
        public const string Remotes = "refs/remotes";
        public const string Tags = "refs/tags";
        public const string HeadsPrefix = Heads + "/";
        public const string RemotesPrefix = Remotes + "/";
        public const string TagsPrefix = Tags + "/";
    }

    /// <summary>A blob by its rev:path name: "HEAD:src/a.cs", ":src/a.cs" (the index), "&lt;hash&gt;:src/a.cs".</summary>
    public static string Object(string revision, string path) => $"{revision}:{path}";
}

/// <summary>What the Git window's menus do to a file or branch (js/gitwindow.js sends these; GitView.Act does them).</summary>
internal static class GitActions
{
    public const string Stage = "stage";
    public const string Unstage = "unstage";
    public const string Discard = "discard";
    public const string DiscardAll = "discard-all";
    public const string Delete = "delete";
    public const string Ignore = "ignore";
    public const string Switch = "switch";
    /// <summary>Fetches every remote, so the branch picker lists what they have now.</summary>
    public const string Fetch = "fetch";
    /// <summary>Makes a branch from where HEAD is and checks it out (the reference is its name).</summary>
    public const string NewBranch = "new-branch";
}

/// <summary>Which change of a file the Git window shows (GitView.Diff).</summary>
internal static class DiffSides
{
    /// <summary>The last commit against the index.</summary>
    public const string Staged = "staged";
    /// <summary>The index against the disk.</summary>
    public const string Unstaged = "unstaged";
    /// <summary>A new file git doesn't know.</summary>
    public const string Untracked = "untracked";
    /// <summary>A commit's first parent against it.</summary>
    public const string Commit = "commit";
}
