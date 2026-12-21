namespace Termilly.Desktop;

/// <summary>What Termilly's own memory is split into (js/usageresources.js).</summary>
internal static class AppParts
{
    public const string App = "app";
    /// <summary>The main window's page and the detached windows'.</summary>
    public const string Pages = "pages";
    public const string Graphics = "graphics";
    /// <summary>The rest of the browser engine: its main process, network, storage.</summary>
    public const string Engine = "engine";
    public static readonly string[] All = [App, Pages, Graphics, Engine];
}
