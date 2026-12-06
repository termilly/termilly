using Termilly.Desktop.Teams;

namespace Termilly.Desktop.Messaging;

// Saved goals (Settings › Teams, the start page's Save goal and Add menu): Features/SavedGoalsHandler.cs.

internal static partial class FromPage
{
    /// <summary>The saved goals, for the page; <see cref="ToPage.SavedGoalsState"/> comes back.</summary>
    internal sealed record SavedGoalsLoad : IPageMessage
    {
        public static string Type => "savedGoals:load";
    }

    /// <summary>Adds a saved goal, or replaces the one with its id; the answer is <see cref="ToPage.TeamDone"/>.</summary>
    internal sealed record SavedGoalSave(SavedGoal? Goal = null, string RequestId = "") : IPageMessage
    {
        public static string Type => "savedGoals:save";
    }

    internal sealed record SavedGoalRename(string Id = "", string Name = "", string RequestId = "") : IPageMessage
    {
        public static string Type => "savedGoals:rename";
    }

    internal sealed record SavedGoalDelete(string Id = "", string RequestId = "") : IPageMessage
    {
        public static string Type => "savedGoals:delete";
    }
}

internal static partial class ToPage
{
    /// <summary>The saved goals as they are: sent when asked and after every change.</summary>
    internal sealed record SavedGoalsState(IReadOnlyList<SavedGoal> Goals) : IHostMessage
    {
        public static string Type => "savedGoals:state";
    }
}
