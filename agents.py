"""Headless AI runners (Claude Code, Antigravity CLI for Gemini) behind one streaming interface.

Each runner spawns the CLI inside the vault, reads its stream-json output and
translates it into a small set of UI events:

    init · message_start · delta · tool · tool_result · result · error

`run_agent()` yields those events and finally a {"type": "_finished", ...} summary.
"""

import asyncio
import json
import os
import re
import shutil
import subprocess
import threading
from pathlib import Path
from typing import AsyncIterator

ROOT = Path(__file__).parent
VAULT = Path(os.environ["VAULT_PATH"]).resolve()
CLAUDE = shutil.which("claude") or "claude"
# Gemini runs through Google's Antigravity CLI (agy), which replaced Gemini CLI for personal accounts.
AGY = shutil.which("agy") or str(Path(os.environ.get("LOCALAPPDATA", "")) / "agy" / "bin" / "agy.exe")
AGY_READONLY_WORKSPACE = ROOT / "agy-readonly"  # its MCP config runs the vault server with VAULT_READONLY=1

AGENTS = {
    "claude": {"label": "Claude", "models": ["sonnet", "opus", "haiku"], "default_model": "sonnet"},
    "gemini": {"label": "Gemini", "models": ["auto"], "default_model": "auto"},
}

# ---------- Claude ----------

CLAUDE_READ = [
    "mcp__obsidian-vault__search_notes", "mcp__obsidian-vault__read_note",
    "mcp__obsidian-vault__list_notes", "mcp__obsidian-vault__get_graph",
    "mcp__obsidian-vault__vault_health", "mcp__obsidian-vault__list_tags",
    "Read", "Glob", "Grep", "WebFetch", "WebSearch",
]
CLAUDE_WRITE = [
    "mcp__obsidian-vault__create_note", "mcp__obsidian-vault__append_to_note",
    "mcp__obsidian-vault__move_note", "Edit", "Write",
]


# 影子軍團: the commander may dispatch sub-agents and load skills, and run exactly two local scripts
# (image generation through Antigravity, page screenshots). Any other shell command stays unavailable.
SKILL_SCRIPTS = Path.home() / ".claude" / "skills" / "world-class-design" / "scripts"
ARMY_TOOLS = [
    "Agent", "Task", "Skill", "TodoWrite",
    f"Bash(python {SKILL_SCRIPTS.as_posix()}/gen_image.py:*)", f"Bash(python {SKILL_SCRIPTS.as_posix()}/seed.py:*)",
    f"Bash(node {SKILL_SCRIPTS.as_posix()}/shot.mjs:*)",
]


def _claude_cmd(model: str, readonly: bool, resume: str | None, google: bool = False, army: bool = False) -> list[str]:
    allowed = CLAUDE_READ + ([] if readonly else CLAUDE_WRITE) + (ARMY_TOOLS if army else [])
    # In army mode Bash is not denied outright (a blanket deny would override the two script rules);
    # unlisted commands are still refused, because headless runs never ask for approval.
    denied = (["PowerShell"] if army else ["Bash", "PowerShell"]) + (CLAUDE_WRITE if readonly else [])
    if google:
        g = google_tools()
        allowed += g["read"] + ([] if readonly else g["write"])
        denied += g["blocked"] + (g["write"] if readonly else [])
    cmd = [
        CLAUDE, "-p",
        "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        "--model", model or "sonnet",
        "--permission-mode", "default" if readonly else "acceptEdits",
        "--allowedTools", ",".join(allowed),
        "--disallowedTools", ",".join(denied),
    ]
    if google:
        # Google tasks keep the claude.ai connectors (Gmail, Calendar, Drive) alongside the vault server.
        cmd += ["--mcp-config", str(VAULT / ".mcp.json"), "--append-system-prompt", GOOGLE_RULES]
    else:
        # Only the vault MCP server: skips connectors the agent doesn't need, which is faster.
        cmd += ["--strict-mcp-config", "--mcp-config", str(VAULT / ".mcp.json"),
                "--settings", json.dumps({"disableClaudeAiConnectors": True})]
    if resume:
        cmd += ["--resume", resume]
    return cmd


# ---------- Google (claude.ai connectors) ----------

GOOGLE_RULES = """你可以使用使用者的 Google 帳號（Gmail、Google 日曆、Google Drive）。規則：
- 絕對不要寄出、轉寄或回覆郵件；需要回信時只建立草稿，並告訴使用者草稿已存在 Gmail 草稿匣。
- 不要刪除或移到垃圾桶任何郵件、日曆活動或雲端檔案。
- 建立日曆活動時，除非使用者明確要求，不要加入其他與會者（會寄出邀請）。
- 在 Google Drive 建立的檔案，回覆時附上連結。
- 時區以使用者的日曆為準；日期用 YYYY-MM-DD。
- Google 工具在剛啟動的幾秒內可能還在連線：如果 ToolSearch 找不到 Gmail／日曆／Drive 的工具，
  稍等後再搜尋一次（最多 3 次）。仍找不到時，明確告訴使用者是哪個服務尚未連線或尚未授權。"""

_GOOGLE_SERVER = re.compile(r"^mcp__claude_ai_(Gmail|Google_\w+?)__")
# Matched against whole words of the tool's action (split on "_"), so "thread" never reads as "read".
# Anything that sends, deletes, shares, changes permissions or starts an auth flow is never auto-approved.
_GOOGLE_BLOCK = {"send", "forward", "reply", "trash", "untrash", "delete", "remove", "spam", "share", "permission",
                 "permissions", "empty", "purge", "sensitive", "unsubscribe", "accept", "decline", "respond",
                 "authenticate", "authentication", "rsvp", "transfer"}
_GOOGLE_READ = {"search", "list", "get", "read", "find", "query", "fetch", "download", "export", "view",
                "lookup", "freebusy", "suggest", "check", "content", "metadata"}
GOOGLE_TOOLS_FILE = ROOT / "data" / "google_tools.json"


def classify_google_tools(names: list[str]) -> dict:
    out = {"read": [], "write": [], "blocked": [], "servers": []}
    for name in names:
        m = _GOOGLE_SERVER.match(name)
        if not m:
            continue
        server = m.group(1)
        if server not in out["servers"]:
            out["servers"].append(server)
        words = set(name[m.end():].lower().split("_"))
        if words & _GOOGLE_BLOCK:
            out["blocked"].append(name)
        elif words & _GOOGLE_READ:
            out["read"].append(name)
        else:
            out["write"].append(name)  # create / update / label / draft…
    return out


# Gmail is already connected; its tool names are known, so it never depends on a discovery run
# (claude.ai connectors attach a few seconds after start-up and can miss a quick probe).
_GMAIL_KNOWN = [f"mcp__claude_ai_Gmail__{n}" for n in (
    "search_threads", "get_thread", "get_message", "list_labels", "list_drafts", "get_draft", "create_draft",
    "update_draft", "create_label", "update_label", "label_message", "label_thread", "unlabel_message",
    "unlabel_thread", "update_message_labels", "delete_draft", "delete_label", "send_message", "reply", "forward",
    "trash_message", "trash_thread", "untrash_message", "untrash_thread", "mark_message_spam", "mark_thread_spam",
    "unmark_message_spam", "unmark_thread_spam", "apply_sensitive_message_label", "apply_sensitive_thread_label")]


def google_tools() -> dict:
    try:
        saved = json.loads(GOOGLE_TOOLS_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        saved = {"read": [], "write": [], "blocked": [], "servers": [], "status": {}, "unauthorized": []}
    known = classify_google_tools(_GMAIL_KNOWN)
    for k in ("read", "write", "blocked", "servers"):
        saved[k] = sorted(set(saved.get(k, [])) | set(known[k]))
    return saved


def _google_servers(servers: list[dict]) -> dict[str, str]:
    """{'Gmail': 'connected', 'Google Calendar': 'needs-auth', …} from an init event."""
    return {s["name"].replace("claude.ai ", ""): s.get("status", "")
            for s in servers if s.get("name", "") in ("claude.ai Gmail",) or s.get("name", "").startswith("claude.ai Google")}


def record_google_init(tools: list[str], servers: list[dict]) -> dict:
    """Merge what one Claude start-up saw into the saved tool list (connectors attach asynchronously,
    so a single start-up can miss one; never forget a tool once seen while it stays authorized)."""
    seen = classify_google_tools(tools)
    status = _google_servers(servers)
    try:
        saved = json.loads(GOOGLE_TOOLS_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        saved = {}
    merged = {k: sorted(set(saved.get(k, [])) | set(seen[k])) for k in ("read", "write", "blocked", "servers")}
    states = {**saved.get("status", {}), **{k: v for k, v in status.items() if v != "pending"}}
    # A connector that now reports needs-auth loses its tools.
    for name, state in states.items():
        if state == "needs-auth":
            key = name.replace(" ", "_")
            for k in ("read", "write"):
                merged[k] = [t for t in merged[k] if f"claude_ai_{key}__" not in t]
    merged["status"] = states
    merged["unauthorized"] = [n for n, s in states.items() if s == "needs-auth"]
    merged["checked"] = __import__("datetime").datetime.now().isoformat(timespec="seconds")
    GOOGLE_TOOLS_FILE.parent.mkdir(exist_ok=True)
    GOOGLE_TOOLS_FILE.write_text(json.dumps(merged, ensure_ascii=False, indent=1), encoding="utf-8")
    return merged


_DISCOVER_PROMPT = ("請用 ToolSearch 工具分別搜尋 \"gmail\"、\"google calendar\"、\"google drive\"（max_results 都設 50），"
                    "然後逐行列出你看到的每一個工具的完整名稱，不要做其他事。")


def discover_google_tools() -> dict:
    """Connectors attach after start-up and their tools are deferred, so ask Claude to search for them
    and harvest every full tool name that appears in the output."""
    res = subprocess.run(
        [CLAUDE, "-p", "--output-format", "stream-json", "--verbose", "--model", "haiku",
         "--max-turns", "6", "--mcp-config", str(VAULT / ".mcp.json")],
        input=_DISCOVER_PROMPT, capture_output=True, encoding="utf-8", errors="replace", cwd=VAULT,
        env=_child_env("claude"), timeout=300, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    names = sorted(set(re.findall(r"mcp__claude_ai_(?:Gmail|Google_[A-Za-z]+)__[A-Za-z0-9_]+", res.stdout)))
    servers: list[dict] = []
    for line in res.stdout.splitlines():
        try:
            evt = json.loads(line)
        except json.JSONDecodeError:
            continue
        if evt.get("type") == "system" and evt.get("subtype") == "init":
            servers = evt.get("mcp_servers", [])
            break
    # A connector whose real tools showed up is connected, whatever the early init said.
    for s in servers:
        key = s.get("name", "").replace("claude.ai ", "").replace(" ", "_")
        if any(f"claude_ai_{key}__" in n and not n.endswith("authenticate") and "authentication" not in n for n in names):
            s["status"] = "connected"
    return record_google_init(names, servers)


def _short(value, limit: int = 600) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return text if len(text) <= limit else text[:limit] + "…"


def _claude_translate(evt: dict, state: dict) -> list[dict]:
    t = evt.get("type")
    out = []
    if t == "system" and evt.get("subtype") == "init":
        out.append({"type": "init", "session_id": evt.get("session_id"), "model": evt.get("model")})
    elif t == "stream_event":
        e = evt.get("event", {})
        if e.get("type") == "content_block_delta" and e.get("delta", {}).get("type") == "text_delta":
            state["streamed"] = True
            out.append({"type": "delta", "text": e["delta"]["text"]})
        elif e.get("type") == "message_start":
            out.append({"type": "message_start"})
    elif t == "assistant":
        for block in evt.get("message", {}).get("content", []):
            if block.get("type") == "text" and not state.get("streamed"):
                out.append({"type": "delta", "text": block["text"]})
            elif block.get("type") == "tool_use":
                out.append({"type": "tool", "id": block.get("id"), "name": block.get("name"),
                            "input": _short(block.get("input", {}), 400)})
    elif t == "user":
        content = evt.get("message", {}).get("content", [])
        if isinstance(content, list):
            for block in content:
                if block.get("type") == "tool_result":
                    c = block.get("content")
                    if isinstance(c, list):
                        c = "\n".join(x.get("text", "") for x in c if isinstance(x, dict))
                    out.append({"type": "tool_result", "id": block.get("tool_use_id"),
                                "content": _short(c or ""), "is_error": bool(block.get("is_error"))})
    elif t == "result":
        out.append({"type": "result", "text": evt.get("result", ""), "is_error": evt.get("is_error", False),
                    "turns": evt.get("num_turns"), "duration_ms": evt.get("duration_ms"),
                    "session_id": evt.get("session_id")})
    return out


# ---------- Gemini via Antigravity CLI ----------

# Windows caps a command line at 32,767 characters; keep the prompt argument well below it.
_MAX_ARG = 24000

# agy ends the whole turn when any action needing approval is soft-denied in headless mode,
# so steer it away from the ones the dashboard never grants.
_GEMINI_PREFACE = """[執行環境規則] 你在 Vault Agent dashboard 的無頭模式中執行，無法取得額外權限：
- 不要使用 run_command 或任何終端機指令，也不要操作瀏覽器（browser_*、open_browser_url）。
- 不需要先查看 MCP 工具的定義檔，直接呼叫 {server} 的工具（search_notes、read_note、list_notes、get_graph、list_tags、vault_health{write_tools}）。
- 需要網路資料時用 search_web 或 read_url_content。
- 用繁體中文回覆，最後一定要給出完整的文字回答。

[使用者的要求]
"""


def _gemini_cmd(model: str, readonly: bool, resume: str | None, prompt: str) -> tuple[list[str], Path]:
    preface = _GEMINI_PREFACE.format(
        server="obsidian-vault-ro" if readonly else "obsidian-vault",
        write_tools="" if readonly else "、create_note、append_to_note、move_note")
    prompt = preface + prompt
    if len(prompt) > _MAX_ARG:
        prompt = preface + "…（較早的內容已省略）\n" + prompt[-(_MAX_ARG - len(preface)):]
    cmd = [AGY, "--print", prompt, "--output-format", "stream-json", "--disable-slash-commands"]
    if readonly:
        # Plan mode in a separate workspace whose only vault access is the read-only MCP server
        # (obsidian-vault-ro). The vault itself is NOT added: its own .agents config would load the
        # writable server alongside.
        cmd += ["--mode", "plan"]
        cwd = AGY_READONLY_WORKSPACE
    else:
        cmd += ["--mode", "accept-edits"]
        cwd = VAULT
    if model and model != "auto":
        cmd += ["--model", model]
    if resume:
        cmd += ["--conversation", resume]
    return cmd, cwd


def _gemini_translate(evt: dict, state: dict) -> list[dict]:
    """Antigravity stream-json: {"event": "init" | "step_update" | "result", <event>: {...}}."""
    kind = evt.get("event")
    body = evt.get(kind) if isinstance(evt.get(kind), dict) else {}
    out = []
    if kind == "init":
        conv = evt.get("conversation_id") or body.get("conversation_id")
        state["session_id"] = conv
        out.append({"type": "init", "session_id": conv, "model": body.get("model")})
    elif kind == "step_update":
        state["session_id"] = body.get("conversation_id") or state.get("session_id")
        step, step_type, done = body.get("step_index"), body.get("step_type"), body.get("state") == "DONE"
        if step_type == "agent_response":
            if step != state.get("text_step"):
                if state.get("text_step") is not None:
                    out.append({"type": "message_start"})
                state["text_step"] = step
                state["final"] = ""  # the answer is the last response step
            if body.get("text_delta"):
                state["final"] = state.get("final", "") + body["text_delta"]
                out.append({"type": "delta", "text": body["text_delta"]})
        elif step_type == "tool":
            tool_id = f"agy-{step}"
            info = body.get("tool_info") or {}
            params = info.get("parameters") or {}
            name = body.get("tool_name") or info.get("name") or "tool"
            if name == "call_mcp_tool":
                # MCP calls all share one tool name; surface the real server/tool instead.
                name = f"{params.get('ServerName', 'mcp')}__{params.get('ToolName', 'tool')}"
                params = params.get("Arguments") or {}
            if tool_id not in state.setdefault("tools", set()):
                state["tools"].add(tool_id)
                out.append({"type": "tool", "id": tool_id, "name": name, "input": _short(params, 400)})
            if done and tool_id not in state.setdefault("tools_done", set()):
                state["tools_done"].add(tool_id)
                out.append({"type": "tool_result", "id": tool_id, "content": _short(info.get("output") or ""),
                            "is_error": bool(body.get("error") or info.get("error"))})
    elif kind == "result":
        status = str(body.get("status") or "SUCCESS").upper()
        text = body.get("response") or state.get("final") or ""
        failed = status not in ("SUCCESS",)
        if failed and not text:
            err = body.get("error")
            text = (err.get("message") if isinstance(err, dict) else str(err or "")) or f"Gemini 沒有完成（{status}）"
        seconds = body.get("duration_seconds")
        out.append({"type": "result", "text": text, "is_error": failed, "turns": body.get("num_turns"),
                    "duration_ms": int(seconds * 1000) if isinstance(seconds, (int, float)) else None,
                    "session_id": body.get("conversation_id") or state.get("session_id")})
    return out


# ---------- shared runner ----------

def _load_dotenv() -> dict:
    """Optional vault-agent/.env (e.g. GEMINI_API_KEY=...) for people who prefer an API key."""
    env = {}
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            key, sep, value = line.strip().partition("=")
            if sep and key and not key.startswith("#"):
                env[key.strip()] = value.strip().strip('"')
    return env


def _child_env(agent: str) -> dict:
    env = dict(os.environ)
    env.update(_load_dotenv())
    if agent == "claude":
        # Never let an API key in the environment switch billing away from the subscription.
        env.pop("ANTHROPIC_API_KEY", None)
    env["NO_COLOR"] = "1"
    return env


def kill_tree(proc: subprocess.Popen) -> None:
    """CLIs spawn helpers (MCP servers, node); kill the whole tree, not just the parent."""
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)
    else:
        proc.kill()


def _pump(proc: subprocess.Popen, loop: asyncio.AbstractEventLoop, queue: asyncio.Queue) -> None:
    for raw in proc.stdout:
        line = raw.decode("utf-8", errors="replace").strip()
        if line:
            loop.call_soon_threadsafe(queue.put_nowait, line)
    proc.wait()
    err = proc.stderr.read().decode("utf-8", errors="replace").strip()
    loop.call_soon_threadsafe(queue.put_nowait, {"exit": proc.returncode, "stderr": err})


async def run_agent(agent: str, prompt: str, *, model: str | None = None, readonly: bool = False,
                    resume: str | None = None, google: bool = False, army: bool = False, on_spawn=None) -> AsyncIterator[dict]:
    """Run one headless turn and yield UI events, ending with a `_finished` summary."""
    if agent not in AGENTS:
        raise ValueError(f"unknown agent {agent}")
    model = model or AGENTS[agent]["default_model"]
    if agent == "claude":
        cmd, cwd, stdin_text = _claude_cmd(model, readonly, resume, google, army), VAULT, prompt
        translate = _claude_translate
    else:
        (cmd, cwd), stdin_text, translate = _gemini_cmd(model, readonly, resume, prompt), "", _gemini_translate
    try:
        proc = subprocess.Popen(
            cmd, cwd=cwd, env=_child_env(agent),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except FileNotFoundError:
        name = AGENTS[agent]["label"]
        yield {"type": "error", "message": f"找不到 {name} 的指令列工具，請先安裝。"}
        yield {"type": "_finished", "status": "error", "text": "", "session_id": None, "error": "not installed"}
        return
    proc.stdin.write(stdin_text.encode("utf-8"))
    proc.stdin.close()
    if on_spawn:
        on_spawn(proc)

    queue: asyncio.Queue = asyncio.Queue()
    threading.Thread(target=_pump, args=(proc, asyncio.get_running_loop(), queue), daemon=True).start()
    state: dict = {}
    summary = {"type": "_finished", "status": "running", "text": "", "session_id": None, "error": None,
               "tools": [], "duration_ms": None, "turns": None}
    while True:
        item = await queue.get()
        if isinstance(item, dict):
            if summary["status"] == "running":
                if item["exit"] == 0:
                    summary["status"] = "done"
                else:
                    summary["status"] = "error"
                    summary["error"] = _explain_error(agent, item["stderr"]) or f"exit {item['exit']}"
            elif agent == "gemini" and summary["status"] == "done" and not summary["text"].strip():
                # agy ends silently when an action needing approval is soft-denied; say what happened.
                notice = item["stderr"].strip()[-400:]
                summary["status"] = "error"
                summary["error"] = ("Gemini 沒有完成回覆：有動作需要額外權限（例如修改檔案或執行指令）而被略過。"
                                    + (f"\n\n{notice}" if notice else ""))
            break
        try:
            evt = json.loads(item)
        except json.JSONDecodeError:
            continue
        if google and evt.get("type") == "system" and evt.get("subtype") == "init":
            record_google_init(evt.get("tools", []), evt.get("mcp_servers", []))
        for ui in translate(evt, state):
            if ui["type"] == "init":
                summary["session_id"] = ui["session_id"]
            elif ui["type"] == "tool":
                summary["tools"].append(ui["name"])
            elif ui["type"] == "result":
                summary.update(status="error" if ui["is_error"] else "done", text=ui["text"],
                               duration_ms=ui.get("duration_ms"), turns=ui.get("turns"))
                if ui["is_error"]:
                    summary["error"] = ui["text"]
                summary["session_id"] = ui.get("session_id") or summary["session_id"]
            yield ui
    if summary["status"] == "error" and summary["error"]:
        yield {"type": "error", "message": summary["error"]}
    yield summary


def _explain_error(agent: str, stderr: str) -> str:
    """Turn common CLI failures into an actionable message."""
    s = stderr[-3000:]
    if agent == "gemini" and re.search(r"sign in|authenticat|login|credential", s, re.I):
        return "Gemini 還沒登入。請在終端機執行 agy，依畫面指示用 Google 帳號登入一次。\n\n" + s[-600:]
    if agent == "gemini" and re.search(r"quota|rate limit|exhausted|credits", s, re.I):
        return "Gemini 的使用額度暫時用完了，請稍後再試，或先改用 Claude。\n\n" + s[-600:]
    return s[-2000:]


# ---------- routing ----------

_GEMINI_SIGNALS = [
    (r"https?://", "需要讀取網頁內容"),
    (r"youtube|影片|youtu\.be", "影片內容理解是 Gemini 的強項"),
    (r"(上網|網路上|搜尋網路|google|搜一下|查一下|最新|新聞|近期|今年|最近的|趨勢|市場|價格|行情)", "需要搜尋網路上的最新資訊"),
    (r"(研究|調查|比較.*(產品|服務|工具|方案)|有哪些.*(工具|選擇|方案))", "需要廣泛搜尋與比較資料"),
    (r"(翻譯|translate)", "翻譯與多語內容"),
    (r"(整本|長文|全文|PDF|報告全文|大量資料|所有筆記.*(總結|摘要))", "需要處理大量文字（長上下文）"),
    (r"(腦力激盪|發想|點子|創意|命名)", "需要發散發想"),
]
_CLAUDE_SIGNALS = [
    (r"(整理|分類|歸檔|移動|搬到|重新命名|改名)", "要整理、移動筆記"),
    (r"(建立|新增|寫).{0,6}(筆記|頁面|MOC|索引)", "要在知識庫建立筆記"),
    (r"(修改|編輯|改成|更新|補上|加上|刪掉|重寫|重構)", "要精確修改既有檔案"),
    (r"(連結|backlink|反向連結|\[\[)", "要建立筆記之間的連結"),
    (r"(frontmatter|標籤|tag|inbox|健檢|斷掉|孤立|每日筆記|daily)", "知識庫維護工作"),
    (r"(計畫|規劃|步驟|拆解|檢查清單)", "需要仔細的規劃與推理"),
]


_GOOGLE_SIGNALS = [
    (r"(gmail|email|e-mail|信件|郵件|信箱|收件匣|寄信|回信|草稿)", "需要讀取你的 Gmail"),
    (r"(行事曆|日曆|calendar|行程|會議|開會|約會|meeting|排程到|提醒我)", "需要查看你的 Google 日曆"),
    (r"(google ?(drive|docs?|文件|試算表|sheets?|簡報|slides?)|雲端硬碟|雲端檔案|試算表|docs\.google)", "需要使用 Google 雲端文件"),
]


def route(prompt: str) -> dict:
    """Cheap, transparent keyword router: suggests an agent and says why."""
    g_hit = next((reason for pat, reason in _GOOGLE_SIGNALS if re.search(pat, prompt, re.I)), None)
    if g_hit:
        # Your Google account is reached through Claude's connectors.
        return {"agent": "claude", "reason": g_hit, "confident": True, "google": True}
    return _route_ai(prompt)


def _route_ai(prompt: str) -> dict:
    text = prompt.lower()
    g = [reason for pat, reason in _GEMINI_SIGNALS if re.search(pat, text, re.I)]
    c = [reason for pat, reason in _CLAUDE_SIGNALS if re.search(pat, text, re.I)]
    if g and len(g) >= len(c):
        return {"agent": "gemini", "reason": g[0], "confident": len(g) > len(c)}
    if c:
        return {"agent": "claude", "reason": c[0], "confident": len(c) > len(g)}
    return {"agent": "claude", "reason": "一般任務，預設交給 Claude", "confident": False}


def is_installed(agent: str) -> bool:
    exe = CLAUDE if agent == "claude" else AGY
    return bool(shutil.which(exe) or Path(exe).exists())


_gemini_probe: dict = {"at": 0.0, "ready": False, "hint": None, "models": ["auto"]}


def gemini_status(max_age: float = 30.0) -> dict:
    """Is agy signed in? `agy models` answers quickly and also tells us which models exist."""
    import time

    if time.time() - _gemini_probe["at"] < max_age:
        return _gemini_probe
    _gemini_probe["at"] = time.time()
    if not is_installed("gemini"):
        _gemini_probe.update(ready=False, hint="尚未安裝 Antigravity CLI（agy）")
        return _gemini_probe
    try:
        res = subprocess.run([AGY, "models"], capture_output=True, encoding="utf-8", errors="replace",
                             timeout=40, cwd=ROOT, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (subprocess.TimeoutExpired, OSError) as e:
        _gemini_probe.update(ready=False, hint=f"無法檢查 Gemini 狀態：{e}")
        return _gemini_probe
    text = (res.stdout or "") + (res.stderr or "")
    if res.returncode != 0 or re.search(r"sign in", text, re.I):
        _gemini_probe.update(ready=False, hint="尚未登入：在終端機執行 agy，用 Google 帳號登入一次")
        return _gemini_probe
    # Model slugs look like gemini-…; keep the order agy prints them in.
    slugs = list(dict.fromkeys(re.findall(r"\b(gemini-[\w.\-]+)", res.stdout or "")))
    _gemini_probe.update(ready=True, hint=None, models=["auto", *slugs[:6]])
    return _gemini_probe
