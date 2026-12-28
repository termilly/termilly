using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Features;
using Termilly.Desktop.Services;
using Termilly.Shared;

namespace Termilly.Desktop.Phone;

/// <summary>
/// A picture in the Chat view of a terminal that another Termilly computer shows (<see cref="PcChat"/>): asked for by
/// itself, as a session's pictures are big and its lines come many times a second.
/// </summary>
internal static class PcPictures
{
    public const string Path = "/api/chat-picture";

    /// <summary>The fields of the ask (besides the session's, <see cref="PcChat.Fields"/>) and of its answer.</summary>
    public static class Fields
    {
        public const string Key = "key";
        public const string Index = "index";
        public const string Data = "data";
        public const string MediaType = "mediaType";
    }

    public static JsonObject Ask(string session, string agent, string key, int index) => new()
    {
        [PcChat.Fields.Session] = session,
        [PcChat.Fields.Agent] = agent,
        [Fields.Key] = key,
        [Fields.Index] = index,
    };

    /// <summary>The picture in another computer's answer; null when it isn't one the page can show.</summary>
    public static SessionPicture? Read(JsonObject answer) => SessionPicture.Of(answer[Fields.MediaType].AsText(), answer[Fields.Data].AsText());
}

/// <summary>What another computer asks about a terminal's agent besides following it: its prompts, and a chat's pictures.</summary>
internal sealed record PcAgentApis(PcPromptsApi Prompts, PcPicturesApi Pictures);

/// <summary>This computer's side of <see cref="PcPictures"/> (the device is paired: PhoneServer checked).</summary>
internal sealed class PcPicturesApi(PcChats chats)
{
    private const string Gone = "That picture is gone.";

    public async Task<PhoneReply> AnswerAsync(PhoneRequest request)
    {
        JsonObject? ask;
        try
        {
            ask = JsonNode.Parse(request.Body) as JsonObject;
        }
        catch (JsonException)
        {
            ask = null;
        }
        if (ask?[PcPrompts.Fields.Pane].AsText() is not { } pane || ask[PcChat.Fields.Session].AsText() is not { } session
            || ask[PcChat.Fields.Agent].AsText() is not { } agent || ask[PcPictures.Fields.Key].AsText() is not { } key || ask[PcPictures.Fields.Index].AsInt() is not { } index)
        {
            return new(HttpStatusCode.BadRequest, MediaTypes.PlainText, []);
        }
        return await chats.PictureAsync(pane, session, agent, key, index).ConfigureAwait(false) is { } picture
            ? PcFilesApi.Json(new JsonObject { [PcPictures.Fields.Data] = picture.Data, [PcPictures.Fields.MediaType] = picture.MediaType }.ToJsonString())
            : PcFilesApi.Error(Gone);
    }
}
