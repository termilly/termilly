using System;
using System.IO;
using System.Windows.Controls;

namespace Termilly.Setup.Pages;

/// <summary>The license terms, opened from the note under Install: installing accepts them.</summary>
public partial class LicensePage : UserControl
{
    /// <summary>The embedded files the page shows, in order (see TermillySetup.csproj): Termilly's, then its font's.</summary>
    private static readonly string[] Shown = ["NOTICE", "LICENSE", "GEIST-OFL"];

    public LicensePage()
    {
        InitializeComponent();
        Text.Text = string.Join(Environment.NewLine + Environment.NewLine, Array.ConvertAll(Shown, Read));
    }

    private static string Read(string name)
    {
        using var stream = typeof(LicensePage).Assembly.GetManifestResourceStream(name)
            ?? throw new InvalidOperationException($"{name} isn't embedded in setup");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd().Trim();
    }
}
