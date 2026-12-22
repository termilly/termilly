using System.IO;
using Xunit;

namespace Termilly.Desktop.Tests;

/// <summary>Reading the models Claude Code lists for the account (ClaudeModels.cs), and keeping them for the next start.</summary>
public sealed class ClaudeModelsTests
{
    private const string Answer = """
        {"type":"system","subtype":"hook_started"}
        {"type":"control_response","response":{"subtype":"success","request_id":"termilly-models","response":{"commands":[],"models":[
          {"value":"default","resolvedModel":"claude-opus-5-6","displayName":"Default (recommended)","description":"Opus 5.6 · For complex work","supportsEffort":true,"supportedEffortLevels":["low","medium","high","xhigh","max"]},
          {"value":"opus","resolvedModel":"claude-opus-5-6","displayName":"Opus 5.6","description":"For complex work","supportsEffort":true,"supportedEffortLevels":["low","high"]},
          {"value":"claude-haiku-4-5-20251001","resolvedModel":"claude-haiku-4-5-20251001","displayName":"Haiku 4.5","overflow":true,"supportsThinkingOff":true},
          {"value":"","displayName":"Nothing to pick"}
        ],"account":{}}}}
        """;

    [Fact]
    public void Models_are_read_from_the_first_answer_in_its_order()
    {
        var models = ClaudeModelAnswer.Parse(Answer.ReplaceLineEndings("").Replace("}{", "}\n{", StringComparison.Ordinal));

        Assert.NotNull(models);
        Assert.Equal(["default", "opus", "claude-haiku-4-5-20251001"], models.Select(m => m.Value));
        Assert.Equal(new ClaudeModel("opus", "claude-opus-5-6", "Opus 5.6", "For complex work", false, ["low", "high"]), models[1] with { Efforts = models[1].Efforts }, new ModelComparer());
        Assert.True(models[2].Older);
        Assert.Empty(models[2].Efforts);
    }

    [Theory]
    [InlineData("")]
    [InlineData("""{"type":"result","subtype":"error"}""")]
    [InlineData("""{"type":"control_response","response":{"response":{"models":[]}}}""")]
    [InlineData("""{"type":"control_response","response":{"response":{"models":"none"}}}""")]
    public void No_models_when_Claude_Code_says_none(string output) => Assert.Null(ClaudeModelAnswer.Parse(output));

    [Fact]
    public void The_list_kept_comes_back_and_a_missing_file_is_none()
    {
        var path = Path.Combine(Path.GetTempPath(), $"termilly-claude-models-{Guid.NewGuid():N}.json");
        try
        {
            var cache = new ClaudeModelCache(path);
            Assert.Empty(cache.Read());
            cache.Save([new ClaudeModel("opus", "claude-opus-5-6", "Opus 5.6", null, false, ["low"])]);
            var read = Assert.Single(new ClaudeModelCache(path).Read());
            Assert.Equal(("opus", "Opus 5.6", "low"), (read.Value, read.Name, read.Efforts.Single()));
        }
        finally
        {
            File.Delete(path);
        }
    }

    private sealed class ModelComparer : IEqualityComparer<ClaudeModel>
    {
        public bool Equals(ClaudeModel? a, ClaudeModel? b) =>
            a is not null && b is not null && a with { Efforts = [] } == b with { Efforts = [] } && a.Efforts.SequenceEqual(b.Efforts);

        public int GetHashCode(ClaudeModel m) => m.Value.GetHashCode(StringComparison.Ordinal);
    }
}
