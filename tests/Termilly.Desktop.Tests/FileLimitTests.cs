using Termilly.Desktop.Teams;
using Xunit;

namespace Termilly.Desktop.Tests;

public sealed class FileLimitTests
{
    [Theory]
    [InlineData("docs/**", "docs/a.md", true)]
    [InlineData("docs/**", "docs/deep/er/a.png", true)]
    [InlineData("docs/**", "docs.md", false)]
    [InlineData("docs/**", "src/docs/a.md", false)]
    [InlineData("README.md", "README.md", true)]
    [InlineData("README.md", "docs/README.md", false)]
    [InlineData("README.md", "readme.md", false)]
    [InlineData("README.md", "README-md", false)]
    [InlineData("*.md", "CHANGES.md", true)]
    [InlineData("*.md", "docs/a.md", false)]
    [InlineData("**/*.md", "a.md", true)]
    [InlineData("**/*.md", "docs/deep/a.md", true)]
    [InlineData("**/*.md", "docs/a.mdx", false)]
    [InlineData("  my docs/*.md ", "my docs/the guide.md", true)]
    [InlineData(@".\docs\*.md", "docs/a.md", true)]
    [InlineData("/docs/a (1).md", "docs/a (1).md", true)]
    public void A_pattern_matches_paths_from_the_top(string pattern, string path, bool allowed) =>
        Assert.Equal(allowed, FileLimit.Of([pattern]).Outside([path]).Count == 0);

    [Fact]
    public void No_patterns_mean_any_file()
    {
        Assert.True(FileLimit.Of(null).AllowsAny);
        Assert.Empty(FileLimit.Of(["  "]).Outside(["src/a.cs"]));
    }
}
