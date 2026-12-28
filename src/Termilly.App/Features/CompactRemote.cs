using System.IO;
using System.Text.RegularExpressions;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Features;

/// <summary>
/// The server an SSH terminal is connected to, as its profile reaches it: ssh's arguments ("-p 2222 -J jump user@host")
/// and the variables its password helper needs.
/// </summary>
internal sealed record SshServer(string Arguments, IReadOnlyDictionary<string, string>? Environment)
{
    /// <summary>The server of an SSH profile; null for a terminal on this computer.</summary>
    public static SshServer? Of(SessionProfile? profile)
    {
        var ssh = SessionProfiles.SshCommand + " ";
        return profile is { Source: ProfileSources.Ssh } && profile.CommandLine.StartsWith(ssh, StringComparison.OrdinalIgnoreCase)
            ? new SshServer(profile.CommandLine[ssh.Length..], profile.Environment)
            : null;
    }

    /// <summary>
    /// ssh running a shell command there. With no way to answer, a password or a new host key fails at once (BatchMode),
    /// unless the profile has Termilly's password helper, which needs ssh to ask (as OneShot.cs).
    /// </summary>
    public ProcessRequest Running(string command) => new(SessionProfiles.SshCommand, [])
    {
        CommandLine = $"-T -o ConnectTimeout=15 -o ServerAliveInterval=15{(Environment?.ContainsKey(SshConnections.AskPassProgram) == true ? "" : " -o BatchMode=yes")} {Arguments} {SshGitRunner.QuoteArgument(command)}",
        Environment = Environment,
    };
}

/// <summary>
/// Claude Code's sessions on the server of an SSH terminal, for the agent view: its transcript there
/// (~/.claude/projects/&lt;folder&gt;/&lt;session&gt;.jsonl) followed over one ssh connection with tail -F. A dropped
/// connection is opened again after a while, from where the last one stopped.
/// </summary>
/// <param name="reader">What reads its lines, a new one for each session.</param>
/// <param name="runner">Asks the server for a prompt's pictures; without it there are none.</param>
internal sealed partial class RemoteClaudeSource(SshServer server, IProgramStarter programs, Func<ICompactReader> reader, IProcessRunner? runner = null) : ICompactSource
{
    /// <summary>How long the server may take to send a prompt's pictures.</summary>
    private static readonly TimeSpan PicturesTimeout = TimeSpan.FromSeconds(60);
    /// <summary>A line longer than this (a huge tool result) is passed over, as on this computer.</summary>
    private const int MaxLine = 16 << 20;
    /// <summary>After a connection ends, this many reads (half a second each) pass before the next one.</summary>
    private const int RetryEvery = 20;
    /// <summary>How often the server looks for a transcript that isn't written yet, in seconds.</summary>
    private const int LookEverySeconds = 2;

    /// <summary>A session id as Claude Code makes them (a UUID): nothing else goes into the server's shell.</summary>
    [GeneratedRegex("^[A-Za-z0-9-]{1,64}$")]
    private static partial Regex SessionId();

    public ICompactSession? Open(string session) =>
        SessionId().IsMatch(session) ? new RemoteSession(server, programs, session, reader()) : null;

    /// <summary>The shell command that prints one line of the session's transcript, by its id.</summary>
    internal static string LineCommand(string session, string key) =>
        "sh -c " + SshGitRunner.Quote(
            "d=\"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects\"; " +
            $"grep -hF -e {SshGitRunner.Quote($"\"uuid\":\"{key}\"")} \"$d\"/*/{session}.jsonl | head -c {MaxLine}");

    public async Task<IReadOnlyList<SessionPicture?>?> PicturesAsync(string session, string key)
    {
        if (runner is null || !SessionId().IsMatch(session) || !SessionId().IsMatch(key))
        {
            return null;
        }
        var search = new ClaudePictures(key);
        try
        {
            var result = await runner.RunAsync(server.Running(LineCommand(session, key)) with { Timeout = PicturesTimeout, MaxOutputBytes = MaxLine }).ConfigureAwait(false);
            // Each line ends in one: a line cut short is passed over.
            new LineSplitter(MaxLine).Feed(result.Output, line =>
            {
                search.Read(line);
                return false;
            });
        }
        catch (Exception e) when (e is ProgramMissingException or ProcessTimeoutException or IOException)
        {
            return null;
        }
        return search.Found;
    }

    /// <summary>
    /// The shell command that waits for the session's transcript and follows it from a byte (tail counts from 1). It runs
    /// in sh, whatever the user's own shell there is. Without a terminal, a dropped connection ends nothing on the server
    /// by itself (an idle tail -F never writes to notice): the follow runs in the background while cat waits on the
    /// connection's input, which this end keeps open, and ends it when the input does.
    /// </summary>
    internal static string FollowCommand(string session, long from) =>
        "sh -c " + SshGitRunner.Quote(
            "d=\"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects\"; ( while :; do " +
            $"for f in \"$d\"/*/{session}.jsonl; do if [ -f \"$f\" ]; then exec tail -c +{from + 1} -F \"$f\"; fi; done; " +
            $"sleep {LookEverySeconds}; done ) & w=$!; cat >/dev/null; kill $w");

    private sealed class RemoteSession(SshServer server, IProgramStarter programs, string session, ICompactReader reader) : ICompactSession
    {
        private readonly LineSplitter _lines = new(MaxLine);
        private readonly Lock _lock = new();
        private IRunningProgram? _tail;
        private bool _disposed;
        private long _received;
        private int _waited = RetryEvery;

        public void Read(CompactLog log)
        {
            lock (_lock)
            {
                if (!_disposed)
                {
                    ReadNow(log);
                }
            }
        }

        private void ReadNow(CompactLog log)
        {
            if (_tail is null && _waited++ >= RetryEvery)
            {
                _tail = Start();
            }
            if (_tail is null)
            {
                return;
            }
            var ended = _tail.Ended;
            var output = _tail.TakeOutput();
            _received += output.Length;
            _lines.Feed(output, line =>
            {
                reader.Read(line, log);
                return true;
            });
            reader.Settle(log);
            if (ended)
            {
                _tail.Dispose();
                (_tail, _waited) = (null, 0);
            }
        }

        private IRunningProgram? Start()
        {
            try
            {
                return programs.Start(server.Running(FollowCommand(session, _received)));
            }
            catch (Exception e) when (e is ProgramMissingException or IOException)
            {
                _waited = 0; // no ssh here: asked again later, in case it's installed meanwhile
                return null;
            }
        }

        public void Dispose()
        {
            lock (_lock)
            {
                _disposed = true;
                if (_tail is { } tail)
                {
                    _ = Task.Run(tail.Dispose); // it may take a moment to end: not on the page's messages
                }
                _tail = null;
            }
        }
    }
}
