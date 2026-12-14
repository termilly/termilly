using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using Termilly.Setup.Engine;
using Termilly.Setup.Pages;

namespace Termilly.Setup;

// The setup window's parts: the Pill and the links under it, the error page and the window itself.
public partial class MainWindow
{
    /// <summary>The words under the Pill that come back on several pages.</summary>
    private const string BackText = "Back";
    private const string CancelText = "Cancel";
    private const string CloseText = "Close";

    /// <summary>Theme/*.xaml's styles and brushes the window uses by name.</summary>
    private static class Styles
    {
        public const string Pill = "Pill";
        public const string DangerPill = "DangerPill";
        public const string FooterLink = "FooterLink";
        public const string Link = "Link";
        public const string Fine = "Fine";
    }

    // ---- Error ----

    private void ShowError(SetupException error, Action? retry, string lead = "Setup can't continue.")
    {
        var page = new ErrorPage(error, lead);
        Show(page);

        var links = new StackPanel { Orientation = Orientation.Horizontal };
        links.Children.Add(LinkButton("Copy details", () => Clipboard.SetText($"{error.Message}\n{error.Detail}\n\n{Log.All}")));
        links.Children.Add(new TextBlock { Text = " · ", Foreground = (Brush)FindResource(ThemeBrushes.Faint) });
        links.Children.Add(LinkButton("Open log", () => Process.Start(new ProcessStartInfo("notepad.exe", Elevation.Quote(Log.FilePath)))));
        Footer(retry is null ? null : Pill("Retry", retry), links, Link(CloseText, Close, isDefault: retry is null));
    }

    // ---- Window parts ----

    private void Show(FrameworkElement page) => Page.Content = page;

    /// <summary>
    /// The window's bottom: the Pill (the page's main button, or what stands in for it, like the install's progress)
    /// and, under it, a note on the left and the page's other choices as links on the right.
    /// </summary>
    private void Footer(UIElement? pill, UIElement? left, params Button[] links)
    {
        PillArea.Content = pill;
        FooterLeft.Content = left;
        FooterLinks.Children.Clear();
        foreach (var link in links)
        {
            FooterLinks.Children.Add(link);
        }
        CloseButton.IsEnabled = !_busy;
    }

    /// <summary>The page's main button, the Pill (Enter presses it).</summary>
    private Button Pill(string text, Action click) => Button(text, Styles.Pill, click, isDefault: true);

    /// <summary>A choice under the Pill, as a link.</summary>
    private Button Link(string text, Action click, bool isDefault = false) => Button(text, Styles.FooterLink, click, isDefault);

    private Button Button(string text, string style, Action click, bool isDefault = false)
    {
        var b = new Button { Content = text, Style = (Style)FindResource(style), IsDefault = isDefault };
        b.Click += (_, _) => click();
        return b;
    }

    private Button LinkButton(string text, Action click)
    {
        var b = new Button { Content = text, Style = (Style)FindResource(Styles.Link) };
        b.Click += (_, _) =>
        {
            try
            {
                click();
            }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception or COMException or ExternalException)
            {
                Log.Write($"{text}: {e.Message}");
            }
        };
        return b;
    }

    private TextBlock Fine(string text) => new() { Text = text, Style = (Style)FindResource(Styles.Fine), VerticalAlignment = VerticalAlignment.Center };

    private static bool IsInside(string file, string dir) =>
        Path.GetFullPath(file).StartsWith(Path.GetFullPath(dir).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);

    private void OnMinimize(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

    private void OnClose(object sender, RoutedEventArgs e) => Close();

    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        if (_busy)
        {
            e.Cancel = true; // not halfway through: the Installing page's Cancel stops safely
            return;
        }
        base.OnClosing(e);
    }

    protected override void OnClosed(EventArgs e)
    {
        base.OnClosed(e);
        _work?.Dispose();
        // The temp copy used for uninstalling removes itself once it has exited.
        if (SetupApp.Has(Flags.TempCopy))
        {
            Process.Start(new ProcessStartInfo("cmd.exe", $"/c ping -n 3 127.0.0.1 >nul & rmdir /s /q {Elevation.Quote(Path.GetDirectoryName(SetupApp.ExePath)!)}")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
            });
        }
    }

    /// <summary>Windows 11 rounds the corners of a window that asks; Windows 10 ignores it.</summary>
    private void RoundCorners()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        var preference = DwmwcpRound;
        _ = DwmSetWindowAttribute(hwnd, DwmwaWindowCornerPreference, ref preference, sizeof(int)); // Windows 10 doesn't round: fine
    }

    /// <summary>DWMWA_WINDOW_CORNER_PREFERENCE, and its DWMWCP_ROUND value (Windows 11).</summary>
    private const int DwmwaWindowCornerPreference = 33;
    private const int DwmwcpRound = 2;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
}
