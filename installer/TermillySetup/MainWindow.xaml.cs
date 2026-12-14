using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Termilly.Setup.Engine;
using Termilly.Setup.Pages;

namespace Termilly.Setup;

/// <summary>
/// The setup window, the Pill: Termilly's logo and version, the page, and one big button with links under it. Install
/// is one click from the first page (Options and the license are links there); it stops at the checks only when one
/// needs the user. Maintenance and uninstall are in MainWindow.Uninstall.cs, the window's own parts in MainWindow.Parts.cs.
/// </summary>
[System.Diagnostics.CodeAnalysis.SuppressMessage("Reliability", "CA1001", Justification = "WPF never disposes a window: OnClosed disposes what it owns.")]
public partial class MainWindow : Window
{
    private readonly Payload? _payload = Payload.Open(SetupApp.ExePath);
    private readonly InstalledTermilly? _installed = InstalledTermilly.Find();
    private SetupOptions _options = new();
    private CancellationTokenSource? _work;
    private bool _busy;
    /// <summary>The checks page was opened to update the installed Termilly (Maintenance), not to install.</summary>
    private bool _updating;

    public MainWindow()
    {
        InitializeComponent();
        SourceInitialized += (_, _) => RoundCorners();
        // The window is as tall as its page; on a small screen the page scrolls instead of the Pill going off it.
        MaxHeight = SystemParameters.WorkArea.Height;
        VersionText.Text = _payload?.Version ?? _installed?.Version ?? "";
        Log.Write($"Setup {(_payload is null ? "(installed copy, no payload)" : _payload.Version)} from {SetupApp.ExePath}");
        Log.Write($"{Detect.Windows().Text} · {(Elevation.IsElevated ? "administrator" : "standard user")}");
        if (_installed is not null)
        {
            _options = _installed.Options;
            Log.Write($"installed: {_installed.Version} in {_installed.Dir} ({(_installed.AllUsers ? "all users" : "this user")})");
        }
        Loaded += (_, _) => Start();
    }

    /// <summary>What setup was started for: an elevated install or uninstall, uninstall from Apps &amp; features, or the wizard.</summary>
    private void Start()
    {
        if (SetupApp.Value(Flags.ElevatedInstall) is { } options && _payload is not null)
        {
            _options = SetupOptions.FromArgument(options);
            ShowInstalling();
        }
        else if (SetupApp.Has(Flags.Uninstall))
        {
            if (_installed is null)
            {
                ShowError(new SetupException("Termilly isn't installed.", "There's nothing to uninstall."), retry: null);
            }
            else
            {
                ShowUninstall();
            }
        }
        else if (_installed is not null)
        {
            ShowMaintenance();
        }
        else if (_payload is null)
        {
            // The bare program from the build folder, or the copy kept with an uninstalled Termilly.
            ShowError(new SetupException("This copy of setup has nothing to install: Termilly isn't packed into it.",
                @"Run the full setup, TermillySetup-<version>.exe (installer\build.ps1 puts it in dist\), or download it from termilly.com."), retry: null);
        }
        else
        {
            ShowWelcome();
        }
    }

    // ---- Install pages ----

    private const string InstallText = "Install";

    private void ShowWelcome()
    {
        Show(new WelcomePage());
        Footer(Pill(InstallText, StartInstall), LicenseNote(ShowLicense), Link("Options", ShowOptions));
    }

    /// <summary>"By installing you accept the license terms", the terms a link to the license page.</summary>
    private StackPanel LicenseNote(Action openLicense)
    {
        var note = new StackPanel { Orientation = Orientation.Horizontal };
        note.Children.Add(Fine("By installing you accept the "));
        note.Children.Add(LinkButton("license terms", openLicense));
        return note;
    }

    private void ShowLicense()
    {
        Show(new LicensePage());
        Footer(Pill(InstallText, StartInstall), null, Link(BackText, ShowWelcome));
    }

    private void ShowOptions()
    {
        var page = new OptionsPage(_options, _payload!);
        Show(page);
        Footer(Pill(InstallText, () => { page.Apply(_options); StartInstall(); }), LicenseNote(() => { page.Apply(_options); ShowLicense(); }),
            Link("Hide options", () => { page.Apply(_options); ShowWelcome(); }));
    }

    /// <summary>Installs straight away, unless a check needs the user (a warning, a blocker, a Termilly to close).</summary>
    private void StartInstall()
    {
        var checks = Checks.Run(_options, _payload!);
        if (Checks.NeedsTheUser(checks))
        {
            ShowChecks(); // which checks again and logs what it shows
            return;
        }
        Checks.WriteToLog(checks);
        Install();
    }

    private void ShowChecks(bool update = false)
    {
        _updating = update;
        var page = new ChecksPage(_options, _payload!, update ? _installed : null);
        Show(page);
        var install = Pill(update ? "Update" : InstallText, Install);
        Footer(install, null, Link(BackText, update ? ShowMaintenance : ShowWelcome));
        page.CanInstallChanged += ok => install.IsEnabled = ok;
        install.IsEnabled = page.CanInstall;
    }

    /// <summary>For all users, setup restarts as administrator and carries on there; this window waits for it.</summary>
    private void Install()
    {
        if (_options.AllUsers && !Elevation.IsElevated)
        {
            var child = Elevation.Restart($"{Flags.ElevatedInstall} {Elevation.Quote(_options.ToArgument())}");
            if (child is null)
            {
                ShowError(new SetupException("Installing for all users needs administrator permission, and it was declined.",
                    "Retry and choose Yes, or go back and install for just you."), retry: () => ShowChecks(_updating));
                return;
            }
            WaitFor(child);
            return;
        }
        ShowInstalling();
    }

    private void ShowInstalling()
    {
        var page = new InstallingPage();
        Show(page);
        var progress = new ProgressPill();
        _busy = true; // before the footer, which turns the title bar's Close off while busy
        Footer(progress, null, Link(CancelText, () => _work?.Cancel()));

        var installation = new Installation(_payload!, _options);
        _work?.Dispose();
        _work = new CancellationTokenSource();
        var stopwatch = Stopwatch.StartNew();
        var token = _work.Token;
        _ = Task.Run(async () =>
        {
            try
            {
                await installation.InstallAsync(p => Dispatcher.BeginInvoke(new Action(() => { page.Report(p); progress.Report(p); })), token).ConfigureAwait(false);
                Dispatcher.Invoke(() =>
                {
                    _busy = false;
                    ShowDone(stopwatch.Elapsed, installation.UsedIncludedRuntime);
                });
            }
            catch (Exception e)
            {
                Log.Write($"install failed: {e}");
                Dispatcher.Invoke(() =>
                {
                    _busy = false;
                    if (e is OperationCanceledException)
                    {
                        ShowError(new SetupException("Setup was cancelled.", "Nothing was changed after the step that was running; run setup again to install."), retry: ShowInstalling);
                    }
                    else
                    {
                        ShowError(e as SetupException ?? new SetupException(e.Message), retry: ShowInstalling,
                            lead: "Setup stopped and put back what it had changed in Termilly's folder.");
                    }
                });
            }
        });
    }

    private void ShowDone(TimeSpan took, bool includedRuntime)
    {
        Show(new DonePage(_options, Processes.OpenLink));
        Log.Write($"finished in {took.TotalSeconds:0} s{(includedRuntime ? ", .NET from setup's own copy" : "")}");
        // Enter launches, unless setup was started not to (Launch off): then Enter closes.
        var launch = Pill("Launch Termilly", () => Finish(launch: true));
        launch.IsDefault = _options.Launch;
        Footer(launch, null, Link(CloseText, () => Finish(launch: false), isDefault: !_options.Launch));
    }

    private void Finish(bool launch)
    {
        _options.Launch = launch;
        if (launch)
        {
            Processes.StartTermilly(_options.InstallDir);
        }
        Close();
    }

    /// <summary>Hides this window while setup runs again as administrator, and closes it when that one ends.</summary>
    private void WaitFor(Process child)
    {
        Hide();
        child.EnableRaisingEvents = true;
        child.Exited += (_, _) => Dispatcher.Invoke(Close);
    }
}
