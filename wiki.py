"""Wiki: Karpathy's "LLM Wiki" pattern on top of the vault.

Three layers: raw sources (notes the user kept: 硬知識, 日更, 電子報, their own notes — read, never
edited), the wiki (Wiki/, written and maintained by the AI), and the schema (the "Wiki" section of
the vault's CLAUDE.md). Three operations: ingest (fold one source into the wiki, one at a time, the
user presses the button), query (answer from the wiki with citations; good answers are filed back),
lint (health check). Plus a learning queue: concepts the user hasn't marked as known, ranked by how
often their sources rely on them.
"""

import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path

import agents
import research
import server as vault

WIKI = "AI/Wiki"
SKILLS = "AI/Skills"
INDEX = f"{WIKI}/index.md"
LOG = f"{WIKI}/log.md"
SECTIONS = {"主題": "主題", "概念": "概念", "人物與組織": "人物與組織", "筆記": "筆記"}  # folder → index section
DATA = Path(__file__).parent / "data"
STATE_FILE = DATA / "wiki.json"
LINT_FILE = DATA / "wiki_lint.json"
SKIP_DIRS = (".obsidian", ".git", ".trash", "_agent", "Daily", "40-Archive", "Templates", "_templates")
LINK = re.compile(r"\[\[([^\]|#]+)")

INDEX_SEED = """# Wiki 總目錄

> 由 AI 維護的知識 wiki（Karpathy 的 LLM Wiki 做法）。原始來源只讀不改；這裡的頁面由 AI 撰寫、隨每篇新來源更新。
> 回答問題時先讀這一頁，找到相關頁面再深入。

## 主題

## 概念

## 人物與組織

## 筆記
"""

LOG_SEED = """# Wiki 紀錄

> 依時間追加，不修改舊紀錄。格式：`## [YYYY-MM-DD] 動作 | 標題`。
"""


# ---------- state ----------

def _load(path: Path, empty):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return empty


def _save(path: Path, data) -> None:
    DATA.mkdir(exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def state() -> dict:
    return _load(STATE_FILE, {"ingested": {}})


def ensure() -> None:
    """Create the wiki skeleton (idempotent)."""
    for path, seed in ((INDEX, INDEX_SEED), (LOG, LOG_SEED)):
        if not (vault.VAULT / path).exists():
            vault.create_note(path, seed, tags=["wiki"], note_type="index" if path == INDEX else "log")
    for folder in SECTIONS:
        (vault.VAULT / WIKI / folder).mkdir(parents=True, exist_ok=True)


# ---------- index & log (also written by the AI during ingest; same format) ----------

def index_add(section: str, name: str, line: str) -> None:
    p = vault.VAULT / INDEX
    text = p.read_text(encoding="utf-8")
    if f"[[{name}]]" in text:
        return
    entry = f"- [[{name}]] — {line.strip()}" if line.strip() else f"- [[{name}]]"
    head = f"## {section}"
    if head not in text:
        text = text.rstrip() + f"\n\n{head}\n"
    start = text.index(head) + len(head)
    nxt = text.find("\n## ", start)
    end = len(text) if nxt == -1 else nxt
    block = text[start:end].rstrip()
    text = text[:start] + block + "\n" + entry + "\n" + ("\n" if nxt != -1 else "") + text[end:].lstrip("\n")
    p.write_text(text, encoding="utf-8")


def log_add(action: str, title: str, lines: list[str] | None = None) -> None:
    p = vault.VAULT / LOG
    entry = f"\n## [{datetime.now():%Y-%m-%d}] {action} | {title}\n" + "".join(f"- {l}\n" for l in lines or [])
    with p.open("a", encoding="utf-8") as f:
        f.write(entry)


def recent_log(n: int = 8) -> list[dict]:
    try:
        text = (vault.VAULT / LOG).read_text(encoding="utf-8")
    except FileNotFoundError:
        return []
    out = []
    for m in re.finditer(r"^## \[(\d{4}-\d{2}-\d{2})\] (\S+) \| (.+)$((?:\n(?!## ).*)*)", text, re.M):
        out.append({"date": m.group(1), "action": m.group(2), "title": m.group(3).strip(),
                    "lines": [l[2:].strip() for l in m.group(4).splitlines() if l.startswith("- ")]})
    return out[-n:][::-1]


# ---------- scanning ----------

def _notes() -> list[Path]:
    return [p for p in vault.VAULT.rglob("*.md")
            if not any(part in SKIP_DIRS[:3] for part in p.relative_to(vault.VAULT).parts)
            and not p.relative_to(vault.VAULT).as_posix().startswith(SKILLS + "/")]


def _rel(p: Path) -> str:
    return p.relative_to(vault.VAULT).as_posix()


def _scan() -> tuple[dict[str, str], Counter, dict[str, set[str]]]:
    """name → path, inbound link counts by name, and the pages linking to each name."""
    names, inbound, sources = {}, Counter(), {}
    for p in _notes():
        names[p.stem] = _rel(p)
    for p in _notes():
        rel = _rel(p)
        if rel in (INDEX, LOG):
            continue
        try:
            text = p.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        for target in {t.strip() for t in LINK.findall(text)}:
            if target != p.stem:
                inbound[target] += 1
                sources.setdefault(target, set()).add(rel)
    return names, inbound, sources


def pages() -> list[dict]:
    out = []
    for p in (vault.VAULT / WIKI).rglob("*.md") if (vault.VAULT / WIKI).exists() else []:
        rel = _rel(p)
        if rel in (INDEX, LOG):
            continue
        folder = p.parent.name if p.parent != vault.VAULT / WIKI else ""
        out.append({"path": rel, "name": p.stem, "kind": folder, "mtime": p.stat().st_mtime})
    return out


def _kind(rel: str) -> str:
    """Which source a note came from: the folder under AI/來源摘要, or the user's own notes."""
    if rel.startswith("AI/來源摘要/"):
        name = rel.split("/")[2]
        return "日更" if name == "多面向思維日更" else name
    return "我的筆記" if not rel.startswith("AI/") else "AI 其他"


def candidates(limit: int = 400) -> list[dict]:
    """Source notes, newest first, with whether they're already in the wiki."""
    done = state()["ingested"]
    out = []
    for p in _notes():
        rel = _rel(p)
        parts = p.relative_to(vault.VAULT).parts
        if (parts[0] in SKIP_DIRS or rel.startswith((WIKI + "/", SKILLS + "/")) or rel in ("CLAUDE.md", "README.md", "AGENTS.md")
                or p.name.startswith("_")):
            continue
        out.append({"path": rel, "title": p.stem, "kind": _kind(rel), "mtime": p.stat().st_mtime,
                    "ingested": done.get(rel)})
    out.sort(key=lambda c: c["mtime"], reverse=True)
    return out[:limit]


def lint_static() -> dict:
    names, inbound, sources = _scan()
    wiki = pages()
    index_text = (vault.VAULT / INDEX).read_text(encoding="utf-8") if (vault.VAULT / INDEX).exists() else ""
    orphans = [w["name"] for w in wiki if not inbound.get(w["name"])]
    not_indexed = [w["name"] for w in wiki if f"[[{w['name']}]]" not in index_text]
    # Names linked from wiki pages that have no page yet, most-wanted first.
    wanted = Counter()
    for target, srcs in sources.items():
        if target not in names:
            wanted[target] = sum(1 for s in srcs if s.startswith(f"{WIKI}/"))
    missing = [{"name": n, "count": c} for n, c in wanted.most_common(15) if c]
    return {"orphans": orphans[:20], "not_indexed": not_indexed[:20], "missing": missing}


def learn(limit: int = 15) -> list[dict]:
    """Concepts the user hasn't marked as known, ranked by how much their reading depends on them."""
    import hardknow  # avoid an import cycle (hardknow writes to the index)
    known = hardknow.concepts()
    names, inbound, _ = _scan()
    score, why = Counter(), {}
    for item in hardknow.load()["items"]:
        if item.get("status") == "skip":
            continue
        for p in item.get("prerequisites", []):
            score[p["name"]] += 2 if item.get("status") == "keep" else 1
            why.setdefault(p["name"], p.get("why", ""))
    for w in pages():
        if w["kind"] == "概念":
            score[w["name"]] += inbound.get(w["name"], 0)
    out = []
    for name, s in score.most_common():
        k = known.get(hardknow._key(name), {})
        if k.get("known"):
            continue
        out.append({"name": name, "score": s, "explained": bool(k.get("one_line")) or name in names, "why": why.get(name, "")})
        if len(out) >= limit:
            break
    return out


def view() -> dict:
    ensure()
    wiki = pages()
    counts = Counter(w["kind"] for w in wiki)
    lint_ai = _load(LINT_FILE, None)
    return {"index": INDEX, "log": LOG, "total": len(wiki), "counts": dict(counts),
            "recent": recent_log(), "candidates": candidates(), "learn": learn(),
            "lint": lint_static(), "lint_ai": lint_ai,
            "query_prompt": QUERY}


# ---------- prompts ----------

INGEST = """你是這個知識庫的 Wiki 維護者（做法參考 Karpathy 的 LLM Wiki）。請把一篇來源「編進」Wiki。
開始前先讀 CLAUDE.md 的「Wiki」規則，照它的頁面格式寫。

來源：{path}

步驟：
1. 用 read_note 讀這篇來源。它是原始資料，**不要修改它**。
2. 讀 AI/Wiki/index.md 了解已有哪些頁面；用 search_notes 找相關的既有 Wiki 頁面並讀取。
3. 寫入（只能改 AI/Wiki/ 底下的檔案）：
   - 來源裡重要的概念、人物／組織、主題：已有頁面就更新，沒有就用 create_note 建立。這次最多新建 6 頁、更新 10 頁，挑最值得的，不要為瑣碎的詞開頁。
   - 更新既有頁面時只補新資訊：在「## 在來源中」段落加一條 `- [[{stem}]]：這篇對它說了什麼（一兩句，具體）`；
     如果新資訊和頁面原本的說法衝突，不要覆蓋，加一個 `> [!warning] 說法不一致` callout，寫清楚兩邊說法與出處。
   - 相關頁面之間互加 [[連結]]；主題頁要連到它底下的概念頁。
   - 在 AI/Wiki/index.md 把新頁面加到對應分類（主題／概念／人物與組織／筆記），格式 `- [[頁名]] — 一句話`。
   - 在 AI/Wiki/log.md 末尾追加 `## [{date}] ingest | {stem}`，下面幾條 `- ` 說明建立／更新了哪些頁。
4. 最後只輸出一個 ```json 區塊：
{{"summary": "這篇為 wiki 補充了什麼（一兩句）", "created": ["AI/Wiki/…/頁名.md"], "updated": ["AI/Wiki/…/頁名.md"],
  "conflicts": ["和既有說法不一致的地方，沒有就空陣列"], "questions": ["讀完值得追問的 1–2 個問題"]}}"""

QUERY = """根據我的 Wiki 回答這個問題：{question}

做法：先讀 AI/Wiki/index.md，找出相關頁面並讀取（必要時再讀它們引用的原始來源）。回答要具體，每個論點後面用 [[頁名]] 標出依據；
wiki 裡沒有的部分明說「wiki 裡沒有」，再用你自己的知識補充並標註「（wiki 外）」。不要修改任何檔案。
最後一行列出：這個回答如果存回 wiki，適合放在哪一頁。"""

LINT = """幫我的 Wiki 做健檢（做法參考 Karpathy 的 LLM Wiki 的 lint）。只讀不寫，不要修改任何檔案。
先讀 AI/Wiki/index.md，再讀各頁（頁數多就挑主題頁與被連最多的頁）。

程式已經算出的結構問題（供參考，不用重複列）：
{static}

請找出：
- 矛盾：不同頁面對同一件事說法不一致
- 過時：可能已被較新來源推翻、或寫明了年份的舊說法
- 缺頁：被多次提到卻沒有自己頁面的重要概念，或應該有一頁總覽的主題
- 缺連結：明顯相關卻沒互相連結的頁面
- 值得研究：wiki 現有內容引出、值得我去找新來源的問題

最後只輸出一個 ```json 區塊（最多 10 項，最重要的在前）：
{{"issues": [{{"kind": "矛盾|過時|缺頁|缺連結|值得研究", "title": "一句話", "detail": "具體說明", "pages": ["頁名"],
  "fix": "給 AI 的修正指令（可以直接執行的完整一句話）"}}]}}"""


def _parse(text: str) -> dict:
    import hardknow  # its parser copes with LaTeX backslashes in JSON
    return hardknow._parse(text)


async def _run(prompt: str, readonly: bool, on_event=None, on_spawn=None) -> str:
    text, error = "", None
    async for evt in agents.run_agent("claude", prompt, model="sonnet", readonly=readonly, on_spawn=on_spawn):
        if evt["type"] == "_finished":
            text, error = evt["text"] or text, evt["error"]
        elif evt["type"] == "tool" and on_event:
            await on_event(evt)
    if not text:
        raise RuntimeError(error or "AI 沒有回應")
    return text


async def ingest(path: str, on_event=None, on_spawn=None) -> dict:
    ensure()
    if not (vault.VAULT / path).is_file():
        raise ValueError("找不到這篇筆記")
    if path.startswith(f"{WIKI}/"):
        raise ValueError("這篇已經是 Wiki 頁面")
    stem = Path(path).stem
    prompt = INGEST.format(path=path, stem=stem, date=f"{datetime.now():%Y-%m-%d}")
    data = _parse(await _run(prompt, readonly=False, on_event=on_event, on_spawn=on_spawn))
    record = {"at": datetime.now().isoformat(timespec="seconds"), "summary": str(data.get("summary", "")),
              "created": [str(x) for x in data.get("created") or []], "updated": [str(x) for x in data.get("updated") or []],
              "conflicts": [str(x) for x in data.get("conflicts") or []], "questions": [str(x) for x in data.get("questions") or []]}
    s = state()
    s["ingested"][path] = record
    _save(STATE_FILE, s)
    return {"path": path, **record}


async def lint(on_event=None, on_spawn=None) -> dict:
    ensure()
    static = json.dumps(lint_static(), ensure_ascii=False)
    data = _parse(await _run(LINT.format(static=static), readonly=True, on_event=on_event, on_spawn=on_spawn))
    result = {"at": datetime.now().isoformat(timespec="seconds"), "issues": data.get("issues") or []}
    _save(LINT_FILE, result)
    return result
