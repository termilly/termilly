using Termilly.Desktop.Phone;

namespace Termilly.Desktop.Tests;

public class UsageMeterTests
{
    private const long Kb = 1024;

    private sealed class Clock : TimeProvider
    {
        public long Ticks { get; set; } = 1;
        public override long TimestampFrequency => TimeSpan.TicksPerSecond;
        public override long GetTimestamp() => Ticks;
        public void Pass(double seconds) => Ticks += TimeSpan.FromSeconds(seconds).Ticks;
    }

    private sealed class Counts : Dictionary<int, ProcessCount>, IProcessCounter
    {
        public ProcessCount? Read(int pid) => TryGetValue(pid, out var c) ? c : null;
    }

    [Fact]
    public void A_process_uses_what_its_time_grew_by_since_the_last_look()
    {
        var (clock, counts) = (new Clock(), new Counts());
        var meter = new ProcessMeter(counts, clock);
        counts[7] = new(TimeSpan.FromSeconds(100), 5, DateTime.UnixEpoch);
        Assert.Equal(0, meter.Read([7])[7].Cpu); // nothing to measure against yet

        clock.Pass(2);
        counts[7] = new(TimeSpan.FromSeconds(101), 6, DateTime.UnixEpoch);
        var reading = meter.Read([7])[7];
        Assert.Equal(50, reading.Cpu, 3);
        Assert.Equal(6, reading.Memory);
    }

    [Fact]
    public void An_id_given_to_a_new_process_starts_over_and_an_ended_one_is_left_out()
    {
        var (clock, counts) = (new Clock(), new Counts());
        var meter = new ProcessMeter(counts, clock);
        counts[7] = new(TimeSpan.FromSeconds(1), 5, DateTime.UnixEpoch);
        counts[8] = new(TimeSpan.FromSeconds(1), 5, DateTime.UnixEpoch);
        meter.Read([7, 8]);
        clock.Pass(1);
        counts[7] = new(TimeSpan.FromSeconds(9), 5, DateTime.UnixEpoch.AddHours(1));
        counts.Remove(8);
        var readings = meter.Read([7, 8]);
        Assert.Equal(0, readings[7].Cpu);
        Assert.False(readings.ContainsKey(8));
    }

    [Fact]
    public void A_Linux_server_is_read_from_its_two_looks()
    {
        var use = ServerMeter.Parse("cpu  100 0 100 800 0 0 0 0 0 0\ncpu  130 0 120 850 0 0 0 0 0 0\nMemTotal:       1000 kB\nMemFree:         10 kB\nMemAvailable:    250 kB\n");
        Assert.NotNull(use);
        Assert.Equal(50, use.Cpu, 3);
        Assert.Equal(750 * Kb, use.MemoryUsed);
        Assert.Equal(1000 * Kb, use.MemoryTotal);
    }

    [Fact]
    public void A_Mac_is_read_from_tops_second_sample()
    {
        var use = ServerMeter.Parse("CPU usage: 50.0% user, 40.0% sys, 10.0% idle\nPhysMem: 6G used (1G wired), 1G unused.\nCPU usage: 3.5% user, 5.5% sys, 91.0% idle\nPhysMem: 7G used (1800M wired, 900M compressor), 500M unused.\nmemsize: 8589934592\n");
        Assert.NotNull(use);
        Assert.Equal(9, use.Cpu, 3);
        Assert.Equal(7 * Kb * Kb * Kb, use.MemoryUsed);
        Assert.Equal(8 * Kb * Kb * Kb, use.MemoryTotal);
    }

    [Theory]
    [InlineData("")]
    [InlineData("'sh' is not recognized as an internal or external command")]
    [InlineData("cpu  1 2 3 4\n")]
    public void Anything_else_is_no_figure(string text) => Assert.Null(ServerMeter.Parse(text));

    [Fact]
    public void A_process_older_than_its_parents_id_isnt_the_terminals()
    {
        ProcessEntry[] all = [new(2, 1, "node"), new(3, 2, "esbuild"), new(8, 1, "older"), new(9, 8, "its child")];
        DateTime? Start(int pid) => DateTime.UnixEpoch.AddHours(pid is 8 ? 0 : pid);
        Assert.Equal([2, 3], Features.UsageMeter.Below(all, 1, Start).Select(p => p.Id));
        Assert.Equal([2, 3, 8, 9], Features.UsageMeter.Below(all, 1, null).Select(p => p.Id).Order());
    }

    [Fact]
    public void This_computer_can_be_read()
    {
        var count = new ComputerCounter().Read();
        Assert.NotNull(count);
        Assert.InRange(count.Value.MemoryUsed, 1, count.Value.MemoryTotal);
        Assert.InRange(count.Value.Busy, 0UL, count.Value.Total);
    }

    [Fact]
    public void A_paired_computer_may_read_the_usage_with_typing_off() =>
        Assert.Null(PhoneManage.Refused("usage", new PhoneSettings { AllowTyping = false }));
}
