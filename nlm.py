"""NotebookLM studio: turn vault notes into a podcast, study guide, mind map or slide deck.

Drives the unofficial `notebooklm` CLI (notebooklm-py). Jobs run in the background
(generation takes minutes), report their progress, and land back in the vault as a note
that embeds the downloaded file and links its source notes.
"""

import asyncio
import json
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from datetime import datetime
from pathlib import Path

import server as vault

ROOT = Path(__file__).parent
JOBS_FILE = ROOT / "data" / "nlm_jobs.json"
NLM = shutil.which("notebooklm") or str(ROOT / ".venv" / "Scripts" / "notebooklm.exe")
ATTACH_DIR = "_attachments/notebooklm"
NOTE_DIR = "AI/NotebookLM"

KINDS = {
    "audio": {"label": "Podcast", "generate": ["audio"], "download": "audio", "ext": "mp3", "timeout": 1800},
    # Checked against `notebooklm generate <type> --help` (v0.8.5). Instructions go positionally by default;
    # reports take --append (a positional description would switch them to a custom format) and the mind map
    # takes --instructions. Mind-map has no --retry, flashcards has no --language.
    "study-guide": {"label": "學習指南", "generate": ["report", "--format", "study-guide"], "download": "report",
                    "ext": "md", "timeout": 1200, "instr": "--append"},
    "briefing": {"label": "重點簡報文件", "generate": ["report", "--format", "briefing-doc"], "download": "report",
                 "ext": "md", "timeout": 1200, "instr": "--append"},
    "mind-map": {"label": "心智圖", "generate": ["mind-map"], "download": "mind-map", "ext": "json", "timeout": 300,
                 "retry": False, "instr": "--instructions"},
    "slides": {"label": "簡報", "generate": ["slide-deck"], "download": "slide-deck", "ext": "pdf", "timeout": 2400},
    "flashcards": {"label": "記憶卡", "generate": ["flashcards"], "download": "flashcards", "ext": "md",
                   "timeout": 1200, "download_args": ["--format", "markdown"], "language": False},
}

_status_cache: dict = {"at": 0.0, "ok": False, "message": None}
_tasks: set[asyncio.Task] = set()
running: set[str] = set()  # job ids alive in this server process


# ---------- persistence ----------

def load_jobs() -> list[dict]:
    try:
        return json.loads(JOBS_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def _save(job: dict) -> None:
    jobs = [j for j in load_jobs() if j["id"] != job["id"]]
    job["updated"] = datetime.now().isoformat(timespec="seconds")
    JOBS_FILE.parent.mkdir(exist_ok=True)
    JOBS_FILE.write_text(json.dumps([job, *jobs][:100], ensure_ascii=False, indent=1), encoding="utf-8")


# ---------- CLI helpers ----------

def _run(*args: str, timeout: int = 300) -> tuple[int, str, str]:
    res = subprocess.run([NLM, *args], capture_output=True, encoding="utf-8", errors="replace", timeout=timeout,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                         env={**__import__("os").environ, "PYTHONIOENCODING": "utf-8", "NO_COLOR": "1"})
    return res.returncode, res.stdout, res.stderr


def _json(stdout: str) -> dict:
    m = re.search(r"\{.*\}", stdout, re.S)
    try:
        return json.loads(m.group(0)) if m else {}
    except json.JSONDecodeError:
        return {}


def _find(data, *keys: str) -> str | None:
    """First value for any of `keys`, searching nested dicts/lists (CLI JSON shapes vary by version)."""
    if isinstance(data, dict):
        for k in keys:
            if isinstance(data.get(k), str) and data[k]:
                return data[k]
        for v in data.values():
            if (found := _find(v, *keys)):
                return found
    elif isinstance(data, list):
        for v in data:
            if (found := _find(v, *keys)):
                return found
    return None


def _check(code: int, out: str, err: str, what: str) -> dict:
    data = _json(out)
    if code != 0 or data.get("error"):
        msg = data.get("message") or err.strip()[-600:] or out.strip()[-600:] or f"exit {code}"
        if "auth" in msg.lower() or data.get("code") == "AUTH_ERROR":
            msg = ("NotebookLM 登入已過期，請在 vault-agent 資料夾執行：uv run notebooklm login --browser msedge --fresh，"
                   "登入後等 NotebookLM 首頁完全載入再關閉視窗")
        raise RuntimeError(f"{what}失敗：{msg}")
    return data


def status(max_age: float = 60.0) -> dict:
    if time.time() - _status_cache["at"] < max_age:
        return _status_cache
    _status_cache["at"] = time.time()
    try:
        code, out, err = _run("list", "--json", timeout=60)
        data = _json(out)
        if code == 0 and not data.get("error"):
            _status_cache.update(ok=True, message=None)
        else:
            _status_cache.update(ok=False, message="NotebookLM 尚未登入或登入已過期")
    except (OSError, subprocess.TimeoutExpired) as e:
        _status_cache.update(ok=False, message=f"無法執行 notebooklm：{e}")
    return _status_cache


# ---------- rendering results back into the vault ----------

def _mindmap_markdown(node, depth: int = 0) -> list[str]:
    if isinstance(node, list):
        return [line for n in node for line in _mindmap_markdown(n, depth)]
    if not isinstance(node, dict):
        return []
    title = node.get("name") or node.get("title") or node.get("label") or node.get("text")
    lines = [f"{'  ' * depth}- {title}"] if title else []
    for key in ("children", "nodes", "subtopics", "items"):
        if isinstance(node.get(key), list):
            lines += _mindmap_markdown(node[key], depth + (1 if title else 0))
    return lines


def _result_body(kind: str, file_rel: str) -> str:
    path = vault.VAULT / file_rel
    if kind == "audio":
        return f"![[{Path(file_rel).name}]]"
    if kind == "slides":
        return f"![[{Path(file_rel).name}]]"
    if kind == "mind-map":
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            lines = _mindmap_markdown(data)
            return "\n".join(lines) if lines else f"[[{Path(file_rel).name}]]"
        except (OSError, json.JSONDecodeError):
            return f"[[{Path(file_rel).name}]]"
    # study guide / briefing / flashcards come back as Markdown: inline them.
    try:
        return path.read_text(encoding="utf-8").strip()
    except OSError:
        return f"[[{Path(file_rel).name}]]"


def _slug(text: str) -> str:
    return re.sub(r'[\\/:*?"<>|#\[\]^]', " ", text).strip()[:60] or "未命名"


# ---------- the job ----------

async def _step(job: dict, status_: str, message: str) -> None:
    job["status"] = status_
    job.setdefault("log", []).append({"at": datetime.now().strftime("%H:%M:%S"), "text": message})
    _save(job)


async def _run_job(job: dict, on_done=None) -> None:
    kind = KINDS[job["kind"]]
    try:
        tmp = Path(tempfile.mkdtemp(prefix="vault-nlm-"))
        await _step(job, "creating", "建立 NotebookLM 筆記本")
        data = _check(*await asyncio.to_thread(_run, "create", f"Vault · {job['title']}", "--json"), "建立筆記本")
        nb = _find(data, "id", "notebook_id")
        if not nb:
            raise RuntimeError(f"建立筆記本後拿不到 ID：{json.dumps(data, ensure_ascii=False)[:300]}")
        job["notebook_id"] = nb
        job["notebook_url"] = f"https://notebooklm.google.com/notebook/{nb}"

        sources = []
        for i, rel in enumerate(job["notes"], 1):
            await _step(job, "uploading", f"上傳來源 {i}/{len(job['notes'])}：{Path(rel).stem}")
            src_file = tmp / f"{_slug(Path(rel).stem)}.md"
            src_file.write_text(vault._read(vault.VAULT / rel), encoding="utf-8")
            res = _check(*await asyncio.to_thread(_run, "source", "add", str(src_file), "--notebook", nb, "--json"),
                         f"上傳「{Path(rel).stem}」")
            if (sid := _find(res, "source_id", "id")):
                sources.append(sid)
        await _step(job, "processing", "等待 NotebookLM 讀完來源")
        for sid in sources:
            await asyncio.to_thread(_run, "source", "wait", sid, "-n", nb, "--timeout", "600", timeout=700)

        await _step(job, "generating", f"生成{kind['label']}（可能需要數分鐘）")
        gen = [*kind["generate"]]
        # --language alone is not always honoured (the mind map ignored it), so say it in words too.
        instructions = "請全部使用繁體中文（台灣用語），包含所有標題與名稱。" + (job.get("instructions") or "")
        gen += [kind["instr"], instructions] if kind.get("instr") else [instructions]
        gen += ["-n", nb, "--json"]
        if kind.get("language", True):
            gen += ["--language", "zh_Hant"]
        if kind.get("retry", True):
            gen += ["--retry", "2"]
        res = _check(*await asyncio.to_thread(_run, "generate", *gen, timeout=600), f"生成{kind['label']}")
        artifact = _find(res, "artifact_id", "task_id", "id")
        if artifact and job["kind"] != "mind-map":
            await _step(job, "generating", f"{kind['label']}生成中，完成後會自動下載")
            code, out, err = await asyncio.to_thread(_run, "artifact", "wait", artifact, "-n", nb,
                                                     "--timeout", str(kind["timeout"]), timeout=kind["timeout"] + 120)
            if code == 2:
                raise RuntimeError("等待逾時，可稍後到 NotebookLM 網頁查看")
            _check(code, out, err, f"等待{kind['label']}")

        await _step(job, "downloading", "下載結果到知識庫")
        stamp = datetime.now().strftime("%Y%m%d-%H%M")
        file_rel = f"{ATTACH_DIR}/{_slug(job['title'])} - {kind['label']} {stamp}.{kind['ext']}"
        (vault.VAULT / file_rel).parent.mkdir(parents=True, exist_ok=True)
        dl = ["download", kind["download"], str(vault.VAULT / file_rel), "-n", nb, *kind.get("download_args", [])]
        if artifact and job["kind"] != "mind-map":
            dl += ["-a", artifact]
        _check(*await asyncio.to_thread(_run, *dl, timeout=600), "下載")

        note_rel = f"{NOTE_DIR}/{_slug(job['title'])} - {kind['label']} {stamp}.md"
        links = "\n".join(f"- [[{Path(r).stem}]]" for r in job["notes"])
        body = (f"# {job['title']}（{kind['label']}）\n\n{_result_body(job['kind'], file_rel)}\n\n"
                f"## 來源筆記\n{links}\n\n[在 NotebookLM 開啟]({job['notebook_url']})\n")
        vault.create_note(note_rel, body, tags=["notebooklm"], note_type="notebooklm")
        if kind["ext"] == "md":
            # Text results were inlined into the note; the raw download would just be a duplicate "note".
            (vault.VAULT / file_rel).unlink(missing_ok=True)
            file_rel = None
        job.update(note=note_rel, file=file_rel)
        await _step(job, "done", "完成")
    except Exception as e:  # noqa: BLE001 — every failure is reported on the job
        job["error"] = str(e)
        await _step(job, "error", str(e)[:300])
    finally:
        running.discard(job["id"])
        if on_done:
            await on_done(job)


def jobs_with_liveness() -> list[dict]:
    """Jobs that were mid-flight when the server stopped can never finish; say so."""
    out = []
    for j in load_jobs():
        if j["status"] not in ("done", "error") and j["id"] not in running:
            j = {**j, "status": "error", "error": "伺服器重新啟動，這個工作被中斷了，請重新開始。"}
        out.append(j)
    return out


def start(title: str, notes: list[str], kind: str, instructions: str = "", on_done=None) -> dict:
    if kind not in KINDS:
        raise ValueError("unknown kind")
    notes = [n for n in notes if (vault.VAULT / n).is_file()]
    if not notes:
        raise ValueError("請至少選一篇筆記")
    job = {"id": uuid.uuid4().hex[:10], "title": title.strip() or Path(notes[0]).stem, "kind": kind,
           "notes": notes, "instructions": instructions.strip(), "status": "queued",
           "created": datetime.now().isoformat(timespec="seconds"), "log": []}
    _save(job)
    running.add(job["id"])
    task = asyncio.get_running_loop().create_task(_run_job(job, on_done))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return job
