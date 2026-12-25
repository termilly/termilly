using System.IO;
using System.Text;
using System.Text.Json.Nodes;
using Termilly.Desktop.Conversations;
using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Tests;

/// <summary>
/// YAML comes with a repository, so it can be anyone's: a small file that grows without end once its aliases are followed
/// must be refused at once, in each place that reads YAML. Without the check most of these hang, or end the test run.
/// </summary>
public sealed class SafeYamlTests : IDisposable
{
    /// <summary>Doubling this often is more than any computer gets through.</summary>
    private const int Levels = 40;
    private const string Terminal = "terminals:\n  - name: a\n";

    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-yaml").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    /// <summary>Lists that each hold the one before twice, the last one used as a key; on one line, as a role file needs it.</summary>
    private static string DoublingKey(int levels = Levels) =>
        "[&a0 [x], " + string.Concat(Enumerable.Range(1, levels).Select(i => $"&a{i} [*a{i - 1}, *a{i - 1}], ")) + $"{{? *a{levels} : 1}}]";

    /// <summary>The same doubling with every list after the one that uses it.</summary>
    private static string DoublingBackwards() =>
        "[" + string.Concat(Enumerable.Range(0, Levels).Select(i => $"&a{i} [*a{i + 1}, *a{i + 1}], ")) + $"&a{Levels} [x]]";

    /// <summary>One long text, and a list naming it so often that written out it's gigabytes.</summary>
    private static string LongTextOften(string where)
    {
        const int length = 200_000;
        const int times = 15_000;
        var list = "[" + string.Join(",", Enumerable.Repeat("*t", times)) + "]";
        return $"name: &t {new string('x', length)}\n" + where.Replace("LIST", list, StringComparison.Ordinal);
    }

    private static void RefusedAsLayout(string yaml)
    {
        var (layout, warnings) = WorkspaceLayout.Parse(yaml, Path.GetTempPath());
        Assert.Null(layout);
        Assert.StartsWith("Not valid YAML (line ", Assert.Single(warnings), StringComparison.Ordinal);
    }

    private static RoleFile Role(string tools) => RoleFile.Parse($"---\nname: a\ntools: {tools}\n---\nText\n");

    private string? CopilotName(string yaml)
    {
        var folder = Directory.CreateDirectory(Path.Combine(_dir, "session")).FullName;
        File.WriteAllText(Path.Combine(folder, "workspace.yaml"), yaml);
        return new CopilotConversations(_dir).Title(new ConversationFile(Path.Combine(folder, "events.jsonl"), "session", 0, 0));
    }

    [Fact]
    public void A_layout_with_a_key_that_doubles_at_each_level_is_a_warning() => RefusedAsLayout($"x: {DoublingKey()}\n{Terminal}");

    [Fact]
    public void Snippets_with_a_key_that_doubles_at_each_level_are_a_warning()
    {
        var warnings = new List<string>();
        Assert.Empty(WorkspaceLayout.SnippetsOf($"x: {DoublingKey()}\nsnippets: [{{ command: ls }}]\n", warnings));
        Assert.Single(warnings);
    }

    [Fact]
    public void A_role_file_with_a_key_that_doubles_at_each_level_is_refused() =>
        Assert.Contains("isn't written properly", Assert.Throws<FormatException>(() => Role(DoublingKey())).Message, StringComparison.Ordinal);

    [Fact]
    public void A_copilot_name_with_a_key_that_doubles_at_each_level_is_none() =>
        Assert.Null(CopilotName($"name: Fix it\nx: {DoublingKey()}\n"));

    [Fact]
    public void Doubling_through_aliases_of_later_parts_is_a_warning() => RefusedAsLayout($"x: {DoublingBackwards()}\n{Terminal}");

    [Theory]
    [InlineData("terminals: [{ name: a, env: { A: LIST } }]\n")]
    [InlineData("terminals: [{ name: a, tags: [LIST] }]\n")]
    [InlineData("terminals: [{ name: a }]\nsnippets: [{ command: ls, enter: LIST }]\n")]
    [InlineData("terminals: [{ name: a }]\nsnippets: [{ command: ls, kind: LIST }]\n")]
    public void A_long_text_named_thousands_of_times_is_a_warning(string where) => RefusedAsLayout(LongTextOften(where));

    [Fact]
    public void A_long_tag_named_thousands_of_times_is_a_warning() =>
        RefusedAsLayout(LongTextOften("x: LIST\n").Replace("&t ", "&t !", StringComparison.Ordinal) + Terminal);

    /// <summary>A handle stands for the start of a tag, so a short tag in the file is a long one once read.</summary>
    [Fact]
    public void A_long_tag_handle_used_thousands_of_times_is_a_warning()
    {
        const int length = 60_000;
        const int times = 30_000;
        var items = string.Concat(Enumerable.Repeat("  - !t!x a\n", times));
        RefusedAsLayout($"%TAG !t! !{new string('p', length)}\n---\nx:\n{items}{Terminal}");
    }

    [Fact]
    public void Ordinary_tags_and_tag_handles_are_read()
    {
        var (layout, warnings) = WorkspaceLayout.Parse("%TAG !t! !team/\n---\nterminals:\n  - name: !!str a\n    command: !t!run npm test\n", _dir);

        Assert.Empty(warnings);
        Assert.Equal("npm test", layout!["layout"]!["terminal"]!["command"]!.GetValue<string>());
    }

    /// <summary>Lists of empty lists all have the same hash, so each such key is compared with every one before it.</summary>
    [Fact]
    public void Thousands_of_keys_that_are_lists_are_a_warning()
    {
        const int keys = 3_000;
        RefusedAsLayout("x:\n" + string.Concat(Enumerable.Range(1, keys).Select(i => $"  ? {Shape(i)}\n  : 1\n")) + Terminal);

        // Each number has a shape of its own: a bit that's set is a list with a list in it.
        static string Shape(int number) =>
            "[" + string.Join(",", Convert.ToString(number, 2).Select(bit => bit == '1' ? "[[]]" : "[]")) + "]";
    }

    /// <summary>Comparing such a key would run the stack out and end the app.</summary>
    [Theory]
    [InlineData("? *x\n: 1\ny: &x 2\n")]
    [InlineData("? [*x]\n: 1\ny: &x 2\n")]
    [InlineData("v: &v [*x]\n? *v\n: 1\n? *v\n: 2\ny: &x 2\n")]
    public void A_key_that_points_to_a_later_part_is_a_warning(string yaml) => RefusedAsLayout(yaml + Terminal);

    [Theory]
    [InlineData(150)]
    [InlineData(250_000)]
    public void Lists_nested_too_deep_are_refused_everywhere(int depth)
    {
        var deep = new string('[', depth) + new string(']', depth);
        RefusedAsLayout($"x: {deep}\n{Terminal}");
        Assert.Throws<FormatException>(() => Role(deep));
        Assert.Null(CopilotName($"name: Fix it\nx: {deep}\n"));
    }

    [Theory]
    [InlineData("[&a [*a]]")]
    [InlineData("[&a 1, &a [*a]]")]
    [InlineData("[&a [*b], &b [*a]]")]
    public void A_part_that_contains_itself_is_refused_everywhere(string part)
    {
        RefusedAsLayout($"x: {part}\n{Terminal}");
        Assert.Throws<FormatException>(() => Role(part));
        Assert.Null(CopilotName($"name: Fix it\nx: {part}\n"));
    }

    [Fact]
    public void An_anchor_written_again_means_the_latest_one_before_the_alias()
    {
        var (layout, warnings) = WorkspaceLayout.Parse("""
            terminals:
              - name: &n one
                command: *n
              - name: &n two
                command: *n
              - name: three
                env: &n
                  A: &n inner
                  B: *n
            """, _dir);

        Assert.Empty(warnings);
        var rest = layout!["layout"]!["panes"]!;
        Assert.Equal("one", Command(rest[0]!));
        Assert.Equal("two", Command(rest[1]!["panes"]![0]!));
        Assert.Equal("inner", rest[1]!["panes"]![1]!["terminal"]!["env"]!["B"]!.GetValue<string>());

        static string Command(JsonNode pane) => pane["terminal"]!["command"]!.GetValue<string>();
    }

    [Fact]
    public void Parts_used_again_read_as_if_they_were_written_out()
    {
        const string reused = """
            name: &name api
            terminals:
              - name: *name
                tags: &tags [dev, web]
                env: &env { PORT: 3000, MODE: dev }
              - name: tests
                tags: *tags
                env: *env
                command: *later
            snippets:
              - name: &later npm test
                command: *later
            """;
        const string written = """
            name: api
            terminals:
              - { name: api, tags: [dev, web], env: { PORT: 3000, MODE: dev } }
              - { name: tests, tags: [dev, web], env: { PORT: 3000, MODE: dev }, command: npm test }
            snippets:
              - { name: npm test, command: npm test }
            """;

        var (layout, warnings) = WorkspaceLayout.Parse(reused, _dir);

        Assert.Empty(warnings);
        Assert.Equal(WorkspaceLayout.Parse(written, _dir).Layout!.ToJsonString(), layout!.ToJsonString());
        Assert.Equal("a", Role("[&t Read, *t, [&l [x], *l]]").Name);
        Assert.Equal("Fix it", CopilotName("summary: &s Fix it\nname: *s\n"));
    }

    /// <summary>JSON has no such numbers: writing a list with one in it would throw.</summary>
    [Theory]
    [InlineData("NaN")]
    [InlineData("-Infinity")]
    [InlineData("1e999")]
    public void A_number_json_cannot_hold_is_read_as_text(string number)
    {
        const int depth = 68;
        var nested = new string('[', depth) + number + new string(']', depth);
        var snippetWarnings = new List<string>();

        var (layout, warnings) = WorkspaceLayout.Parse($"terminals: [{{ name: a, env: {{ A: [{number}], B: {number} }}, tags: [[{number}]] }}]\n", _dir);
        var snippets = WorkspaceLayout.SnippetsOf($"x: &x {nested}\nsnippets:\n  - command: ls\n    enter: *x\n    kind: [{number}]\n", snippetWarnings);

        Assert.Empty(warnings);
        var env = layout!["layout"]!["terminal"]!["env"]!;
        Assert.Contains(number, env["A"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Equal(number, env["B"]!.GetValue<string>());
        Assert.Empty(snippetWarnings);
        Assert.Equal("ls", Assert.Single(snippets).Command);
    }

    /// <summary>Notes have no limit in Termilly, so a layout it exported can hold a lot of text.</summary>
    [Fact]
    public void A_file_with_much_text_of_its_own_is_read()
    {
        var note = new string('n', 900_000);
        var yaml = new StringBuilder("terminals:\n");
        for (var i = 0; i < 10; i++)
        {
            yaml.Append("  - { name: a, note: ").Append(note).Append(" }\n");
        }

        var (layout, warnings) = WorkspaceLayout.Parse(yaml.ToString(), _dir);

        Assert.Empty(warnings);
        Assert.Equal(note, layout!["layout"]!["panes"]![0]!["terminal"]!["note"]!.GetValue<string>());
    }

    /// <summary>What's wrong with a file is said as before, the first thing first.</summary>
    [Theory]
    [InlineData("a: 1\na: 2\nb: [\n", "Not valid YAML (line 2): Duplicate key a")]
    [InlineData("a: *missing\n", "Not valid YAML (line 1): ")]
    [InlineData("? *missing\n: 1\n", "Not valid YAML (line 1): ")]
    [InlineData("? [a]\n: 1\n", "A key is written twice in the same place, or a key isn't plain text.")]
    public void What_is_wrong_with_a_file_is_said_as_before(string yaml, string warning)
    {
        var (_, warnings) = WorkspaceLayout.Parse(yaml, _dir);
        Assert.StartsWith(warning, Assert.Single(warnings), StringComparison.Ordinal);
    }
}
