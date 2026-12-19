#!/bin/sh
# A Claude Code hook on a remote host (see termilly.sh): reports the event to Termilly on the other end of ssh as an
# escape sequence written to the terminal, since the pipe the local hook uses (Termilly.Agent) doesn't cross ssh.
#   termilly-hook.sh hook 1 <Event>
#   termilly-hook.sh statusline 1
# Like the local hook it never gets in Claude's way: it prints nothing, always exits 0, and passes on only the few
# payload fields Termilly shows (the same as Protocol.Message), never tool input or file contents. The prompt the user
# sent (UserPromptSubmit) is passed on for My prompts, cut shorter than the local hook's to fit the report.
# As the status line (Termilly.Agent/StatusLine.cs does the same on this PC) it reports the session's model, effort, plan
# limits, context and cost, then runs the user's own status line and prints what that prints.
# Once a session starts it also reports the account it runs on (account below), in the background.

# Sends one report to Termilly: the event and its message (JSON), base64 in an escape sequence on the terminal.
report() {
  payload=$(printf '%s' "$2" | base64 | tr -d '\n')
  # Claude Code runs hooks and the status line in a session of their own, without a terminal: the claude function
  # (termilly.sh) passes its terminal's device in TERMILLY_TTY. Started some other way, this still tries its own.
  terminal=${TERMILLY_TTY:-/dev/tty}
  [ -c "$terminal" ] || terminal=/dev/tty
  # One write, so it can't land in the middle of Claude's own output. Inside tmux it goes through as passthrough
  # (allow-passthrough on), and Termilly's tmux mode reads it from the pane's output either way.
  if [ -n "$TMUX" ]; then
    { printf '\033Ptmux;\033\033]1337;TermillyHook=1;%s;%s\007\033\\' "$1" "$payload" >"$terminal"; } 2>/dev/null
  else
    { printf '\033]1337;TermillyHook=1;%s;%s\007' "$1" "$payload" >"$terminal"; } 2>/dev/null
  fi
}

if [ "$1" = statusline ] && [ "$2" = 1 ]; then
  # The claude function only sets this status line where python3 is (else the user's own stays), but just in case.
  command -v python3 >/dev/null 2>&1 || { cat >/dev/null; exit 0; }
  # The report on the first line, then the user's status line as it printed it.
  out=$(python3 -c '
import json, os, subprocess, sys

raw = sys.stdin.read()
try:
    p = json.loads(raw)
except Exception:
    p = {}
if not isinstance(p, dict):
    p = {}

def obj(o, k):
    v = o.get(k) if isinstance(o, dict) else None
    return v if isinstance(v, dict) else {}

def num(o, k):
    v = o.get(k) if isinstance(o, dict) else None
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and v not in (float("inf"), float("-inf"))
    return v if ok else None

def text(o, k, n):
    v = o.get(k) if isinstance(o, dict) else None
    return v if isinstance(v, str) and 0 < len(v) <= n else None

m = {}
limits = {}
for src, dst in (("five_hour", "fiveHour"), ("seven_day", "sevenDay")):
    w = obj(obj(p, "rate_limits"), src)
    used = num(w, "used_percentage")
    if used is not None:
        limits[dst] = {"used": min(max(used, 0), 100), "resetsAt": num(w, "resets_at")}
if limits:
    m["limits"] = limits
ctx = obj(p, "context_window")
used, size = num(ctx, "used_percentage"), num(ctx, "context_window_size")
if used is not None and size:
    m["context"] = {"used": min(max(used, 0), 100), "size": size, "tokens": num(ctx, "total_input_tokens")}
usd = num(obj(p, "cost"), "total_cost_usd")
if usd is not None:
    m["cost"] = {"usd": max(usd, 0), "durationMs": num(obj(p, "cost"), "total_duration_ms")}
model = text(obj(p, "model"), "id", 100)
if model:
    m["model"] = model
effort = text(obj(p, "effort"), "level", 10)
if effort:  # the app keeps only the levels Claude Code has (EffortLevels)
    m["effort"] = effort
if m:
    session = text(p, "session_id", 100)
    if session:
        m["session"] = session
print(json.dumps(m, separators=(",", ":")) if m else "")

# The user status line: the project settings (local, then shared), then the user settings; the first wins, and
# never Termilly own.
ws = obj(p, "workspace")
project = text(ws, "project_dir", 4000) or text(ws, "current_dir", 4000) or text(p, "cwd", 4000)
config = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
files = [os.path.join(project, ".claude", f) for f in ("settings.local.json", "settings.json")] if project else []
for f in files + [os.path.join(config, "settings.json")]:
    try:
        with open(f, encoding="utf-8") as h:
            command = obj(json.load(h), "statusLine").get("command")
    except Exception:
        continue
    if not isinstance(command, str) or not command.strip():
        continue
    if "termilly-hook" not in command:
        try:
            r = subprocess.run(["/bin/sh", "-c", command], input=raw.encode("utf-8"), stdout=subprocess.PIPE,
                               stderr=subprocess.DEVNULL, timeout=5)
            sys.stdout.write(r.stdout.decode("utf-8", "replace"))
        except Exception:
            pass
    break
' 2>/dev/null)
  message=${out%%"
"*}
  [ -n "$message" ] && report StatusLine "$message"
  case $out in *"
"*) printf '%s\n' "${out#*"
"}" ;; esac
  exit 0
fi

[ "$1" = hook ] && [ "$2" = 1 ] && [ -n "$3" ] || exit 0
event=$3

message=
if command -v python3 >/dev/null 2>&1; then
  message=$(python3 -c '
import json, sys

def text(o, k, n, cut=True):
    v = o.get(k) if isinstance(o, dict) else None
    if not isinstance(v, str) or not v:
        return None
    return v if len(v) <= n else (v[:n] + "…" if cut else None)

event = sys.argv[1]
try:
    p = json.load(sys.stdin)
except Exception:
    p = {}
if not isinstance(p, dict):
    p = {}
tool = text(p, "tool_name", 100)
inp = p.get("tool_input") if isinstance(p.get("tool_input"), dict) else {}
m = {
    "event": event,
    "session": text(p, "session_id", 100),
    "tool": tool,
    "message": text(p, "message", 500) or text(p, "last_assistant_message", 500),
    "reason": text(p, "reason", 100) or text(p, "error", 200),
}
agent = text(p, "agent_id", 100)
if agent:
    m["agentId"] = agent
    m["agentType"] = text(p, "agent_type", 100)
if event in ("PreToolUse", "PostToolUse") and tool in ("Agent", "Task"):
    resp = p.get("tool_response") if isinstance(p.get("tool_response"), dict) else {}
    m["toolUseId"] = text(p, "tool_use_id", 100)
    m["description"] = text(inp, "description", 100)
    m["subagentType"] = text(inp, "subagent_type", 100)
    m["background"] = inp.get("run_in_background") is True
    m["launchedId"] = text(resp, "agentId", 100)
if event == "PreToolUse":
    target = None
    if tool in ("Bash", "PowerShell"):
        words = (text(inp, "command", 2000) or "").split()
        target = words[0][:40] if words else None
    elif tool in ("Read", "NotebookRead"):
        target = text(inp, "file_path", 1000, False) or text(inp, "notebook_path", 1000, False)
    elif tool in ("Grep", "Glob"):
        target = text(inp, "pattern", 40)
    elif tool in ("Agent", "Task"):
        target = text(inp, "subagent_type", 60)
    if target:
        m["target"] = target
if event == "SessionStart" and p.get("source") not in ("compact", "clear"):
    # The folder the session belongs to: where `claude --resume` runs again after Termilly restarts. Not after a
    # compaction or /clear: those report the folder Claude has cd-ed to, where resume would not find the session.
    m["folder"] = text(p, "cwd", 1000, False)
if event == "UserPromptSubmit":
    m["prompt"] = text(p, "prompt", 1200)
print(json.dumps({k: v for k, v in m.items() if v is not None}, separators=(",", ":")))
' "$event" 2>/dev/null)
fi
if [ -z "$message" ]; then
  # No python3: the event alone, as the local hook reports an unreadable payload.
  cat >/dev/null
  message="{\"event\":\"$event\"}"
fi

report "$event" "$message"

# The account the session runs on, from `claude auth status`: its organization's id, whether it's on a plan or pays
# per prompt, and the plan's name (never the e-mail); and this machine, which Termilly goes by when the account can't
# be told. Terminals on one account share its plan limits. Run in the background, with nothing of the hook's open, so
# Claude doesn't wait for it.
account() {
  if command -v timeout >/dev/null 2>&1; then
    status=$(timeout 20 claude auth status --json 2>/dev/null)
  else
    status=$(claude auth status --json 2>/dev/null)
  fi
  machine="$(id -un 2>/dev/null)@$(uname -n 2>/dev/null)${WSL_DISTRO_NAME:+/$WSL_DISTRO_NAME}"
  found=$(printf '%s' "$status" | python3 -c '
import json, sys

def text(o, k, n):
    v = o.get(k) if isinstance(o, dict) else None
    return v if isinstance(v, str) and 0 < len(v) <= n else None

try:
    s = json.loads(sys.stdin.read())
except Exception:
    s = {}
if not isinstance(s, dict):
    s = {}
a = {"machine": sys.argv[1][:200], "org": text(s, "orgId", 100), "plan": text(s, "subscriptionType", 40)}
provider = (text(s, "apiProvider", 100) or "").strip()
if s.get("loggedIn") is True and (s.get("authMethod") == "api_key" or provider not in ("", "firstParty")):
    a["billing"] = "api"
elif a["plan"]:
    a["billing"] = "plan"
m = {"account": {k: v for k, v in a.items() if v}}
try:
    session = text(json.loads(sys.argv[2]), "session", 100)
except Exception:
    session = None
if session:
    m["session"] = session
print(json.dumps(m, separators=(",", ":")))
' "$machine" "$message" 2>/dev/null)
  [ -n "$found" ] && report Account "$found"
}
if [ "$event" = SessionStart ] && command -v python3 >/dev/null 2>&1; then
  ( account ) </dev/null >/dev/null 2>&1 &
fi
exit 0
