using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Fields = Termilly.Shared.HookMessage.Fields;

namespace Termilly.Desktop;

/// <summary>
/// The Claude account a session runs on, as `claude auth status` tells it: its organization's id (never the e-mail),
/// whether it's on a plan or pays per prompt (<see cref="Billings"/>), and the plan's name. Terminals whose Claude runs
/// on one organization share its plan limits (js/planchoice.js). <see cref="Machine"/> is where a server's Claude runs
/// ("user@host", a WSL distribution after a slash): what terminals share when the account can't be told.
/// </summary>
internal sealed partial record ClaudeAccount(string? Org, string? Billing, string? Plan, string? Machine = null)
{
    /// <summary>How an account pays: a plan with limits (Pro, Max, Team), or per prompt (an API key, Bedrock, Vertex).</summary>
    public static class Billings
    {
        public const string Plan = "plan";
        public const string Api = "api";
    }

    /// <summary>The longest plan name kept.</summary>
    private const int MaxPlan = 40;
    /// <summary>The longest machine name kept ("user@host/distribution").</summary>
    private const int MaxMachine = 200;

    private const string LoggedIn = "loggedIn";
    private const string OrgId = "orgId";
    private const string AuthMethod = "authMethod";
    private const string ApiProvider = "apiProvider";
    private const string SubscriptionType = "subscriptionType";
    /// <summary>The sign-in that bills each prompt to an API key.</summary>
    private const string ApiKeyMethod = "api_key";
    /// <summary>Anthropic's own API; any other provider (Bedrock, Vertex…) bills each prompt.</summary>
    private const string FirstParty = "firstParty";

    /// <summary>
    /// Whether `claude auth status` says each prompt is billed (an API key, or Bedrock or Vertex), so there are no plan
    /// limits. False when that can't be told: a long-lived subscription token, for one, names no plan either.
    /// </summary>
    public static bool PaysPerPrompt(JsonElement status)
    {
        if (status.ValueKind != JsonValueKind.Object || !status.TryGetProperty(LoggedIn, out var signedIn) || signedIn.ValueKind != JsonValueKind.True)
        {
            return false;
        }
        return Str(status, AuthMethod) == ApiKeyMethod || Str(status, ApiProvider) is { } provider && !string.IsNullOrWhiteSpace(provider) && provider != FirstParty;
    }

    /// <summary>The account `claude auth status` (JSON) describes; null when it isn't an object.</summary>
    public static ClaudeAccount? FromStatus(JsonElement status)
    {
        if (status.ValueKind != JsonValueKind.Object)
        {
            return null;
        }
        var plan = Str(status, SubscriptionType) is { Length: <= MaxPlan } p ? p : null;
        var billing = PaysPerPrompt(status) ? Billings.Api : plan is not null ? Billings.Plan : null;
        return new ClaudeAccount(OrgOf(Str(status, OrgId)), billing, plan);
    }

    /// <summary>
    /// The account a server's hook reported (shell/remote/termilly-hook.sh: { account: { org, billing, plan, machine } });
    /// null for other messages. It came as text in a terminal, which anything printed there can forge: each field is
    /// kept only when it's what it should be.
    /// </summary>
    public static ClaudeAccount? Of(JsonObject message)
    {
        if (message[Fields.Account] is not JsonObject a)
        {
            return null;
        }
        static string? Text(JsonObject o, string name) => o[name] is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0 ? s : null;
        var billing = Text(a, Fields.Billing) is Billings.Plan or Billings.Api ? Text(a, Fields.Billing) : null;
        var plan = Text(a, Fields.Plan) is { Length: <= MaxPlan } p && PlanName().IsMatch(p) ? p : null;
        var machine = Text(a, Fields.Machine) is { Length: <= MaxMachine } m && !m.Any(char.IsControl) ? m : null;
        return new ClaudeAccount(OrgOf(Text(a, Fields.Org)), billing, plan, machine);
    }

    /// <summary>An organization id, kept only when it's a GUID (it becomes part of a key on the page).</summary>
    private static string? OrgOf(string? id) => Guid.TryParse(id, out var g) ? g.ToString("D") : null;

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && v.GetString() is { Length: > 0 } s ? s : null;

    [GeneratedRegex(@"^[A-Za-z0-9_ -]+$")]
    private static partial Regex PlanName();
}
