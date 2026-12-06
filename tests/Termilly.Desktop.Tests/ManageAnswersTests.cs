using System.Text.Json.Nodes;
using Termilly.Desktop.Features;

namespace Termilly.Desktop.Tests;

/// <summary>
/// What's asked of another computer gets its own answer (Features/ManageAnswers.cs): a late answer to an ask that timed
/// out, or one to another ask, is never taken for the ask waited on now.
/// </summary>
public sealed class ManageAnswersTests
{
    private static JsonObject Answer(string? ask, string id)
    {
        var answer = new JsonObject { ["type"] = "answered", ["op"] = "manage", ["ok"] = true, ["id"] = id };
        if (ask is not null)
        {
            answer["ask"] = ask;
        }
        return answer;
    }

    [Fact]
    public async Task The_late_answer_to_a_launch_that_timed_out_is_not_taken_for_the_next_launch()
    {
        var answers = new ManageAnswers();
        _ = answers.Expect("first");
        answers.Done("first", sent: true); // timed out
        var second = answers.Expect("second");

        Assert.False(answers.Received(Answer("first", "t1")));
        Assert.False(second.IsCompleted);
        Assert.False(answers.Received(Answer("someone-else", "t9"))); // an answer to another ask
        Assert.False(second.IsCompleted);

        Assert.True(answers.Received(Answer("second", "t2")));
        Assert.Equal("t2", (await second)["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_computer_that_sends_no_ask_back_has_its_late_answers_dropped_in_order()
    {
        var answers = new ManageAnswers();
        _ = answers.Expect("first");
        answers.Done("first", sent: true); // timed out; its answer is still due
        var second = answers.Expect("second");

        Assert.False(answers.Received(Answer(null, "t1")));
        Assert.False(second.IsCompleted);
        Assert.True(answers.Received(Answer(null, "t2")));
        Assert.Equal("t2", (await second)["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task An_ask_that_was_never_sent_leaves_no_answer_due()
    {
        var answers = new ManageAnswers();
        _ = answers.Expect("first");
        answers.Done("first", sent: false);
        var second = answers.Expect("second");
        Assert.True(answers.Received(Answer(null, "t2")));
        Assert.Equal("t2", (await second)["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task An_ask_that_times_out_after_a_reconnect_leaves_nothing_due_on_the_new_connection()
    {
        var before = new ManageAnswers(); // the connection that dropped
        _ = before.Expect("first");
        var after = new ManageAnswers(); // the new one, made while the first ask still waits
        var second = after.Expect("second");
        before.Done("first", sent: true); // the first ask times out now
        Assert.Null(RemotePcsHandler.Route(Answer(null, "t2"), after)); // a computer that sends no ask back
        Assert.Equal("t2", (await second)["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task On_the_connection_a_delayed_answer_and_a_state_update_between_go_where_they_belong()
    {
        var answers = new ManageAnswers();
        _ = answers.Expect("first");
        answers.Done("first", sent: true); // timed out
        var second = answers.Expect("second");

        var state = new JsonObject { ["type"] = "state", ["state"] = new JsonObject { ["terminals"] = new JsonArray() } };
        Assert.NotNull(RemotePcsHandler.Route(state, answers)); // kept as its state
        Assert.Null(RemotePcsHandler.Route(Answer("first", "t1"), answers)); // the late answer
        Assert.False(second.IsCompleted);
        Assert.NotNull(RemotePcsHandler.Route(state, answers));
        Assert.False(second.IsCompleted);
        Assert.Null(RemotePcsHandler.Route(Answer("second", "t2"), answers));
        Assert.Equal("t2", (await second)["id"]!.GetValue<string>());
    }

    [Fact]
    public void An_answer_with_nothing_asked_is_dropped()
    {
        Assert.False(new ManageAnswers().Received(Answer("first", "t1")));
    }

    [Fact]
    public void The_answering_computer_sends_the_ask_back_when_it_was_given_one()
    {
        var answer = ManageAnswers.WithAsk(new JsonObject { ["ok"] = true }, new JsonObject { ["op"] = "manage", ["ask"] = "a1" });
        Assert.Equal("a1", answer["ask"]!.GetValue<string>());
        var old = ManageAnswers.WithAsk(new JsonObject { ["ok"] = true }, new JsonObject { ["op"] = "manage" });
        Assert.False(old.ContainsKey("ask"));
    }
}
