using System.Text;
using Termilly.Desktop.Services;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Why git failed, as Termilly says it: git's own reason, not a warning it wrote first, nor a bare exit code.</summary>
public sealed class GitFailureTests
{
    private static ProcessResult Failed(string stdout, string stderr) => new(1, Encoding.UTF8.GetBytes(stdout), stderr, false);

    [Fact]
    public void A_line_ending_warning_before_the_error_isnt_the_reason_and_the_files_it_lists_stay() =>
        Assert.Equal("error: Your local changes to the following files would be overwritten by merge: a.ts",
            GitFailure.Reason(Failed("", "warning: in the working copy of 'a.ts', LF will be replaced by CRLF the next time Git touches it\nhint: x\nerror: Your local changes to the following files would be overwritten by merge:\n\ta.ts\n")));

    [Fact]
    public void A_merge_conflict_says_where_though_git_writes_it_to_stdout() =>
        Assert.Equal("CONFLICT (content): Merge conflict in src/teams.css",
            GitFailure.Reason(Failed("Auto-merging src/teams.css\nCONFLICT (content): Merge conflict in src/teams.css\nAutomatic merge failed; fix conflicts and then commit the result.\n", "")));

    [Fact]
    public void Only_warnings_and_nothing_else_keeps_the_last_resort() =>
        Assert.Null(GitFailure.Reason(Failed("Already up to date.", "warning: in the working copy of 'a.ts', LF will be replaced by CRLF\n")));

    [Fact]
    public void A_plain_error_is_said_as_before() =>
        Assert.Equal("fatal: not a git repository", GitFailure.Reason(Failed("", "fatal: not a git repository\n")));

    [Fact]
    public void Ssh_s_own_capitalised_warning_isnt_the_reason() =>
        Assert.Equal("fatal: Could not read from remote repository.",
            GitFailure.Reason(Failed("", "Warning: Permanently added 'host' (ED25519) to the list of known hosts.\nfatal: Could not read from remote repository.\n")));

    [Fact]
    public void A_long_list_of_files_is_cut_short() =>
        Assert.Equal("error: would be overwritten: a, b, c, and 2 more",
            GitFailure.Reason(Failed("", "error: would be overwritten:\n\ta\n\tb\n\tc\n\td\n\te\nPlease commit your changes or stash them before you merge.\nAborting\n")));
}

