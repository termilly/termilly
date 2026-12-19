namespace Termilly.Core.Tests;

/// <summary>
/// Tests that watch this test process's own child processes: they run alone, since a test in another class starting
/// a process of its own meanwhile changes what they see.
/// </summary>
[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class OwnChildren
{
    public const string Name = "Own children";
}
