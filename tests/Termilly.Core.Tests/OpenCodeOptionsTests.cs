extern alias agent;
using agent::Termilly.Agent;

namespace Termilly.Core.Tests;

/// <summary>
/// Whether an OpenCode knows --standalone (OpenCodeOptions.cs): one that doesn't (1.19.6) prints its help and quits when
/// given it, so Termilly asks its help first, once for each program, and starts it without the option.
/// </summary>
public sealed class OpenCodeOptionsTests : IDisposable
{
    /// <summary>What OpenCode 1.19.6's help lists, and a newer one's, in short.</summary>
    private const string OldHelp = "Options:\n  -h, --help  show help\n  --mini  start the minimal interactive interface";
    private const string NewHelp = OldHelp + "\n  --standalone  run on a server of its own";

    private readonly string _dir = Directory.CreateTempSubdirectory("termilly-opencode").FullName;
    private string Cache => Path.Combine(_dir, "opencode-options.json");

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private string Program(string name = "opencode", string text = "v1")
    {
        var path = Path.Combine(_dir, name);
        File.WriteAllText(path, text);
        return path;
    }

    [Fact]
    public void An_opencode_whose_help_lists_it_knows_it_and_one_whose_help_doesnt_does_not()
    {
        Assert.True(new OpenCodeOptions(Cache, _ => NewHelp).KnowsStandalone(Program()));
        Assert.False(new OpenCodeOptions(Path.Combine(_dir, "other.json"), _ => OldHelp).KnowsStandalone(Program()));
    }

    [Fact]
    public void Its_help_is_asked_once_and_the_answer_kept_till_the_program_changes()
    {
        var program = Program();
        var asked = 0;
        var options = new OpenCodeOptions(Cache, _ => { asked++; return OldHelp; });
        Assert.False(options.KnowsStandalone(program));
        Assert.False(new OpenCodeOptions(Cache, _ => { asked++; return NewHelp; }).KnowsStandalone(program));
        Assert.Equal(1, asked);

        // Updated: another program at the same path, asked again.
        File.WriteAllText(program, "v2, a newer and longer one");
        Assert.True(new OpenCodeOptions(Cache, _ => { asked++; return NewHelp; }).KnowsStandalone(program));
        Assert.Equal(2, asked);
    }

    [Fact]
    public void Help_that_cant_be_read_is_taken_to_know_it_and_asked_again_next_time()
    {
        var program = Program();
        Assert.True(new OpenCodeOptions(Cache, _ => null).KnowsStandalone(program));
        Assert.False(File.Exists(Cache));
        Assert.False(new OpenCodeOptions(Cache, _ => OldHelp).KnowsStandalone(program));
    }

    [Fact]
    public void A_broken_answers_file_is_asked_again_and_written_over()
    {
        File.WriteAllText(Cache, "not json");
        Assert.False(new OpenCodeOptions(Cache, _ => OldHelp).KnowsStandalone(Program()));
        Assert.Contains("false", File.ReadAllText(Cache), StringComparison.Ordinal);
    }

    [Fact]
    public void A_program_that_isnt_there_is_asked_each_time()
    {
        var asked = 0;
        var options = new OpenCodeOptions(Cache, _ => { asked++; return OldHelp; });
        var missing = Path.Combine(_dir, "gone");
        Assert.False(options.KnowsStandalone(missing));
        Assert.False(options.KnowsStandalone(missing));
        Assert.Equal(2, asked);
    }
}
