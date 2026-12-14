using System.Text.Json.Nodes;

namespace Termilly.Agent;

internal static partial class Protocol
{
    /// <summary>
    /// A Stop's reply too long for the message comes whole too (HookMessage.Fields.Reply), for the notification
    /// center; a short one only once, as the message.
    /// </summary>
    private static void AddReply(JsonObject message, JsonObject? payload)
    {
        if (Text(payload, Payload.LastAssistantMessage, AgentReplies.MaxChars) is { Length: > MaxMessage } reply &&
            Text(payload, Payload.Message, MaxMessage) is null)
        {
            message[HookMessage.Fields.Reply] = WithinJson(reply, AgentReplies.MaxJson);
        }
    }

    /// <summary>
    /// The text, cut (with an ellipsis) to what takes at most <paramref name="max"/> characters as JSON: a reply in a
    /// script JSON escapes takes up to six times its length.
    /// </summary>
    private static string WithinJson(string text, int max)
    {
        if (JsonLength(text) <= max)
        {
            return text;
        }
        var (fits, over) = (0, text.Length);
        while (over - fits > 1)
        {
            var mid = (fits + over) / 2;
            if (JsonLength(text[..mid] + Ellipsis) <= max)
            {
                fits = mid;
            }
            else
            {
                over = mid;
            }
        }
        return text[..fits] + Ellipsis;
    }

    private static int JsonLength(string text) => JsonValue.Create(text).ToJsonString().Length;
}
