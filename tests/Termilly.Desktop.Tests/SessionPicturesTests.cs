using System.IO;
using System.Text;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Phone;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>The pictures sent with a prompt, as each agent's session file holds them (Features/SessionPictures.cs).</summary>
public sealed class SessionPicturesTests : IDisposable
{
    private const string Session = "0b5c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3";
    private readonly string _file = Path.GetTempFileName();

    public void Dispose() => File.Delete(_file);

    private const string ClaudePrompt = """{"type":"user","uuid":"u1","message":{"role":"user","content":[{"type":"text","text":"[Image #2] smaller icons"},{"type":"image","source":{"type":"base64","media_type":"image/png","data":"QUJD"}},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"REVG"}}]}}""";
    private const string ClaudeNext = """{"type":"user","uuid":"u2","parentUuid":"u1","message":{"role":"user","content":"and now?"}}""";

    private static readonly string[] Codex =
    [
        """{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"x"},{"type":"input_image","image_url":"data:image/png;base64,T0xE"}]}}""",
        """{"type":"event_msg","payload":{"type":"item_completed","item":{"type":"UserMessage","id":"m0","content":[{"type":"local_image","path":"C:\\gone\\0.png"},{"type":"text","text":"[Image #1]"}]}}}""",
        """{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_image","image_url":"data:image/png;base64,QUJD"},{"type":"input_text","text":"[Image #1]this"}]}}""",
        """{"type":"event_msg","payload":{"type":"item_completed","item":{"type":"UserMessage","id":"m1","content":[{"type":"local_image","path":"C:\\gone\\1.png"},{"type":"text","text":"[Image #1]this"}]}}}""",
        """{"type":"event_msg","payload":{"type":"item_completed","item":{"type":"UserMessage","id":"m2","content":[{"type":"text","text":"that"},{"type":"image","image_url":"data:image/webp;base64,REVG"}]}}}""",
    ];

    private static readonly string[] Copilot =
    [
        """{"type":"session.binary_asset","data":{"assetId":"sha256:1","type":"image","mimeType":"image/png","data":"QUJD"}}""",
        """{"type":"user.message","data":{"messageId":"m1","content":"[image: a.png]hi","attachments":[{"type":"file","path":"C:\\gone\\a.png","assetId":"sha256:1","mimeType":"image/png"},{"type":"file","path":"C:\\x.pdf","mimeType":"application/pdf"}]}}""",
        """{"type":"user.message","data":{"messageId":"m2","content":"[image: a.png]again","attachments":[{"type":"file","assetId":"sha256:1","mimeType":"image/png"},{"type":"file","assetId":"sha256:9","mimeType":"image/png"}]}}""",
    ];

    private static List<int?> Counts(ICompactReader reader, params string[] lines)
    {
        var log = new CompactLog();
        foreach (var line in lines)
        {
            reader.Read(Encoding.UTF8.GetBytes(line), log);
        }
        return log.All().Where(l => l.Kind == CompactKinds.Prompt).Select(l => l.Pictures).ToList();
    }

    private async Task<IReadOnlyList<SessionPicture?>?> Pictures(Func<string, IPictureSearch> search, string key, params string[] lines)
    {
        await File.WriteAllLinesAsync(_file, lines);
        ICompactSource source = new CompactFileSource(_ => _file, () => new CompactClaude(), search);
        return await source.PicturesAsync(Session, key);
    }

    [Fact]
    public void A_prompt_says_how_many_pictures_it_was_sent_with_whichever_agent_it_went_to()
    {
        Assert.Equal([2, null], Counts(new CompactClaude(), ClaudePrompt, ClaudeNext));
        Assert.Equal([1, 1, 1], Counts(new CompactCodex(), Codex));
        Assert.Equal([1, 2], Counts(new CompactCopilot(), Copilot));
    }

    [Fact]
    public async Task Claude_codes_pictures_are_read_from_the_prompts_own_line()
    {
        Assert.Equal([new SessionPicture("image/png", "QUJD"), new SessionPicture("image/jpeg", "REVG")], await Pictures(k => new ClaudePictures(k), "u1", ClaudePrompt, ClaudeNext));
        Assert.Null(await Pictures(k => new ClaudePictures(k), "u9", ClaudePrompt, ClaudeNext));
    }

    [Fact]
    public async Task Codexs_pictures_are_read_from_the_session_though_their_files_are_gone()
    {
        Assert.Equal([new SessionPicture("image/png", "QUJD")], await Pictures(k => new CodexPictures(k), "m1", Codex));
        Assert.Equal([new SessionPicture("image/webp", "REVG")], await Pictures(k => new CodexPictures(k), "m2", Codex));
    }

    [Fact]
    public async Task A_codex_prompt_whose_pictures_cant_be_read_never_gets_those_of_the_one_before() =>
        Assert.Equal([null], await Pictures(k => new CodexPictures(k), "m1", Codex[0], Codex[1], Codex[3]));

    [Fact]
    public async Task Copilots_pictures_are_found_by_their_asset_also_when_sent_again_and_a_missing_one_leaves_its_place()
    {
        Assert.Equal([new SessionPicture("image/png", "QUJD")], await Pictures(k => new CopilotPictures(k), "m1", Copilot));
        Assert.Equal([new SessionPicture("image/png", "QUJD"), null], await Pictures(k => new CopilotPictures(k), "m2", Copilot));
    }

    [Fact]
    public void Only_a_picture_the_page_can_show_is_one()
    {
        Assert.Null(SessionPicture.Of("image/svg+xml", "QUJD"));
        Assert.Null(SessionPicture.OfUrl("https://example.com/a.png"));
        Assert.Equal(new SessionPicture("image/gif", "QUJD"), SessionPicture.OfUrl("data:image/gif;base64,QUJD"));
    }

    private sealed class FakeRunner(string output) : IProcessRunner
    {
        public List<ProcessRequest> Asked { get; } = [];

        public ProcessResult Run(ProcessRequest request) => throw new NotSupportedException();

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default)
        {
            Asked.Add(request);
            return Task.FromResult(new ProcessResult(0, Encoding.UTF8.GetBytes(output), "", false));
        }
    }

    [Fact]
    public async Task An_ssh_terminals_pictures_are_asked_from_its_server_and_nothing_but_an_id_goes_into_its_shell()
    {
        var runner = new FakeRunner(ClaudePrompt + "\n");
        var source = new RemoteClaudeSource(new SshServer("-p 2222 me@box", null), null!, () => new CompactClaude(), runner);

        Assert.Equal(2, (await source.PicturesAsync(Session, "u1"))?.Count);
        Assert.Contains("-p 2222 me@box", Assert.Single(runner.Asked).CommandLine, StringComparison.Ordinal);
        Assert.Null(await source.PicturesAsync(Session, "u1; rm -rf ~"));
        Assert.Single(runner.Asked);
    }

    private sealed class Settings : ISettingsStore
    {
        public AppSettings Current { get; } = new() { Phone = new PhoneSettings { SharePrompts = false } };
#pragma warning disable CS0067 // never raised here
        public event Action<SettingsSaved>? Saved;
#pragma warning restore CS0067
        public void Save(AppSettings settings) => throw new NotSupportedException();
    }

    [Fact]
    public async Task Another_computer_gets_no_picture_while_prompt_history_is_off_for_it()
    {
        var api = new PcPicturesApi(new PcChats(null!, new Settings(), null!, null!, null!));
        var ask = PcPictures.Ask("s1", "claude", "u1", 0);
        ask[PcPrompts.Fields.Pane] = "t1";
        var reply = await api.AnswerAsync(new PhoneRequest("POST", PcPictures.Path, [], Encoding.UTF8.GetBytes(ask.ToJsonString())));
        Assert.Equal(System.Net.HttpStatusCode.Conflict, reply.Status);
        Assert.Equal(System.Net.HttpStatusCode.BadRequest, (await api.AnswerAsync(new PhoneRequest("POST", PcPictures.Path, [], "{}"u8.ToArray()))).Status);
    }
}
