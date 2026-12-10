using System.ComponentModel;
using System.Diagnostics;
using System.IO;

namespace Termilly.Desktop.Services;

/// <summary>A program that keeps running and writing (ssh following a file on a server), its output taken as it comes.</summary>
internal interface IRunningProgram : IDisposable
{
    /// <summary>Whether it has ended. Read it before <see cref="TakeOutput"/>, so nothing it wrote last is missed.</summary>
    bool Ended { get; }

    /// <summary>What it wrote since the last call; empty for nothing.</summary>
    byte[] TakeOutput();
}

/// <summary>Starts programs that run on (see <see cref="IRunningProgram"/>); <see cref="IProcessRunner"/> runs them to their end.</summary>
internal interface IProgramStarter
{
    /// <summary>
    /// Starts it hidden; throws <see cref="ProgramMissingException"/>. Its input stays open, with nothing typed, until
    /// it's disposed: ssh passes that on, so what runs on the server can tell when the connection ends.
    /// </summary>
    IRunningProgram Start(ProcessRequest request);
}

internal sealed class ProgramStarter : IProgramStarter
{
    public IRunningProgram Start(ProcessRequest request) => new RunningProgram(ProcessRunner.Start(request));

    private sealed class RunningProgram : IRunningProgram
    {
        private const int Chunk = 64 << 10;
        /// <summary>How long it may take to end once its input has, in milliseconds.</summary>
        private const int EndWait = 2000;

        private readonly Process _process;
        private readonly MemoryStream _output = new();
        private readonly Lock _lock = new();
        private readonly Task _reading;

        public RunningProgram(Process process)
        {
            _process = process;
            _ = process.StandardError.ReadToEndAsync(); // drained, so a chatty program never blocks on it
            _reading = Task.Run(ReadAsync);
        }

        public bool Ended => _reading.IsCompleted;

        public byte[] TakeOutput()
        {
            lock (_lock)
            {
                var taken = _output.ToArray();
                _output.SetLength(0);
                return taken;
            }
        }

        private async Task ReadAsync()
        {
            var buffer = new byte[Chunk];
            try
            {
                int read;
                while ((read = await _process.StandardOutput.BaseStream.ReadAsync(buffer).ConfigureAwait(false)) > 0)
                {
                    lock (_lock)
                    {
                        _output.Write(buffer, 0, read);
                    }
                }
            }
            catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException)
            {
                // ended under us (Dispose): what it wrote so far stands
            }
        }

        public void Dispose()
        {
            // Its input ends first: ssh ends the server's side with it and leaves. Only one that stays is killed.
            try
            {
                _process.StandardInput.Close();
            }
            catch (IOException)
            {
                // it had ended already
            }
            try
            {
                if (!_process.WaitForExit(EndWait))
                {
                    _process.Kill(entireProcessTree: true);
                }
            }
            catch (Exception e) when (e is InvalidOperationException or Win32Exception)
            {
                // it had ended already, or is ending
            }
            _process.Dispose();
        }
    }
}
