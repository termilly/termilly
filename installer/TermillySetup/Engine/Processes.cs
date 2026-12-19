using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Termilly.Shared;

namespace Termilly.Setup.Engine;

/// <summary>Termilly processes running from the install folder, and closing them.</summary>
internal static class Processes
{
    /// <summary>How long Termilly's windows get to close (and save) before what's left is ended, and each end.</summary>
    private static readonly TimeSpan CloseWait = TimeSpan.FromSeconds(10);
    private const int EndWaitMs = 5000;
    /// <summary>Explorer runs as the signed-in user, so what it opens isn't elevated when setup is.</summary>
    private const string Explorer = "explorer.exe";

    /// <summary>Processes whose exe is in <paramref name="dir"/> (Termilly, its background host, the agent helpers).</summary>
    public static List<Process> InFolder(string dir)
    {
        var root = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
        var found = new List<Process>();
        foreach (var process in Process.GetProcesses())
        {
            // Setup itself (and the copy that started it) is never one to close.
            if (ImagePath(process) is { } path && path.StartsWith(root, StringComparison.OrdinalIgnoreCase)
                && !Path.GetFileName(path).Equals(InstalledFiles.Setup, StringComparison.OrdinalIgnoreCase))
            {
                found.Add(process);
            }
            else
            {
                process.Dispose();
            }
        }
        return found;
    }

    /// <summary>
    /// Opens a web page in the user's browser, through Explorer so it doesn't run as administrator when setup does.
    /// </summary>
    public static void OpenLink(string url)
    {
        try
        {
            Process.Start(ThroughExplorer(url))?.Dispose();
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            Log.Write($"couldn't open {url}: {e.Message}");
        }
    }

    private static ProcessStartInfo ThroughExplorer(string target) =>
        new(Explorer, Elevation.Quote(target)) { UseShellExecute = false };

    /// <summary>
    /// Starts the installed Termilly in <paramref name="dir"/> through Explorer, so it runs as the signed-in user even
    /// when setup runs as administrator. False (and logged) when it couldn't. <paramref name="direct"/>: started by setup
    /// itself, with setup's environment (a test install, --no-windows-integration, keeps its own data folder that way).
    /// </summary>
    public static bool StartTermilly(string dir, bool direct = false)
    {
        var exe = Path.Combine(dir, InstalledFiles.App);
        Log.Write($"starting Termilly: {exe}");
        if (!File.Exists(exe))
        {
            Log.Write($"couldn't start Termilly: {exe} isn't there");
            return false;
        }
        try
        {
            // The new Termilly may come to the front: setup was started from Termilly's window, so it may pass that on.
            AllowSetForegroundWindow(AnyProcess);
            var start = direct
                ? new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(dir) ?? dir }
                : ThroughExplorer(exe);
            Process.Start(start)?.Dispose();
            Log.Write($"started Termilly{(direct ? " (directly, test install)" : " through Explorer")}");
            Log.Write("Termilly launch handed to Explorer (window readiness not confirmed)");
            return true;
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            Log.Write($"couldn't start Termilly: {e.Message}");
            return false;
        }
    }

    /// <summary>Asks Termilly's windows to close (they save their session), then ends whatever is still running there.</summary>
    public static void CloseAll(string dir)
    {
        var running = InFolder(dir);
        if (running.Count == 0)
        {
            return;
        }
        Log.Write($"closing {running.Count} process(es) running from {dir}: {string.Join(", ", running.Select(p => p.ProcessName).Distinct())}");
        foreach (var p in running.Where(p => p.ProcessName.Equals(InstalledFiles.AppProcess, StringComparison.OrdinalIgnoreCase)))
        {
            try
            {
                p.CloseMainWindow();
            }
            catch (InvalidOperationException)
            {
            }
        }
        var until = DateTime.UtcNow + CloseWait;
        foreach (var p in running.Where(p => p.ProcessName.Equals(InstalledFiles.AppProcess, StringComparison.OrdinalIgnoreCase)))
        {
            try
            {
                p.WaitForExit((int)Math.Max(0, (until - DateTime.UtcNow).TotalMilliseconds));
            }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
            {
            }
        }
        foreach (var p in InFolder(dir))
        {
            try
            {
                p.Kill();
                p.WaitForExit(EndWaitMs);
                Log.Write($"ended {p.ProcessName} ({p.Id})");
            }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
            {
                Log.Write($"couldn't end {p.ProcessName}: {e.Message}");
            }
            finally
            {
                p.Dispose();
            }
        }
        foreach (var p in running)
        {
            p.Dispose();
        }
    }

    private static string? ImagePath(Process process)
    {
        try
        {
            return ProcessImage.PathOf(process.Id);
        }
        catch (InvalidOperationException)
        {
            return null; // already gone
        }
    }

    /// <summary>ASFW_ANY: any process may take the foreground from setup.</summary>
    private const int AnyProcess = -1;

    [DllImport("user32.dll")]
    private static extern bool AllowSetForegroundWindow(int processId);
}
