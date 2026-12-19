using System.Text;
using Termilly.Agent;

// One helper, three jobs, picked by the name it runs under:
//   claude.exe, codex.exe               the shim: starts the real agent with Termilly's hooks (Shim.cs, Agents/)
//   termilly.exe ...                    the termilly command and its MCP server (Cli.cs, Mcp.cs)
//   termilly-hook.exe hook 1 <Event>    a Claude Code hook: tells Termilly the pane's agent event (another agent's id follows its event)
//   termilly-hook.exe statusline 1      Claude Code's status line: passes the plan limits on, then runs the user's own (StatusLine.cs)
//   termilly-hook.exe selftest          checks this terminal can reach Termilly, and which claude it would run

CrashLog.Install(CrashLog.HelperFileName);
var name = Path.GetFileNameWithoutExtension(Environment.ProcessPath);
if (HelperAgents.Find(name) is { } shimmed)
{
    return Shim.Run(shimmed, args);
}

// Everything below prints text (the termilly command, askpass, the status line): UTF-8, or straight to a console, so no
// letter outside the console's code page turns into "?" (Utf8Output.cs).
Console.SetOut(Utf8Output.Out());
Console.SetError(Utf8Output.Error());
if (string.Equals(name, AgentExecutables.Cli, StringComparison.OrdinalIgnoreCase))
{
    return Cli.Run(args);
}
if (string.Equals(name, AgentExecutables.Askpass, StringComparison.OrdinalIgnoreCase))
{
    return Askpass.Run(args);
}

return args switch
{
    [HookCommands.Hook, var version, var hookEvent] => Hook(version, hookEvent, AgentDefinitions.Claude.Id),
    [HookCommands.Hook, var version, var hookEvent, var agent] when HelperAgents.Find(agent) is not null => Hook(version, hookEvent, agent),
    [HookCommands.StatusLine, var version] => StatusLine.Run(version, Console.OpenStandardInput(), Console.Out),
    ["selftest"] => SelfTest(),
    _ => Usage(),
};

// A hook must never get in the agent's way: it prints nothing (some events read stdout as instructions) except the
// allow decision of a terminal that allows everything and the agent's guides (HookDecision), always exits 0, and gives up after a second if
// Termilly doesn't answer.
static int Hook(string version, string hookEvent, string agent)
{
    var pane = Environment.GetEnvironmentVariable(Protocol.PaneVariable);
    var pipe = Environment.GetEnvironmentVariable(Protocol.PipeVariable);
    if (version != Protocol.Version.ToString() || string.IsNullOrEmpty(pane) || string.IsNullOrEmpty(pipe))
    {
        return 0;
    }

    string? payload = null;
    try
    {
        payload = ReadPayload(Console.OpenStandardInput(), Protocol.MaxEditChars + ReadChunk);
    }
    catch (IOException)
    {
        // No payload: the event alone still counts.
    }

#if DEBUG
    // Development only: TERMILLY_HOOK_LOG names a file that gets every raw payload, to see what Claude Code sends.
    if (Environment.GetEnvironmentVariable(HookLogVariable) is { Length: > 0 } log)
    {
        try { File.AppendAllText(log, $"{DateTime.Now:HH:mm:ss.fff}\t{hookEvent}\t{payload}\n"); } catch (IOException) { }
    }
#endif
    if (HelperAgents.Find(agent)?.Events.Read(hookEvent, payload) is not { } read)
    {
        return 0;
    }
    var reply = Protocol.Send(pipe, Protocol.Message(pane, read.Event, read.Payload, agent), PipeTimeouts.Hook);
#if DEBUG
    if (Environment.GetEnvironmentVariable(HookLogVariable) is { Length: > 0 } replyLog)
    {
        try { File.AppendAllText(replyLog, $"{DateTime.Now:HH:mm:ss.fff}\treply\t{reply ?? "(none)"} pane={pane} pipe={pipe}\n"); } catch (IOException) { }
    }
#endif
    // In its "full edit" change-preview mode the app asks for the edit itself; the hook doesn't know the setting.
    if (read.Event == HookEvents.PostToolUse && reply?.Contains(HookReplies.SendEditMark) == true)
    {
        Protocol.Send(pipe, Protocol.EditMessage(pane, read.Payload), PipeTimeouts.Edit);
    }
    // A terminal that allows everything: Claude runs what it asks for, nobody is asked. A new session: its guides.
    if (HookDecision.For(agent, read.Event, reply) is { } decision)
    {
        Console.Out.WriteLine(decision);
        Console.Out.Flush();
    }
    return 0;
}

// Reads stdin in chunks up to a limit. A payload cut off at the limit isn't valid JSON, so it's dropped and the
// event is reported without it.
static string? ReadPayload(Stream input, int maxChars)
{
    using var stdin = new StreamReader(input, Encoding.UTF8);
    var text = new StringBuilder();
    var buffer = new char[ReadChunk];
    int read;
    while ((read = stdin.Read(buffer, 0, buffer.Length)) > 0)
    {
        if (text.Length + read > maxChars)
        {
            return null;
        }
        text.Append(buffer, 0, read);
    }
    return text.ToString();
}

static int SelfTest()
{
    var pane = Environment.GetEnvironmentVariable(Protocol.PaneVariable);
    var pipe = Environment.GetEnvironmentVariable(Protocol.PipeVariable);
    var settings = Environment.GetEnvironmentVariable(Protocol.SettingsVariable);
    var ok = true;

    void Check(bool passed, string what, string detail)
    {
        ok &= passed;
        Console.WriteLine($"{(passed ? "ok  " : "FAIL")}  {what}: {detail}");
    }

    Console.WriteLine($"Termilly agent integration, hook v{Protocol.Version}");
    Check(!string.IsNullOrEmpty(pane), "terminal id", pane ?? "not set (is this a Termilly terminal?)");
    Check(File.Exists(settings), "hook settings", settings ?? "not set (agent integration is off in Settings)");
    var reply = string.IsNullOrEmpty(pipe) || string.IsNullOrEmpty(pane)
        ? null
        : Protocol.Send(pipe, Protocol.Message(pane, "SelfTest", null), SelfTestTimeout);
    Check(reply?.Contains(HookReplies.OkMark) == true, Product.Name, reply is null ? "didn't answer" : "answered");
    // Any agent will do: someone may use only one of them.
    var found = false;
    foreach (var agent in AgentDefinitions.All)
    {
        var real = Shim.FindReal(agent.Id, Environment.GetEnvironmentVariable(SystemVariables.Path), Environment.GetEnvironmentVariable(SystemVariables.PathExt), AppContext.BaseDirectory, AgentPlaces.ForThisUser());
        found |= real is not null;
        Console.WriteLine($"{(real is null ? "-   " : "ok  ")}  {agent.Name}: {real ?? "not found on PATH"}");
    }
    Check(found, "an agent", found ? "found" : $"neither {string.Join(" nor ", AgentDefinitions.All.Select(a => a.Name))} is on PATH");
    return ok ? 0 : 1;
}

static int Usage()
{
    Console.Error.WriteLine("usage: termilly-hook selftest");
    return 2;
}

/// <summary>The helper's own numbers.</summary>
internal static partial class Program
{
    /// <summary>How much of a hook's input is read at a time (and how far past an edit's limit a payload may go).</summary>
    private const int ReadChunk = 64 << 10;
    private static readonly TimeSpan SelfTestTimeout = TimeSpan.FromSeconds(2);
    /// <summary>Development builds: a file that gets every raw payload, to see what Claude Code sends.</summary>
    private const string HookLogVariable = "TERMILLY_HOOK_LOG";
}
