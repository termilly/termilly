using Microsoft.Extensions.DependencyInjection;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>Search's past conversations: each agent's source where it keeps them for this user, and the index over them.</summary>
internal static class ConversationServices
{
    public static IServiceCollection AddConversations(this IServiceCollection services) => services
        .AddSingleton<IConversationCache>(p => new SealedConversationCache(p.GetRequiredService<Vault>()))
        .AddSingleton<IOwnConversations>(_ => new OwnConversationsFile(OwnConversationsFile.DefaultPath))
        .AddSingleton(p => new ConversationIndex(
            Sources(p), p.GetRequiredService<IConversationCache>(), p.GetRequiredService<IOwnConversations>(), p.GetRequiredService<TimeProvider>()))
        // A chat copied, or handed to another agent.
        .AddSingleton<ICurrentConversations>(p => new CurrentConversations(() => Sources(p)))
        // The steps under a closed agent in the sidebar.
        .AddSingleton<IConversationSteps>(p => new ConversationSteps(() => Sources(p)))
        // The popup beside its row.
        .AddSingleton<ICommitLines, CommitLines>()
        .AddSingleton<IConversationPreviews>(p => new ConversationPreviews(() => Sources(p), p.GetRequiredService<ICommitLines>()))
        .AddSingleton<IConversationCopier>(_ => new ClaudeCopier(UsageTracker.ProjectsDirectory()))
        .AddSingleton<IConversationCopier>(p => new CodexCopier(CodexFiles.SessionsDirectory(), p.GetRequiredService<IProcessRunner>(), p.GetRequiredService<IInstalledAgents>()))
        .AddSingleton<IConversationCopier>(p => new OpenCodeCopier(p.GetRequiredService<IProcessRunner>(), p.GetRequiredService<IInstalledAgents>()));

    private static IConversationSource[] Sources(IServiceProvider p) =>
        Sources(p.GetRequiredService<IProcessRunner>(), p.GetRequiredService<IInstalledAgents>(), p.GetRequiredService<TimeProvider>());

    private static IConversationSource[] Sources(IProcessRunner runner, IInstalledAgents installed, TimeProvider clock) =>
    [
        new ClaudeConversations(UsageTracker.ProjectsDirectory()),
        new CodexConversations(CodexFiles.Home()),
        new CopilotConversations(CopilotFiles.SessionsDirectory()),
        new OpenCodeConversations(OpenCodeFiles.DatabasePath(), runner, () => installed.Find(AgentKinds.OpenCode), clock),
    ];
}
