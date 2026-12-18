namespace Termilly.Desktop;

/// <summary>Windows' "Show animations" setting, as it is now.</summary>
internal interface IMotionSetting
{
    /// <summary>Whether Windows shows animations (Remote Desktop turns them off for its session).</summary>
    bool AnimationsOn { get; }

    /// <summary>The setting may have changed, on any thread.</summary>
    event Action? Changed;
}

/// <summary>A browser page that can be told whether to reduce motion (its prefers-reduced-motion).</summary>
internal interface IMotionPage
{
    void ReduceMotion(bool reduce);
}

/// <summary>
/// Keeps the pages' prefers-reduced-motion in step with Windows. The browser reads the setting once, when it starts, so
/// Termilly started inside Remote Desktop (animations off there) kept still spinners back at the desk. Until the setting
/// moves away from what the browser read nothing is sent, so the pages behave as before; from then on every page,
/// including one opened later, follows it.
/// </summary>
internal sealed class MotionFollower
{
    private readonly IMotionSetting _setting;
    private readonly bool _browserRead;
    private readonly List<IMotionPage> _pages = [];
    private readonly Lock _lock = new();
    private bool _following;

    public MotionFollower(IMotionSetting setting)
    {
        _setting = setting;
        _browserRead = setting.AnimationsOn;
        setting.Changed += OnChanged;
    }

    /// <summary>Follows a page until the result is disposed (its window closes).</summary>
    public IDisposable Track(IMotionPage page)
    {
        lock (_lock)
        {
            _pages.Add(page);
            if (_following)
            {
                page.ReduceMotion(!_setting.AnimationsOn);
            }
        }
        return new Untrack(this, page);
    }

    private void OnChanged()
    {
        lock (_lock)
        {
            var on = _setting.AnimationsOn;
            if (!_following && on == _browserRead)
            {
                return;
            }
            _following = true;
            foreach (var page in _pages)
            {
                page.ReduceMotion(!on);
            }
        }
    }

    private void Forget(IMotionPage page)
    {
        lock (_lock)
        {
            _pages.Remove(page);
        }
    }

    private sealed class Untrack(MotionFollower follower, IMotionPage page) : IDisposable
    {
        public void Dispose() => follower.Forget(page);
    }
}
