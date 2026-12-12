"""Vault agent dashboard.

Runs Claude Code and Gemini CLI headless inside the vault (each with its own
login, no API keys required) and streams their progress to a browser UI.
Changes are tracked through the vault's git history.
"""

import asyncio
import mimetypes
import json
import os
import re
import subprocess
import uuid
from datetime import datetime
from pathlib import Path

os.environ.setdefault("VAULT_PATH", r"C:\Users\gtr06\OneDrive\桌面\vault")

import frontmatter  # noqa: E402
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect  # noqa: E402
from fastapi.responses import FileResponse  # noqa: E402

mimetypes.add_type("application/wasm", ".wasm")  # the chess engine; Windows' registry may not know it
mimetypes.add_type("application/manifest+json", ".webmanifest")  # the home-screen app manifest

import agents  # noqa: E402
import briefing  # noqa: E402
import discuss  # noqa: E402
import docsource  # noqa: E402
import hardknow  # noqa: E402
import levelup  # noqa: E402
import vit  # noqa: E402
import shadow  # noqa: E402
import game  # noqa: E402
import writing  # noqa: E402
import lang  # noqa: E402
import curriculum  # noqa: E402
import zettel  # noqa: E402
import chess_arena  # noqa: E402
import books  # noqa: E402
import quant  # noqa: E402
import company  # noqa: E402
import hobby  # noqa: E402
import digest  # noqa: E402
import sitesearch  # noqa: E402
import remote  # noqa: E402
import newsletters  # noqa: E402
import nlm  # noqa: E402
import research  # noqa: E402
import roadmap  # noqa: E402
import server as vault  # noqa: E402  (reuse the MCP server's vault helpers)
import wiki  # noqa: E402

ROOT = Path(__file__).parent
VAULT = vault.VAULT
DATA = ROOT / "data"
DATA.mkdir(exist_ok=True)
RUNS_FILE = DATA / "runs.json"
ACTIONS_FILE = ROOT / "actions.json"
WEB_DIST = ROOT / "web" / "dist"

app = FastAPI(title="Vault Agent Dashboard")
app.add_middleware(remote.Guard)  # phones on the LAN need the access token; this computer never does

# One AI process at a time: they all edit the same vault.
run_lock = asyncio.Lock()
active: dict[str, subprocess.Popen] = {}
stop_requested = asyncio.Event()


# ---------- run history ----------

def _load_runs() -> list[dict]:
    try:
        return json.loads(RUNS_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def _save_run(record: dict) -> None:
    runs = [r for r in _load_runs() if r["id"] != record["id"]]
    runs.insert(0, record)
    RUNS_FILE.write_text(json.dumps(runs[:500], ensure_ascii=False, indent=1), encoding="utf-8")


def _thread_key(r: dict) -> str:
    return r.get("thread") or r.get("session_id") or r["id"]


def _thread_runs(thread: str | None) -> list[dict]:
    if not thread:
        return []
    return [r for r in reversed(_load_runs()) if _thread_key(r) == thread]  # oldest first


def _with_context(prompt: str, prior: list[dict]) -> str:
    """Give a fresh CLI the conversation so far (it may have come from the other AI)."""
    lines = []
    for r in prior[-6:]:
        answer = (r.get("result") or r.get("reply") or "（沒有回覆）").strip()
        who = agents.AGENTS.get(r.get("agent", "claude"), {}).get("label", "AI")
        lines.append(f"使用者：{r['prompt'].strip()[:1500]}\n{who}：{answer[:2500]}")
    history = "\n\n".join(lines)
    return (f"以下是這段對話先前的內容，有些回覆可能來自另一個 AI（Claude 或 Gemini）。"
            f"請延續脈絡回答最後的新要求。\n\n<先前的對話>\n{history}\n</先前的對話>\n\n新的要求：{prompt}")


async def _safe_send(ws: WebSocket, msg: dict) -> None:
    try:
        await ws.send_json(msg)
    except Exception:
        pass  # browser went away; keep the run going and record it anyway


def _keep_reading(ws: WebSocket) -> asyncio.Task:
    """Keep consuming client frames during a long run. A message left unread stalls the socket's
    keepalive handling, and clients that ping (e.g. Python websockets) then drop the connection."""
    async def drain():
        try:
            while True:
                await ws.receive()
        except Exception:
            pass
    return asyncio.create_task(drain())


def _track(run_id: str):
    def on_spawn(proc: subprocess.Popen) -> None:
        active[run_id] = proc
    return on_spawn


@app.websocket("/ws/run")
async def ws_run(ws: WebSocket):
    await ws.accept()
    try:
        req = await ws.receive_json()
    except WebSocketDisconnect:
        return
    _keep_reading(ws)
    prompt = (req.get("prompt") or "").strip()
    agent = req.get("agent") if req.get("agent") in agents.AGENTS else "claude"
    if not prompt:
        await _safe_send(ws, {"type": "error", "message": "空白的指令"})
        return
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        return

    async with run_lock:
        stop_requested.clear()
        run_id = uuid.uuid4().hex[:12]
        thread = req.get("thread") or f"t-{run_id}"
        model = req.get("model") or agents.AGENTS[agent]["default_model"]
        readonly = bool(req.get("readonly"))
        prior = _thread_runs(req.get("thread"))

        # Each CLI resumes its own conversation; a thread that mixed both AIs gets the transcript instead.
        resume, full_prompt = None, prompt
        if prior:
            same_agent = all(r.get("agent", "claude") == agent for r in prior)
            last = next((r for r in reversed(prior) if r.get("session_id")), None)
            last_session = last.get("session_id") if last else None
            # Antigravity runs read-only work in a separate workspace; resuming a conversation across
            # workspaces takes minutes, so switch to a transcript instead (seconds).
            if agent == "gemini" and last and bool(last.get("readonly")) != readonly:
                last_session = None
            if same_agent and last_session:
                resume = last_session
            else:
                full_prompt = _with_context(prompt, prior)

        record = {"id": run_id, "started": datetime.now().isoformat(timespec="seconds"),
                  "prompt": prompt, "agent": agent, "model": model, "readonly": readonly,
                  "routed": req.get("routed"), "session_id": None, "thread": thread,
                  "status": "running", "reply": "", "tools": []}
        # Save the user's own unsaved edits first, so this run's commit (and its 還原 button)
        # only ever contains what the AI changed.
        _commit_pending(f"手動修改 {datetime.now():%Y-%m-%d %H:%M}（AI 任務開始前自動存檔）")
        head_before = _head()
        await _safe_send(ws, {"type": "started", "run_id": run_id, "thread": thread, "agent": agent})

        google = bool(req.get("google")) and agent == "claude"
        army = bool(req.get("army")) and agent == "claude" and not readonly
        record["google"] = google
        record["army"] = army
        async for ui in agents.run_agent(agent, full_prompt, model=model, readonly=readonly,
                                         resume=resume, google=google, army=army, on_spawn=_track(run_id)):
            if ui["type"] == "_finished":
                stopped = stop_requested.is_set()
                record.update(status="stopped" if stopped else ui["status"], session_id=ui["session_id"],
                              duration_ms=ui["duration_ms"], turns=ui["turns"])
                if ui["text"]:
                    record["result"] = ui["text"]
                if ui["status"] == "error" and not stopped:
                    record["error"] = ui["error"]
                continue
            if ui["type"] == "init":
                ui["thread"] = thread
            elif ui["type"] == "delta":
                record["reply"] += ui["text"]
            elif ui["type"] == "tool":
                record["tools"].append(ui["name"])
            elif ui["type"] == "error" and stop_requested.is_set():
                continue  # a deliberate stop is not an error
            await _safe_send(ws, ui)

        active.pop(run_id, None)
        # Gemini runs and stopped Claude runs never reach the Claude Stop hook.
        _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} ({agents.AGENTS[agent]['label']})")
        record["changes"] = _changes_since(head_before)
        record["finished"] = datetime.now().isoformat(timespec="seconds")
        _save_run(record)
        await _safe_send(ws, {"type": "done", "run_id": run_id, "status": record["status"],
                              "changes": record["changes"]})
    try:
        await ws.close()
    except Exception:
        pass


@app.post("/api/stop")
async def stop_runs():
    stop_requested.set()
    stopped = list(active)
    for rid in stopped:
        agents.kill_tree(active.pop(rid))
    return {"stopped": stopped}


@app.get("/api/route")
async def route(prompt: str = ""):
    return agents.route(prompt)


@app.get("/api/agents")
async def agent_status():
    """Which AIs can run right now, and what to do if one can't."""
    gemini = await asyncio.to_thread(agents.gemini_status)
    claude_ok = agents.is_installed("claude")
    return {
        "claude": {**agents.AGENTS["claude"], "installed": claude_ok, "ready": claude_ok,
                   "hint": None if claude_ok else "尚未安裝 Claude Code"},
        "gemini": {**agents.AGENTS["gemini"], "models": gemini["models"], "installed": agents.is_installed("gemini"),
                   "ready": gemini["ready"], "hint": gemini["hint"]},
    }


@app.get("/api/runs")
async def list_runs(limit: int = 50):
    return _load_runs()[:limit]


@app.get("/api/threads")
async def list_threads(limit: int = 40):
    """Conversations, newest first: one entry per thread with its first prompt as title."""
    threads: dict[str, dict] = {}
    for r in reversed(_load_runs()):  # oldest first, so the first prompt becomes the title
        key = _thread_key(r)
        t = threads.setdefault(key, {"id": key, "title": r["prompt"][:80], "turns": 0,
                                     "session_id": None, "updated": r["started"], "agents": []})
        t["turns"] += 1
        t["updated"] = r.get("finished") or r["started"]
        t["session_id"] = r.get("session_id") or t["session_id"]
        t["status"] = r["status"]
        if r.get("agent", "claude") not in t["agents"]:
            t["agents"].append(r.get("agent", "claude"))
    return sorted(threads.values(), key=lambda t: t["updated"], reverse=True)[:limit]


@app.get("/api/threads/{thread_id}")
async def get_thread(thread_id: str):
    runs = _thread_runs(thread_id)
    if not runs:
        raise HTTPException(404, "找不到這段對話")
    return runs


@app.get("/api/actions")
async def list_actions():
    return json.loads(ACTIONS_FILE.read_text(encoding="utf-8"))


# ---------- Google: briefing, connector status, schedule ----------

@app.get("/api/briefing")
async def get_briefing():
    return briefing.load() or {}


@app.websocket("/ws/briefing")
async def ws_briefing(ws: WebSocket):
    """Regenerate today's briefing, streaming which tools Claude is using."""
    await ws.accept()
    _keep_reading(ws)
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        await ws.close()
        return
    async with run_lock:
        stop_requested.clear()
        run_id = uuid.uuid4().hex[:12]

        async def forward(evt: dict):
            if evt["type"] in ("tool", "tool_result"):
                await _safe_send(ws, evt)

        async def heartbeat():
            # A briefing takes a minute or two; keep the socket visibly alive between tool calls.
            while True:
                await asyncio.sleep(10)
                await _safe_send(ws, {"type": "heartbeat"})

        beat = asyncio.create_task(heartbeat())
        try:
            data = await briefing.generate(on_event=forward, on_spawn=_track(run_id))
            await _safe_send(ws, {"type": "done", "briefing": data})
        except Exception as e:  # noqa: BLE001 — surface any failure to the page
            if not stop_requested.is_set():
                await _safe_send(ws, {"type": "error", "message": str(e)})
        finally:
            beat.cancel()
            active.pop(run_id, None)
    try:
        await ws.close()
    except Exception:
        pass


@app.post("/api/briefing/daily-note")
async def briefing_to_daily():
    b = briefing.load()
    if not b:
        raise HTTPException(404, "還沒有簡報")
    if run_lock.locked():
        raise HTTPException(409, "任務執行中，請稍後再試")
    path = briefing.write_daily_note(b)
    _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (每日簡報)")
    return {"path": path}


@app.get("/api/google")
async def google_status():
    g = agents.google_tools()
    return {"status": g.get("status", {}), "unauthorized": g.get("unauthorized", []),
            "servers": g.get("servers", []), "checked": g.get("checked"),
            "tools": {k: len(g.get(k, [])) for k in ("read", "write", "blocked")}}


@app.post("/api/google/discover")
async def google_discover():
    if run_lock.locked():
        raise HTTPException(409, "任務執行中，請稍後再試")
    async with run_lock:
        await asyncio.to_thread(agents.discover_google_tools)
    return await google_status()


TASK_NAME = "VaultAgent 每日簡報"


@app.get("/api/schedule")
async def get_schedule():
    # The XML form is the same in every Windows display language.
    res = subprocess.run(["schtasks", "/Query", "/TN", TASK_NAME, "/XML"], capture_output=True)
    if res.returncode != 0:
        return {"enabled": False, "time": None}
    raw = res.stdout
    text = raw.decode("utf-16", errors="replace") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else raw.decode("utf-8", "replace")
    m = re.search(r"<StartBoundary>[^T<]*T(\d{2}):(\d{2})", text)
    return {"enabled": True, "time": f"{m.group(1)}:{m.group(2)}" if m else None}


@app.post("/api/schedule")
async def set_schedule(body: dict):
    """Create/replace the daily Windows scheduled task, or remove it with {"enabled": false}."""
    if not body.get("enabled"):
        subprocess.run(["schtasks", "/Delete", "/TN", TASK_NAME, "/F"], capture_output=True)
        return {"enabled": False, "time": None}
    t = str(body.get("time") or "07:30")
    if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", t):
        raise HTTPException(400, "時間格式應為 HH:MM")
    script = ROOT / "scheduled-briefing.ps1"
    action = f'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{script}"'
    res = subprocess.run(["schtasks", "/Create", "/TN", TASK_NAME, "/TR", action, "/SC", "DAILY", "/ST", t, "/F"],
                         capture_output=True, encoding="cp950", errors="replace")
    if res.returncode != 0:
        raise HTTPException(400, f"無法建立排程：{res.stderr or res.stdout}")
    return {"enabled": True, "time": t}


# ---------- 電子報 ----------

@app.get("/api/newsletters")
async def newsletters_list():
    d = newsletters.load()
    mail = newsletters.load_issues()
    issues = sorted(mail["issues"] + docsource.issues(), key=lambda i: i.get("date") or "", reverse=True)
    return {**d, "issues": issues, "fetched": mail["fetched"], "doc_sources": [s["name"] for s in docsource.SOURCES],
            "categories": newsletters.CATEGORIES,
            "digest_prompt": newsletters.digest_prompt() if newsletters.choices()[0] else None}


@app.websocket("/ws/newsletters/fetch")
async def ws_newsletters_fetch(ws: WebSocket):
    """Fetch the latest issues from the kept senders only (read-only)."""
    await ws.accept()
    _keep_reading(ws)
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        await ws.close()
        return
    async with run_lock:
        stop_requested.clear()
        run_id = uuid.uuid4().hex[:12]

        async def heartbeat():
            while True:
                await asyncio.sleep(10)
                await _safe_send(ws, {"type": "heartbeat"})

        beat = asyncio.create_task(heartbeat())
        text, error = "", None
        try:
            async for ui in agents.run_agent("claude", newsletters.issues_prompt(), model="sonnet", readonly=True,
                                             google=True, on_spawn=_track(run_id)):
                if ui["type"] == "_finished":
                    text, error = ui["text"] or text, ui["error"]
                elif ui["type"] == "tool":
                    await _safe_send(ws, ui)
        finally:
            beat.cancel()
            active.pop(run_id, None)
        mail_count = 0
        try:
            if not text:
                raise RuntimeError(error or "沒有回傳結果")
            mail_count = len(newsletters.save_issues(research.parse_json(text))["issues"])
        except (RuntimeError, ValueError, json.JSONDecodeError) as e:
            if not stop_requested.is_set():
                await _safe_send(ws, {"type": "error", "message": f"Gmail：{str(e)[:400]}"})
        # Course docs: no login needed; new articles are saved into the vault as source notes.
        doc_added = 0
        if not stop_requested.is_set():
            await _safe_send(ws, {"type": "tool", "name": "docs"})
            try:
                doc_added = (await asyncio.to_thread(docsource.refresh, lambda *_: None))["added"]
                if doc_added:
                    _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (日更文章 {doc_added} 篇)")
            except Exception as e:  # noqa: BLE001 — a doc that moved or went private
                await _safe_send(ws, {"type": "error", "message": f"課程文件：{str(e)[:400]}"})
        await _safe_send(ws, {"type": "done", "issues": mail_count, "doc_added": doc_added})
    try:
        await ws.close()
    except Exception:
        pass


# ---------- Wiki (Karpathy's LLM Wiki: ingest / query / lint) ----------

@app.get("/api/wiki")
async def wiki_view():
    if not run_lock.locked() and await asyncio.to_thread(hardknow.migrate_concepts):
        _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (概念頁移到 Wiki)")
    return await asyncio.to_thread(wiki.view)


@app.websocket("/ws/wiki")
async def ws_wiki(ws: WebSocket):
    """One job per connection: {"action": "ingest", "path"} | {"action": "lint"}."""
    await ws.accept()
    req = await ws.receive_json()
    _keep_reading(ws)
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        await ws.close()
        return
    async with run_lock:
        stop_requested.clear()
        run_id = uuid.uuid4().hex[:12]

        async def heartbeat():
            while True:
                await asyncio.sleep(10)
                await _safe_send(ws, {"type": "heartbeat"})

        async def on_event(evt: dict):
            await _safe_send(ws, evt)

        beat = asyncio.create_task(heartbeat())
        try:
            if req.get("action") == "ingest":
                _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (保存手動修改)")  # keep the user's edits out of the receipt
                base = _head()
                r = await wiki.ingest(str(req.get("path", "")), on_event, on_spawn=_track(run_id))
                _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (Wiki 收錄：{Path(r['path']).stem[:40]})")
                levelup.award("wiki_ingest", r["path"], Path(r["path"]).stem)
                await _safe_send(ws, {"type": "done", "result": r, "changes": _changes_since(base)})
            elif req.get("action") == "lint":
                await _safe_send(ws, {"type": "done", "result": await wiki.lint(on_event, on_spawn=_track(run_id))})
            else:
                await _safe_send(ws, {"type": "error", "message": "未知的動作"})
        except Exception as e:  # noqa: BLE001 — report anything to the page
            _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (Wiki 收錄未完成)")
            if not stop_requested.is_set():
                await _safe_send(ws, {"type": "error", "message": str(e)[:600]})
        finally:
            beat.cancel()
            active.pop(run_id, None)
    try:
        await ws.close()
    except Exception:
        pass


# ---------- 硬知識 ----------

@app.get("/api/hardknow")
async def hardknow_list():
    return hardknow.view()


@app.post("/api/hardknow/status")
async def hardknow_status(body: dict):
    try:
        item = await asyncio.to_thread(hardknow.set_status, str(body.get("id", "")), str(body.get("status", "")))
    except ValueError as e:
        raise HTTPException(400, str(e))
    if body.get("status") == "keep":
        levelup.award("article_kept", item["id"], item.get("title_zh") or item.get("title", ""))
    if body.get("status") == "keep" and item.get("note"):
        _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (硬知識：{item['title_zh'][:40]})")
    return item


@app.get("/api/curriculum")
async def curriculum_view(domain: str = "science"):
    return await asyncio.to_thread(curriculum.view, domain)


@app.get("/api/hardknow/concept")
async def hardknow_concept(name: str):
    c = hardknow.cached(name)
    if not c:
        raise HTTPException(404, "還沒有解說")
    return c


@app.post("/api/hardknow/known")
async def hardknow_known(body: dict):
    name = str(body.get("name", ""))
    if body.get("known"):
        levelup.award("concept_known", hardknow._key(name), name)
    return hardknow.set_known(name, bool(body.get("known")))


@app.websocket("/ws/hardknow")
async def ws_hardknow(ws: WebSocket):
    """One job per connection: {"action": "refresh"} | {"action": "add", "url"} | {"action": "explain", "name", "context"}."""
    await ws.accept()
    req = await ws.receive_json()
    _keep_reading(ws)
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        await ws.close()
        return
    async with run_lock:
        stop_requested.clear()
        run_id = uuid.uuid4().hex[:12]

        async def heartbeat():
            while True:
                await asyncio.sleep(10)
                await _safe_send(ws, {"type": "heartbeat"})

        async def log(text: str):
            await _safe_send(ws, {"type": "log", "text": text})

        beat = asyncio.create_task(heartbeat())
        try:
            action = req.get("action")
            if action == "refresh":
                r = await hardknow.refresh(log, on_spawn=_track(run_id))
                await _safe_send(ws, {"type": "done", **r})
            elif action == "add":
                item = await hardknow.add_url(str(req.get("url", "")), on_spawn=_track(run_id))
                await _safe_send(ws, {"type": "done", "item": item})
            elif action == "explain":
                c = await hardknow.explain(str(req.get("name", "")), str(req.get("context", ""))[:600], on_spawn=_track(run_id))
                _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (概念：{c['name'][:40]})")
                levelup.award("concept_explained", hardknow._key(c["name"]), c["name"])
                await _safe_send(ws, {"type": "done", "concept": c})
            else:
                await _safe_send(ws, {"type": "error", "message": "未知的動作"})
        except Exception as e:  # noqa: BLE001 — report anything to the page
            if not stop_requested.is_set():
                await _safe_send(ws, {"type": "error", "message": str(e)[:600]})
        finally:
            beat.cancel()
            active.pop(run_id, None)
    try:
        await ws.close()
    except Exception:
        pass


@app.get("/api/levelup")
async def levelup_view():
    v = await asyncio.to_thread(levelup.view)
    v.pop("metrics", None)
    return v


# ---------- 語言 ----------

@app.get("/api/lang")
async def lang_view():
    return await asyncio.to_thread(lang.view)


@app.get("/api/lang/lesson/{lid}")
async def lang_get(lid: str):
    try:
        return lang.get(lid)
    except ValueError as e:
        raise HTTPException(404, str(e))


@app.post("/api/lang/lesson")
async def lang_lesson(body: dict):
    """Write (or reuse) a lesson. Takes ~30–60 s the first time."""
    if run_lock.locked():
        raise HTTPException(409, "已有任務在執行中，請等它完成")
    async with run_lock:
        try:
            item = await lang.lesson(str(body.get("lang")), str(body.get("level")), str(body.get("topic", "")))
        except (ValueError, RuntimeError) as e:
            raise HTTPException(400, str(e))
    _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (語言課程：{item['title'][:30]})")
    return item


@app.post("/api/lang/{action}")
async def lang_action(action: str, body: dict):
    try:
        if action == "submit":
            return lang.submit(str(body.get("lesson")), [str(a) for a in body.get("answers") or []])
        if action == "review":
            return lang.review(str(body.get("id")), bool(body.get("known")))
        if action == "level":
            lang.set_level(str(body.get("lang")), str(body.get("level")))
            return await asyncio.to_thread(lang.view)
    except ValueError as e:
        raise HTTPException(400, str(e))
    raise HTTPException(404, "未知的動作")


# ---------- 卡片盒 ----------

@app.get("/api/cards")
async def cards_view():
    return await asyncio.to_thread(zettel.view)


@app.get("/api/cards/read")
async def cards_read(stem: str):
    try:
        return await asyncio.to_thread(zettel.read, stem)
    except ValueError as e:
        raise HTTPException(404, str(e))


@app.post("/api/cards")
async def cards_save(body: dict):
    try:
        return await asyncio.to_thread(zettel.save, str(body.get("claim", "")), str(body.get("body", "")),
                                       [str(x) for x in body.get("links") or []], str(body.get("source", "")),
                                       body.get("stem") or None)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/cards/suggest")
async def cards_suggest(body: dict):
    return await asyncio.to_thread(zettel.suggest, str(body.get("text", "")), body.get("exclude"))


@app.post("/api/cards/ai")
async def cards_ai(body: dict):
    if run_lock.locked():
        raise HTTPException(409, "已有任務在執行中，請等它完成")
    async with run_lock:
        try:
            return await zettel.ai_suggest(str(body.get("claim", "")), str(body.get("body", "")), body.get("exclude"))
        except RuntimeError as e:
            raise HTTPException(502, str(e))


# ---------- 寫作工作台 ----------

@app.get("/api/writing")
async def writing_view():
    return await asyncio.to_thread(writing.view)


@app.post("/api/writing/diary")
async def writing_diary(body: dict):
    return await asyncio.to_thread(writing.save_diary, str(body.get("text", "")))


@app.get("/api/read/list")
async def read_list(q: str = "", scope: str = "all"):
    return await asyncio.to_thread(writing.read_list, q, scope)


@app.get("/api/read")
async def read_note(path: str):
    try:
        return await asyncio.to_thread(writing.read_note, path)
    except ValueError as e:
        raise HTTPException(404, str(e))


@app.get("/api/writing/article")
async def writing_article(path: str):
    try:
        return await asyncio.to_thread(writing.load_article, path)
    except (ValueError, FileNotFoundError) as e:
        raise HTTPException(400, str(e))


@app.post("/api/writing/article")
async def writing_save(body: dict):
    try:
        return await asyncio.to_thread(writing.save_article, str(body.get("title", "")), str(body.get("folder", "")),
                                       str(body.get("body", "")), list(body.get("tags") or []), body.get("path") or None)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ---------- 遊戲世界：商店、技能、轉職、傳送門 ----------

def _world() -> dict:
    try:
        game.sync_travel_log({d: l["旅遊"] for d, l in levelup.logs_by_day(levelup._load()["started"]).items() if l.get("旅遊")})
    except Exception:  # noqa: BLE001 — the map still works without new pins
        pass
    v = levelup.view()
    g = game.state()
    v.pop("metrics", None)
    points = {s["name"]: s["points"] for s in v["stats"]}
    return {
        **v,
        "shop": game.items(g), "inventory": g["inventory"], "purchases": g["purchases"][-20:][::-1],
        "rewards": g["rewards"], "discount": game.discount(g),
        "skills": [{**s, "learned": g["skills"].get(s["id"]), "current": points.get(s["stat"], 0)} for s in game.SKILLS],
        "jobs": game.JOBS, "job_rule": {"level": game.JOB_LEVEL, "streak": game.JOB_STREAK, "bonus": game.JOB_BONUS},
        "can_change_job": not g.get("job") and v["level"] >= game.JOB_LEVEL and v["best_streak"] >= game.JOB_STREAK,
        "gate_templates": [{**t, "label": game.METRICS[t["metric"]][0], "unit": game.METRICS[t["metric"]][1],
                            "reward_xp": game.GATE_REWARD[t["rank"]][0], "reward_gold": game.GATE_REWARD[t["rank"]][1]}
                           for t in game.GATE_TEMPLATES],
        "metric_options": [{"value": k, "label": l, "unit": u} for k, (l, u, _) in game.METRICS.items()],
        "places": [p for p in g["places"] if p["status"] != "cancelled"],
        "place_categories": {k: {"stat": v[0], "xp": v[1], "gold": v[2]} for k, v in game.PLACE_CATEGORIES.items()},
        "rules": {"quest_gold": game.QUEST_GOLD, "clear_gold": game.CLEAR_GOLD, "level_gold": game.LEVEL_GOLD,
                  "penalty_gold": game.PENALTY_GOLD, "points_per_level": game.POINTS_PER_LEVEL},
    }


@app.on_event("startup")
async def _warm_search():
    asyncio.get_running_loop().run_in_executor(None, sitesearch.warm)


@app.get("/api/search")
async def site_search(q: str = ""):
    return await asyncio.to_thread(sitesearch.search, q)


@app.get("/api/digest")
async def digest_get(refresh: bool = False):
    return await asyncio.to_thread(digest.get, refresh)


@app.post("/api/digest/daily")
async def digest_daily():
    if run_lock.locked():
        raise HTTPException(409, "任務執行中，請稍後再試")
    d = await asyncio.to_thread(digest.get)
    # The user's own unsaved edits go in their own commit, so they still count as their writing.
    _commit_pending(f"手動修改 {datetime.now():%Y-%m-%d %H:%M}（寫入今日簡報前自動存檔）")
    path = await asyncio.to_thread(digest.write_daily_note, d)
    _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (今日簡報)")
    return {"path": path}


@app.get("/api/hobby/thumbs")
async def hobby_thumbs(titles: str):
    return await asyncio.to_thread(hobby.thumbs, [t for t in titles.split("|") if t])


@app.get("/api/hobby/entry")
async def hobby_entry(title: str):
    try:
        return await asyncio.to_thread(hobby.entry, title)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/hobby/search")
async def hobby_search(q: str = ""):
    return await asyncio.to_thread(hobby.search, q)


@app.get("/api/hobby/compare")
async def hobby_compare():
    try:
        return await asyncio.to_thread(hobby.compare)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/hobby/news")
async def hobby_news():
    return await asyncio.to_thread(hobby.news)


@app.post("/api/hobby/news/summarize")
async def hobby_news_summarize(body: dict):
    if run_lock.locked():
        raise HTTPException(400, "已有任務在執行中，請等它完成")
    async with run_lock:
        try:
            return await hobby.summarize_news(str(body.get("link", "")))
        except (ValueError, RuntimeError) as e:
            raise HTTPException(400, str(e))


@app.post("/api/hobby/toggle")
async def hobby_toggle(body: dict):
    try:
        return await asyncio.to_thread(hobby.toggle, str(body.get("domain")), str(body.get("kind")), str(body.get("title")))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/hobby/{domain}")
async def hobby_view(domain: str):
    try:
        return await asyncio.to_thread(hobby.view, domain)
    except ValueError as e:
        raise HTTPException(404, str(e))


@app.get("/api/company")
async def company_view():
    return await asyncio.to_thread(company.view)


@app.get("/api/company/search")
async def company_search(q: str = ""):
    return await asyncio.to_thread(company.search, q)


@app.get("/api/company/get")
async def company_get(id: str):
    try:
        return await asyncio.to_thread(company.get, id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/company/{action}")
async def company_action(action: str, body: dict):
    try:
        if action == "watch":
            return await asyncio.to_thread(company.watch, str(body.get("id")), str(body.get("label", "")), bool(body.get("on")))
        if action == "contact":
            await asyncio.to_thread(company.set_contact, str(body.get("contact", "")))
            return await asyncio.to_thread(company.view)
        if action == "summarize":
            if run_lock.locked():
                raise ValueError("已有任務在執行中，請等它完成")
            async with run_lock:
                try:
                    return await company.summarize(str(body.get("id")), str(body.get("ref")))
                except RuntimeError as e:
                    raise ValueError(str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    raise HTTPException(404, "未知的動作")


@app.get("/api/quant")
async def quant_view():
    return await asyncio.to_thread(quant.view)


@app.get("/api/quant/search")
async def quant_search(q: str = ""):
    return await asyncio.to_thread(quant.search, q)


@app.post("/api/quant/backtest")
async def quant_backtest(body: dict):
    try:
        return await asyncio.to_thread(
            quant.backtest, str(body.get("symbol", "")), str(body.get("strategy", "")), dict(body.get("params") or {}),
            str(body.get("start", "")), str(body.get("end", "")), float(body.get("cash") or quant.START_CASH),
            None if body.get("slippage") in (None, "") else float(body["slippage"]))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/quant/review")
async def quant_review(body: dict):
    if run_lock.locked():
        raise HTTPException(400, "已有任務在執行中，請等它完成")
    async with run_lock:
        try:
            return {"text": await quant.review(body)}
        except (RuntimeError, KeyError) as e:
            raise HTTPException(400, str(e))


@app.get("/api/quant/account")
async def quant_account():
    return await asyncio.to_thread(quant.account)


@app.post("/api/quant/order")
async def quant_order(body: dict):
    try:
        o = await asyncio.to_thread(quant.order, str(body.get("symbol", "")), str(body.get("side", "")), float(body.get("qty") or 0))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"order": o, "account": await asyncio.to_thread(quant.account)}


@app.get("/api/quant/quote")
async def quant_quote(symbol: str):
    try:
        return await asyncio.to_thread(lambda: quant.quote(quant.resolve(symbol)))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/quant/reset")
async def quant_reset():
    return await asyncio.to_thread(quant.reset)


@app.get("/api/books")
async def books_view():
    return await asyncio.to_thread(books.view)


def _bg(fn, *args) -> None:
    """Fire-and-forget a blocking lookup (book covers) without holding up the response."""
    asyncio.get_running_loop().run_in_executor(None, fn, *args)


@app.post("/api/books/{action}")
async def books_action(action: str, body: dict):
    try:
        if action == "add":
            b = books.add(str(body.get("title", "")), str(body.get("author", "")), str(body.get("status", "unread")),
                          str(body.get("note", "")), [str(t) for t in body.get("tags") or []])
            _bg(books.enrich, b["id"])
        elif action == "bulk":
            for b in books.add_many(str(body.get("text", "")), str(body.get("status", "unread"))):
                _bg(books.enrich, b["id"])
        elif action == "update":
            books.update(str(body.get("id")), dict(body.get("fields") or {}))
        elif action == "remove":
            books.remove(str(body.get("id")))
        elif action == "lookup":
            await asyncio.to_thread(books.enrich, str(body.get("id")))
        elif action == "recommend":
            if run_lock.locked():
                raise ValueError("已有任務在執行中，請等它完成")
            async with run_lock:
                try:
                    await books.recommend()
                except RuntimeError as e:
                    raise ValueError(str(e))
            _bg(books.rec_covers)
        elif action == "rec":
            books.rec_action(str(body.get("id")), str(body.get("action")))
        else:
            raise HTTPException(404, "未知的動作")
    except ValueError as e:
        raise HTTPException(400, str(e))
    return await asyncio.to_thread(books.view)


@app.get("/api/chess")
async def chess_view():
    return await asyncio.to_thread(chess_arena.view)


@app.get("/api/chess/game/{gid}")
async def chess_game(gid: str):
    try:
        return chess_arena.game(gid)
    except ValueError as e:
        raise HTTPException(404, str(e))


@app.post("/api/chess/review")
async def chess_review(body: dict):
    try:
        return chess_arena.save_review(str(body.get("id")), dict(body.get("summary") or {}))
    except ValueError as e:
        raise HTTPException(404, str(e))


@app.post("/api/chess/record")
async def chess_record(body: dict):
    try:
        r = chess_arena.record(str(body.get("rank")), str(body.get("color")), str(body.get("result")),
                               str(body.get("reason", "")), [str(m) for m in body.get("moves") or []], str(body.get("pgn", "")))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {**r, "view": await asyncio.to_thread(chess_arena.view)}


@app.get("/api/world")
async def world_view():
    return await asyncio.to_thread(_world)


@app.post("/api/world/{action}")
async def world_action(action: str, body: dict):
    try:
        if action == "allocate":
            v = await asyncio.to_thread(levelup.view)
            game.allocate(str(body.get("stat")), v["spare_points"])
        elif action == "job":
            v = await asyncio.to_thread(levelup.view)
            game.choose_job(str(body.get("id")), v["level"], v["best_streak"])
        elif action == "buy":
            v = await asyncio.to_thread(levelup.view)
            game.buy(str(body.get("id")), v["gold"])
        elif action == "use":
            game.use_item(str(body.get("id")))
        elif action == "rewards":
            game.set_rewards(list(body.get("rewards") or []))
        elif action == "gate":
            game.open_gate(body.get("tid"), body.get("custom"))
        elif action == "abandon":
            game.abandon_gate(str(body.get("id")))
        elif action == "place":
            if run_lock.locked():
                raise ValueError("已有任務在執行中，請等它完成")
            async with run_lock:
                try:
                    await game.add_place(str(body.get("text", "")))
                except RuntimeError as e:
                    raise ValueError(str(e))
        elif action == "place_done":
            game.complete_place(str(body.get("id")))
        elif action == "place_cancel":
            game.cancel_place(str(body.get("id")))
        else:
            raise HTTPException(404, "未知的動作")
    except ValueError as e:
        raise HTTPException(400, str(e))
    return await asyncio.to_thread(_world)


@app.get("/api/log")
async def log_today():
    return await asyncio.to_thread(levelup.today_logs)


@app.post("/api/log")
async def log_add(body: dict):
    try:
        r = await asyncio.to_thread(levelup.add_log, str(body.get("kind", "")), str(body.get("text", "")))
    except ValueError as e:
        raise HTTPException(400, str(e))
    _commit_pending(f"手動記錄 {datetime.now():%Y-%m-%d %H:%M}（{body.get('kind')}）")  # the user's own line: counts as theirs
    return r


@app.get("/api/remote")
async def remote_status():
    return remote.status()


@app.post("/api/remote/reset")
async def remote_reset():
    remote.reset()
    return remote.status()


@app.post("/api/levelup/daily")
async def levelup_daily():
    """Open today's daily note for logging: adds a 「- 運動：」 line if there isn't one."""
    return {"path": await asyncio.to_thread(levelup.ensure_daily_log)}


# ---------- 影子 SHADOW ----------

@app.get("/api/shadow")
async def shadow_view():
    return await asyncio.to_thread(shadow.view)


@app.post("/api/shadow/rename")
async def shadow_rename(body: dict):
    try:
        return shadow.rename(str(body.get("id", "")), str(body.get("name", "")))
    except ValueError as e:
        raise HTTPException(400, str(e))


# ---------- 體質 ----------

@app.get("/api/vit")
async def vit_view():
    return await asyncio.to_thread(vit.view)


@app.post("/api/vit/profile")
async def vit_profile(body: dict):
    return vit.save_profile(body)


@app.post("/api/vit/log")
async def vit_log():
    """Open today's note for logging: adds 運動／飲食／體重／睡眠 lines that aren't there yet."""
    return {"path": await asyncio.to_thread(vit.ensure_log_lines)}


@app.post("/api/vit/food")
async def vit_food():
    """Estimate today's food lines with AI (cached per line)."""
    if run_lock.locked():
        raise HTTPException(409, "已有任務在執行中，請等它完成")
    async with run_lock:
        lines = [f["line"] for f in (await asyncio.to_thread(vit.view))["food"]]
        try:
            await vit.estimate_food(lines)
        except (RuntimeError, ValueError) as e:
            raise HTTPException(502, str(e)[:300])
    return await asyncio.to_thread(vit.view)


@app.get("/api/roadmap")
async def roadmap_get():
    return {**roadmap.load(), "suggest_prompt": roadmap.suggest_prompt()}


@app.post("/api/roadmap/toggle")
async def roadmap_toggle(body: dict):
    try:
        data = roadmap.toggle(int(body.get("line")), str(body.get("raw")))
        for g in data["groups"]:
            for it in g["items"]:
                if it["done"] and it["line"] == int(body.get("line")):
                    levelup.award("roadmap_done", it["title"], it["title"])
        return {**data, "suggest_prompt": roadmap.suggest_prompt()}
    except (ValueError, TypeError) as e:
        raise HTTPException(409, str(e))


@app.post("/api/newsletters/status")
async def newsletters_status(body: dict):
    try:
        return newsletters.set_status(str(body.get("email", "")), str(body.get("status", "")))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.websocket("/ws/newsletters/scan")
async def ws_newsletters_scan(ws: WebSocket):
    """Find newsletters in Gmail and group them by sender (read-only)."""
    await ws.accept()
    _keep_reading(ws)
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        await ws.close()
        return
    async with run_lock:
        stop_requested.clear()
        run_id = uuid.uuid4().hex[:12]

        async def heartbeat():
            while True:
                await asyncio.sleep(10)
                await _safe_send(ws, {"type": "heartbeat"})

        beat = asyncio.create_task(heartbeat())
        text, error = "", None
        try:
            async for ui in agents.run_agent("claude", newsletters.scan_prompt(), model="sonnet", readonly=True,
                                             google=True, on_spawn=_track(run_id)):
                if ui["type"] == "_finished":
                    text, error = ui["text"] or text, ui["error"]
                elif ui["type"] == "tool":
                    await _safe_send(ws, ui)
        finally:
            beat.cancel()
            active.pop(run_id, None)
        try:
            if not text:
                raise RuntimeError(error or "沒有回傳結果")
            d = newsletters.merge(research.parse_json(text), 30)
            await _safe_send(ws, {"type": "done", "sources": len(d["sources"])})
        except (RuntimeError, ValueError, json.JSONDecodeError) as e:
            if not stop_requested.is_set():
                await _safe_send(ws, {"type": "error", "message": str(e)[:600]})
    try:
        await ws.close()
    except Exception:
        pass


# ---------- 新增文件: research workbench ----------

@app.get("/api/frameworks")
async def list_frameworks():
    return [{"id": f["id"], "label": f["label"], "hint": f["hint"], "sections": [s["title"] for s in f["sections"]]}
            for f in research.FRAMEWORKS]


@app.get("/api/folders")
async def list_folders():
    return sorted(p.name for p in VAULT.iterdir()
                  if p.is_dir() and not p.name.startswith((".", "_")))


@app.get("/api/research")
async def list_research():
    return [{"id": r["id"], "topic": r["topic"], "framework": r["framework"]["label"], "status": r["status"],
             "updated": r.get("updated") or r["created"], "note": r.get("note"),
             "items": sum(len(s["items"]) for s in r["sections"])} for r in research.load_all()]


@app.get("/api/research/{rid}")
async def get_research(rid: str):
    r = research.get(rid)
    if not r:
        raise HTTPException(404, "找不到這份文件")
    return {**r, "related_notes": research.related(r)}


@app.post("/api/research")
async def create_research(body: dict):
    try:
        return research.create(body.get("topic", ""), body.get("framework", "overview"), body.get("focus", ""),
                               body.get("custom_sections"))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.put("/api/research/{rid}/draft")
async def save_research_draft(rid: str, body: dict):
    r = research.get(rid)
    if not r:
        raise HTTPException(404, "找不到這份文件")
    r["draft"] = str(body.get("draft", r["draft"]))
    r["used"] = [str(x) for x in body.get("used", r.get("used", []))]
    research.save(r)
    return {"ok": True, "updated": r["updated"]}


@app.post("/api/research/{rid}/save")
async def save_research_note(rid: str, body: dict):
    r = research.get(rid)
    if not r:
        raise HTTPException(404, "找不到這份文件")
    if run_lock.locked():
        raise HTTPException(409, "任務執行中，請稍後再存")
    title = (body.get("title") or r["topic"]).strip()
    try:
        path = research.save_note(r, title, body.get("folder") or "00-Inbox",
                                  [t for t in body.get("tags") or [] if str(t).strip()],
                                  bool(body.get("with_sources", True)), bool(body.get("with_related", True)))
    except RuntimeError as e:
        raise HTTPException(400, str(e))
    _commit_pending(f"新增文件：{title}")
    r["note"], r["status"] = path, "saved"
    research.save(r)
    return {"path": path}


@app.websocket("/ws/research")
async def ws_research(ws: WebSocket):
    """Gather material for a research session (all sections, or more for one section)."""
    await ws.accept()
    try:
        req = await ws.receive_json()
    except WebSocketDisconnect:
        return
    _keep_reading(ws)
    r = research.get(req.get("id", ""))
    if not r:
        await _safe_send(ws, {"type": "error", "message": "找不到這份文件"})
        return
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        return
    section = req.get("section")
    async with run_lock:
        stop_requested.clear()
        run_id = uuid.uuid4().hex[:12]
        agent = await asyncio.to_thread(research.pick_agent, req.get("agent"))
        r["agent"], r["status"], r["error"] = agent, "researching", None
        research.save(r)
        await _safe_send(ws, {"type": "started", "agent": agent, "section": section})

        async def heartbeat():
            while True:
                await asyncio.sleep(10)
                await _safe_send(ws, {"type": "heartbeat"})

        beat = asyncio.create_task(heartbeat())
        prompt = research.more_prompt(r, section) if section else research.full_prompt(r)
        text, error = "", None
        try:
            async for ui in agents.run_agent(agent, prompt, readonly=True, on_spawn=_track(run_id)):
                if ui["type"] == "_finished":
                    text, error = ui["text"] or text, ui["error"]
                elif ui["type"] == "tool":
                    await _safe_send(ws, ui)
        finally:
            beat.cancel()
            active.pop(run_id, None)
        r = research.get(r["id"]) or r  # pick up draft edits made while researching
        try:
            if stop_requested.is_set():
                raise RuntimeError("已停止")
            if not text:
                raise RuntimeError(error or "AI 沒有回傳結果")
            research.merge(r, research.parse(text))
            r["status"] = "ready"
        except (RuntimeError, ValueError, json.JSONDecodeError) as e:
            # Keep earlier material usable when only a "再找一些" round fails.
            has_items = any(s["items"] for s in r["sections"])
            r["status"], r["error"] = ("ready" if has_items else "error"), str(e)[:600]
        research.save(r)
        await _safe_send(ws, {"type": "done", "research": r})
    try:
        await ws.close()
    except Exception:
        pass


# ---------- NotebookLM studio ----------

@app.get("/api/notebooklm")
async def notebooklm_status():
    s = await asyncio.to_thread(nlm.status)
    return {"ok": s["ok"], "message": s["message"],
            "kinds": {k: v["label"] for k, v in nlm.KINDS.items()}}


@app.get("/api/notebooklm/jobs")
async def notebooklm_jobs():
    return nlm.jobs_with_liveness()


@app.post("/api/notebooklm/jobs")
async def notebooklm_start(body: dict):
    async def committed(job: dict):
        if job["status"] == "done" and not run_lock.locked():
            _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (NotebookLM {nlm.KINDS[job['kind']]['label']})")
    try:
        return nlm.start(body.get("title", ""), body.get("notes") or [], body.get("kind", "audio"),
                         body.get("instructions", ""), on_done=committed)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ---------- round-table discussions ----------

@app.websocket("/ws/discuss")
async def ws_discuss(ws: WebSocket):
    await ws.accept()
    try:
        req = await ws.receive_json()
    except WebSocketDisconnect:
        return
    _keep_reading(ws)
    if run_lock.locked():
        await _safe_send(ws, {"type": "error", "message": "已有任務在執行中，請等它完成或先停止"})
        return

    if req.get("discussion_id"):
        d = discuss.get(req["discussion_id"])
        if not d:
            await _safe_send(ws, {"type": "error", "message": "找不到這場討論"})
            return
    else:
        topic = (req.get("topic") or "").strip()
        participants = [p for p in req.get("participants") or ["claude", "gemini"] if p in agents.AGENTS]
        if not topic or not participants:
            await _safe_send(ws, {"type": "error", "message": "請輸入討論主題並至少選一位參與者"})
            return
        d = discuss.create(topic, participants, bool(req.get("use_vault", True)))

    rounds = max(1, min(4, int(req.get("rounds") or 2)))
    async with run_lock:
        stop_requested.clear()
        if (msg := (req.get("user_message") or "").strip()):
            d["messages"].append({"speaker": "user", "text": msg, "round": d["round"]})
            discuss.save(d)
        await _safe_send(ws, {"type": "discussion", "discussion": d})

        async def speak(speaker: str, agent: str, prompt: str) -> bool:
            run_id = uuid.uuid4().hex[:12]
            await _safe_send(ws, {"type": "speaker_start", "speaker": speaker, "round": d["round"]})
            text, error = "", None
            async for ui in agents.run_agent(agent, prompt, readonly=True, on_spawn=_track(run_id)):
                if ui["type"] == "_finished":
                    text = ui["text"] or text
                    error = None if stop_requested.is_set() else ui["error"]
                elif ui["type"] == "delta":
                    text += ui["text"]
                    await _safe_send(ws, ui)
                elif ui["type"] in ("tool", "tool_result", "message_start"):
                    await _safe_send(ws, ui)
            active.pop(run_id, None)
            if stop_requested.is_set():
                await _safe_send(ws, {"type": "speaker_end", "speaker": speaker, "text": text, "status": "stopped"})
                return False
            entry = {"speaker": speaker, "text": text.strip() or "（沒有發言）", "round": d["round"]}
            if error:
                entry["error"] = error
            if speaker == "moderator":
                d["summary"] = entry["text"]
            else:
                d["messages"].append(entry)
            discuss.save(d)
            await _safe_send(ws, {"type": "speaker_end", **entry, "status": "error" if error else "done"})
            return True

        ok = True
        for _ in range(rounds):
            d["round"] += 1
            await _safe_send(ws, {"type": "round", "round": d["round"]})
            for p in d["participants"]:
                if not (ok := await speak(p, p, discuss.turn_prompt(d, p))):
                    break
            if not ok:
                break
        if ok:
            moderator = "claude" if agents.is_installed("claude") else d["participants"][0]
            await speak("moderator", moderator, discuss.summary_prompt(d))
        await _safe_send(ws, {"type": "done", "discussion": discuss.get(d["id"])})
    try:
        await ws.close()
    except Exception:
        pass


@app.get("/api/discussions")
async def list_discussions():
    return [{"id": d["id"], "topic": d["topic"], "participants": d["participants"],
             "updated": d.get("updated") or d["created"], "rounds": d["round"],
             "messages": len(d["messages"]), "note": d.get("note")} for d in discuss.load_all()]


@app.get("/api/discussions/{discussion_id}")
async def get_discussion(discussion_id: str):
    d = discuss.get(discussion_id)
    if not d:
        raise HTTPException(404, "找不到這場討論")
    return d


@app.post("/api/discussions/{discussion_id}/save")
async def save_discussion(discussion_id: str):
    """Write the discussion (summary + transcript) into the vault as a note."""
    d = discuss.get(discussion_id)
    if not d:
        raise HTTPException(404, "找不到這場討論")
    if run_lock.locked():
        raise HTTPException(409, "任務執行中，請稍後再存")
    path = discuss.note_path(d["topic"])
    if (VAULT / path).exists():
        path = path[:-3] + f" {datetime.now():%m%d-%H%M}.md"
    vault.create_note(path, discuss.note_markdown(d), tags=["討論"], note_type="discussion")
    _commit_pending(f"agent: {datetime.now():%Y-%m-%d %H:%M} (討論筆記)")
    d["note"] = path
    discuss.save(d)
    return {"path": path}


# ---------- vault overview ----------

@app.get("/api/stats")
async def stats():
    notes = vault._all_notes()
    idx = vault._name_index(notes)
    folders: dict[str, int] = {}
    tags: dict[str, int] = {}
    linked, has_out, broken, no_fm = set(), set(), 0, 0
    recent = []
    for p in notes:
        rel = vault._rel(p)
        top = rel.split("/")[0] if "/" in rel else "(根目錄)"
        folders[top] = folders.get(top, 0) + 1
        text = vault._read(p)
        post = frontmatter.loads(text)
        fm_tags = post.metadata.get("tags") or []
        if isinstance(fm_tags, str):
            fm_tags = [fm_tags]
        for tag in set(map(str, fm_tags)) | set(vault.TAG.findall(post.content)):
            tags[tag] = tags.get(tag, 0) + 1
        recent.append((p.stat().st_mtime, rel))
        if vault._is_system(p):
            continue
        if not text.startswith("---"):
            no_fm += 1
        for link in vault._links(text):
            target = vault._resolve(link, idx)
            if target:
                linked.add(target)
                has_out.add(p)
            else:
                broken += 1
    # AI source summaries stand alone by design (they get linked when folded into the Wiki); not a problem.
    orphans = sum(1 for p in notes if p not in linked and p not in has_out and not vault._is_system(p)
                  and not vault._rel(p).startswith("AI/來源摘要/"))
    recent.sort(reverse=True)
    return {
        "total": len(notes),
        "folders": sorted(folders.items(), key=lambda x: -x[1]),
        "tags": sorted(tags.items(), key=lambda x: -x[1])[:30],
        "health": {"orphans": orphans, "broken_links": broken, "missing_frontmatter": no_fm},
        "recent": [{"path": r, "mtime": datetime.fromtimestamp(m).strftime("%m-%d %H:%M")} for m, r in recent[:10]],
    }


def _graph_folder(rel: str) -> str:
    parts = rel.split("/")
    if len(parts) == 1:
        return "(根目錄)"
    if parts[0] == "AI" and len(parts) > 2:
        return f"AI/{parts[2]}" if parts[1] == "來源摘要" and len(parts) > 3 else f"AI/{parts[1]}"
    return parts[0]


@app.get("/api/graph")
async def graph():
    """Notes as nodes and [[links]] as edges. Unresolved links become 'ghost' nodes."""
    notes = vault._all_notes()
    idx = vault._name_index(notes)
    nodes: dict[str, dict] = {}
    edges: set[tuple[str, str]] = set()
    for p in notes:
        rel = vault._rel(p)
        post = frontmatter.loads(vault._read(p))
        fm_tags = post.metadata.get("tags") or []
        nodes[rel] = {
            "id": rel, "title": p.stem,
            "folder": _graph_folder(rel),
            "tags": [str(t) for t in (fm_tags if isinstance(fm_tags, list) else [fm_tags])],
            "system": vault._is_system(p), "ghost": False,
        }
    for p in notes:
        src = vault._rel(p)
        src_system = nodes[src]["system"]
        for link in vault._links(vault._read(p)):
            target = vault._resolve(link, idx)
            if target:
                dst = vault._rel(target)
            else:
                # A ghost only referenced by system files (e.g. CLAUDE.md examples) is hidden with them.
                dst = f"ghost:{link}"
                ghost = nodes.setdefault(dst, {"id": dst, "title": link, "folder": "", "tags": [],
                                               "system": True, "ghost": True})
                ghost["system"] = ghost["system"] and src_system
            if dst != src:
                edges.add((src, dst))
    return {"nodes": list(nodes.values()), "links": [{"source": s, "target": t} for s, t in sorted(edges)]}


# ---------- git history / review ----------

def _git(*args: str, check: bool = True) -> str:
    res = subprocess.run(["git", "-C", str(VAULT), "-c", "core.quotepath=false", *args],
                         capture_output=True, encoding="utf-8", errors="replace")
    if check and res.returncode != 0:
        raise HTTPException(400, res.stderr.strip() or res.stdout.strip())
    return res.stdout


def _head() -> str | None:
    res = subprocess.run(["git", "-C", str(VAULT), "rev-parse", "HEAD"], capture_output=True, text=True)
    return res.stdout.strip() if res.returncode == 0 else None


def _commit_pending(message: str) -> None:
    if not _git("status", "--porcelain", check=False).strip():
        return
    _git("add", "-A", check=False)
    _git("commit", "-q", "-m", message, check=False)


def _changes_since(base: str | None) -> dict | None:
    """Files changed by commits made after `base`, plus the range needed to revert them."""
    head = _head()
    if not base or not head or head == base:
        return None
    files = []
    for line in _git("diff", "--name-status", base, head, check=False).splitlines():
        status, _, path = line.partition("\t")
        if path:
            files.append({"status": status[:1], "path": path.split("\t")[-1]})
    count = int(_git("rev-list", "--count", f"{base}..{head}", check=False).strip() or 0)
    return {"base": base, "head": head, "commits": count, "files": files}


def _parse_log(out: str) -> list[dict]:
    commits = []
    for chunk in out.split("\x1e"):
        chunk = chunk.strip("\n")
        if not chunk:
            continue
        head, _, numstat = chunk.partition("\x1d")
        parts = head.split("\x1f")
        if len(parts) < 4:
            continue
        files, adds, dels = [], 0, 0
        for line in numstat.strip().splitlines():
            cols = line.split("\t")
            if len(cols) == 3:
                a, d = (int(x) if x.isdigit() else 0 for x in cols[:2])
                adds, dels = adds + a, dels + d
                files.append(cols[2])
        commits.append({"sha": parts[0], "short": parts[1], "subject": parts[2], "date": parts[3],
                        "files": files, "additions": adds, "deletions": dels})
    return commits


@app.get("/api/history")
async def history(limit: int = 60):
    out = _git("log", f"-n{limit}", "--numstat", "--date=format:%Y-%m-%d %H:%M",
               "--format=%x1e%H%x1f%h%x1f%s%x1f%ad%x1d", check=False)
    return _parse_log(out)


@app.get("/api/commit/{sha}")
async def commit_detail(sha: str):
    if not all(c in "0123456789abcdef" for c in sha):
        raise HTTPException(400, "bad sha")
    diff = _git("show", sha, "--format=", "--no-color", "--patch")
    if len(diff) > 300_000:
        diff = diff[:300_000] + "\n… (diff 太長已截斷)"
    return {"sha": sha, "diff": diff}


@app.post("/api/revert/{sha}")
async def revert(sha: str, base: str | None = None):
    """Revert one commit, or every commit in base..sha when `base` is given."""
    for value in (sha, base or ""):
        if not all(c in "0123456789abcdef" for c in value):
            raise HTTPException(400, "bad sha")
    if run_lock.locked():
        raise HTTPException(409, "任務執行中，請稍後再還原")
    target = f"{base}..{sha}" if base else sha
    res = subprocess.run(["git", "-C", str(VAULT), "revert", "--no-edit", target],
                         capture_output=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        _git("revert", "--abort", check=False)
        raise HTTPException(400, "無法自動還原（可能和之後的修改衝突）：\n" + res.stderr.strip())
    return {"ok": True}


@app.get("/api/status")
async def status():
    return {"running": run_lock.locked(), "vault": str(VAULT), "vault_name": VAULT.name}


# Serve the built React app (web/dist); fall back to index.html for client-side routes.
@app.get("/{path:path}")
async def spa(path: str):
    target = (WEB_DIST / path).resolve()
    if path and WEB_DIST in target.parents and target.is_file():
        return FileResponse(target)
    index = WEB_DIST / "index.html"
    if not index.exists():
        raise HTTPException(503, "前端尚未建置：請在 web/ 執行 npm run build")
    return FileResponse(index)
