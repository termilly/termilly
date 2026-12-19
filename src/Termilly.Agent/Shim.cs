using System.Diagnostics;

namespace Termilly.Agent;

/// <summary>
/// Runs as an agent (claude, codex; claude.exe, codex.exe on Windows) from Termilly's agent folder, which terminals have
/// first on PATH. Starts the real agent with Termilly's hooks and MCP server added, each agent's own way (IAgentStarter),
/// and passes its exit code back. They add to the user's own hooks and servers, they don't replace them, and the user's
/// config isn't touched; a server of theirs named termilly gives way to Termilly's for that run. Outside Termilly, or for
/// an agent started from inside a hooked one, the shim adds nothing.
/// </summary>
internal static class Shim
{
    /// <summary>The exit code cmd gives for a command it can't find.</summary>
    private const int CommandNotFound = 9009;

    public static int Run(HelperAgent agent, string[] args)
    {
        var program = agent.Definition.Id;
        var real = FindReal(program, Environment.GetEnvironmentVariable(SystemVariables.Path),
            Environment.GetEnvironmentVariable(SystemVariables.PathExt), AppContext.BaseDirectory, AgentPlaces.ForThisUser());
        if (real is null)
        {
            Console.Error.WriteLine($"{program}: {agent.Definition.Name} isn't installed (no {program} found on PATH besides Termilly's).");
            return CommandNotFound;
        }

        var start = new ProcessStartInfo(real) { UseShellExecute = false };
        // The settings file is there while the agent integration is on in Termilly's Settings (Codex's hooks need no
        // file, but follow the same switch).
        var settings = Environment.GetEnvironmentVariable(Protocol.SettingsVariable);
        if (Environment.GetEnvironmentVariable(Protocol.ShimVariable) != "1" && File.Exists(settings))
        {
            var launch = new AgentLaunch(settings!, Beside(AgentExecutables.Hook), Beside(AgentExecutables.Cli), OperatingSystem.IsWindows())
            {
                Agent = real,
                UserArguments = args,
            };
            foreach (var arg in agent.Starter.Arguments(launch))
            {
                start.ArgumentList.Add(arg);
            }
            foreach (var (name, value) in agent.Starter.Variables(launch))
            {
                start.Environment[name] = value;
            }
            start.Environment[Protocol.ShimVariable] = "1";
        }
        foreach (var arg in args)
        {
            start.ArgumentList.Add(arg);
        }

        // Ctrl+C reaches every process in the console; the agent decides what it means, the shim just waits.
        Console.CancelKeyPress += (_, e) => e.Cancel = true;
        using var process = Process.Start(start)!;
        process.WaitForExit();
        return process.ExitCode;
    }

    /// <summary>
    /// The first real <paramref name="agent"/> on PATH, not this shim nor another Termilly's, then in
    /// <paramref name="places"/> (AgentLookup.FindInstalled): the same agent Termilly's new-terminal list offered.
    /// </summary>
    public static string? FindReal(string agent, string? path, string? pathExt, string shimDirectory, AgentPlaces? places = null) =>
        AgentLookup.FindInstalled(agent, path, pathExt, shimDirectory, places ?? AgentPlaces.None);

    /// <summary>One of the helper's other names in its folder (termilly-hook.exe on Windows).</summary>
    private static string Beside(string name) =>
        Path.Combine(AppContext.BaseDirectory, OperatingSystem.IsWindows() ? name + AgentLookup.WindowsExe : name);
}
