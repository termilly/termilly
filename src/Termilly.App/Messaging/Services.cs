namespace Termilly.Desktop.Messaging;

// History sync between PCs, and the vault's recovery code.

internal static partial class FromPage
{
    internal sealed record SyncStatus : IPageMessage
    {
        public static string Type => "sync:status";
    }

    /// <summary>Turns sync on with a shared folder: this PC makes the code the others join with.</summary>
    internal sealed record SyncOn(string? Folder = null) : IPageMessage
    {
        public static string Type => "sync:on";
    }

    internal sealed record SyncJoin(string? Folder = null, string? Code = null) : IPageMessage
    {
        public static string Type => "sync:join";
    }

    internal sealed record SyncNow : IPageMessage
    {
        public static string Type => "sync:now";
    }

    internal sealed record SyncCode : IPageMessage
    {
        public static string Type => "sync:code";
    }

    internal sealed record SyncRotate : IPageMessage
    {
        public static string Type => "sync:rotate";
    }

    internal sealed record SyncOff : IPageMessage
    {
        public static string Type => "sync:off";
    }

    /// <summary>Unlocks history after a password reset with the recovery code.</summary>
    internal sealed record SecurityRecover(string? Code = null) : IPageMessage
    {
        public static string Type => "security:recover";
    }

    /// <summary>Sets the locked history aside and starts with a new key.</summary>
    internal sealed record SecurityStartFresh : IPageMessage
    {
        public static string Type => "security:startFresh";
    }

    /// <summary>The user saved the recovery code.</summary>
    internal sealed record SecuritySaved : IPageMessage
    {
        public static string Type => "security:saved";
    }

    internal sealed record SecurityCode : IPageMessage
    {
        public static string Type => "security:code";
    }

    internal sealed record SecurityRegenerate : IPageMessage
    {
        public static string Type => "security:regenerate";
    }

    /// <summary>Brings back history set aside by "Start fresh", with its recovery code.</summary>
    internal sealed record SecurityRestore(string? Code = null) : IPageMessage
    {
        public static string Type => "security:restore";
    }
}

internal static partial class ToPage
{
    /// <param name="Code">The sync code, when one is to be shown.</param>
    /// <param name="Rotated">The code was just changed (the other PCs need the new one).</param>
    internal sealed record SyncStatus(object Status, string? Code, bool Rotated, string? Message) : IHostMessage
    {
        public static string Type => "sync:status";
    }

    /// <summary>History can't be unlocked: the page asks for the recovery code first.</summary>
    internal sealed record SecurityLocked : IHostMessage
    {
        public static string Type => "security:locked";
    }

    internal sealed record SecurityError(string Message) : IHostMessage
    {
        public static string Type => "security:error";
    }

    internal sealed record RecoveryCode(string? Code) : IHostMessage
    {
        public static string Type => "security:code";
    }

    internal sealed record RegeneratedCode(string Code) : IHostMessage
    {
        public static string Type => "security:code";

        public bool Regenerated { get; } = true;
    }

    /// <param name="Count">How many archives were brought back.</param>
    /// <param name="Archives">How many are still set aside.</param>
    internal sealed record SecurityRestored(int Count, int Archives) : IHostMessage
    {
        public static string Type => "security:restored";
    }
}
