using System.IO;
using System.Text.Json;
using System.Windows;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Web.WebView2.Core;
using Termilly.Desktop.Platform;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>The window's WebView2: its browser started, the page's settings, and the page's messages to the host.</summary>
public partial class MainWindow
{
    private async Task InitializeWebViewAsync()
    {
        if (!await StartBrowserAsync())
        {
            return;
        }
        var core = Web.CoreWebView2;
        BackgroundMemory.Follow(this, Web);
        PageCrashes.Follow(core);
        Web.ZoomFactor = Zoom;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false; // let F5, Ctrl+F etc. reach the terminal
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.IsPinchZoomEnabled = false; // a touchpad pinch would zoom the whole window
        core.SetVirtualHostNameToFolderMapping(
            HostName, AppPaths.WebRoot, CoreWebView2HostResourceAccessKind.Deny);
        WindowBackdrop.MapPictures(core);
        core.WebMessageReceived += OnWebMessage;
        ClipboardReadPermission.AllowForPage(core, HostName);
        core.NewWindowRequested += OnNewWindowRequested;
        core.NavigationCompleted += (_, _) =>
        {
            StartupLog.Mark("page loaded");
            _line.Show(StartupLinePercent.Page);
            PostWindowState();
        };
        core.Navigate($"https://{HostName}/index.html");
    }

    /// <summary>Starts WebView2 in the window. False when it isn't installed: the user is told and the window closes.</summary>
    private async Task<bool> StartBrowserAsync()
    {
        try
        {
            // Detached windows share this environment, so Low memory reaches them too (it applies at the next start).
            var lowMemory = Settings.Terminal.LowMemory; // no graphics card at all, so none to pick
            var card = lowMemory ? null : DrawingCard.Pick(_services.GetRequiredService<IGraphicsCards>());
            if (card is { } picked)
            {
                StartupLog.Mark($"Remote Desktop: drawing on the screens' card ({picked.HighPart},{picked.LowPart})");
            }
            var motion = _services.GetRequiredService<MotionFollower>(); // notes the animations setting the browser starts with
            var options = PageCrashes.Options(BrowserArguments.For(lowMemory, DevToolsPort(), card));
            var env = await CoreWebView2Environment.CreateAsync(
                userDataFolder: Path.Combine(AppPaths.DataDirectory, WebViewFolder), options: options);
            StartupLog.Mark("WebView2 environment created");
            await Web.EnsureCoreWebView2Async(env);
            StartupLog.Mark("WebView2 ready");
            _ = motion.Track(new WebViewMotion(Web.CoreWebView2, Dispatcher)); // the main page lasts as long as the app
            return true;
        }
        catch (WebView2RuntimeNotFoundException)
        {
            RevealPage();
            MessageBox.Show(this, "The Microsoft Edge WebView2 Runtime is required.", Product.Name);
            Close();
            return false;
        }
    }

    /// <summary>What WebView2's processes are for, by id (AppParts); none before it runs. On the window's thread.</summary>
    internal IReadOnlyDictionary<int, string> BrowserParts()
    {
        try
        {
            return Web.CoreWebView2?.Environment.GetProcessInfos()
                .Where(p => EngineParts.ContainsKey(p.Kind)).ToDictionary(p => p.ProcessId, p => EngineParts[p.Kind]) ?? [];
        }
        catch (Exception e) when (e is System.Runtime.InteropServices.COMException or InvalidOperationException)
        {
            return new Dictionary<int, string>(); // the browser is restarting or closing
        }
    }

    private static readonly Dictionary<CoreWebView2ProcessKind, string> EngineParts = new()
    {
        [CoreWebView2ProcessKind.Renderer] = AppParts.Pages,
        [CoreWebView2ProcessKind.Gpu] = AppParts.Graphics,
    };

    /// <summary>
    /// Debug builds only: TERMILLY_DEVTOOLS_PORT opens the page to the DevTools protocol, for live tests against a
    /// throwaway instance (TERMILLY_DATA_DIR). WebView2 doesn't always honour its own variable.
    /// </summary>
    private static int? DevToolsPort()
    {
#if DEBUG
        if (int.TryParse(Environment.GetEnvironmentVariable("TERMILLY_DEVTOOLS_PORT"), out var devtoolsPort))
        {
            return devtoolsPort;
        }
#endif
        return null;
    }

    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        // Only Termilly's own page talks to the host (not a plugin's sandboxed frame, nor anything navigated to).
        if (!e.Source.StartsWith($"https://{HostName}/", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }
        using var doc = JsonDocument.Parse(e.WebMessageAsJson);
        // Dropped or picked files come with the message, with their real paths (files:drop, sftp:put).
        var files = e.AdditionalObjects?.OfType<CoreWebView2File>().Select(f => f.Path).ToList();
        _page.OnMessage(doc.RootElement, files);
    }
}
