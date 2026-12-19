namespace Termilly.Desktop.Messaging;

// What kind of computer this is (Features/DeviceHandler.cs, js/machines.js): its icon in the sidebar, here and on the
// computers paired with it.

internal static partial class FromPage
{
    /// <summary>The page wants to know what kind of computer this is.</summary>
    internal sealed record DeviceAsk : IPageMessage
    {
        public static string Type => "device:ask";
    }
}

internal static partial class ToPage
{
    /// <summary>What kind of computer this is: one of <see cref="DeviceKinds"/>.</summary>
    internal sealed record Device(string Kind) : IHostMessage
    {
        public static string Type => "device:kind";
    }
}
