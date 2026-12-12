"""書架: the physical books the user owns, plus AI reading recommendations drawn from everything in the vault.

Books live in data/books.json (the user's own list, entered in the dashboard). Each book has a status:
unread 未讀, reading 在讀, done 讀完, wish 想買 (not owned yet). Metadata (cover, author, year) is looked up
best-effort from Google Books, then Open Library; a book saves fine without it.

Recommendations: the AI reads a compact profile — the shelf with ratings and notes, the titles of the user's
own notes and cards, the Wiki's topics, the knowledge-map topics they know, the sources they follow, the
languages they study — and suggests books, each tied to what in the profile prompted it. It also picks
unread books already on the shelf to read next.
"""

import json
import re
import subprocess
import urllib.parse
import uuid
from datetime import datetime
from pathlib import Path

import server as vault

FILE = Path(__file__).parent / "data" / "books.json"
STATUSES = {"unread": "未讀", "reading": "在讀", "done": "讀完", "wish": "想買"}
USER_FOLDERS = ["30-Resources", "卡片盒", "20-Areas", "10-Projects", "MOC", "創作", "00-Inbox"]
GROUPS = ["延伸", "補強", "跨界"]


def _load() -> dict:
    try:
        d = json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        d = {}
    d.setdefault("books", [])
    d.setdefault("recs", None)
    d.setdefault("dismissed", [])
    d.setdefault("lookup", {})
    return d


def _save(d: dict) -> None:
    FILE.parent.mkdir(parents=True, exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def _key(title: str) -> str:
    return re.sub(r"[\s\W_]+", "", title.lower())


# ── metadata lookup ──────────────────────────────────────────────

def _curl_json(url: str, timeout: int = 8) -> dict:
    r = subprocess.run(["curl", "-sf", "-m", str(timeout), "-A", "VaultAgent/0.1 (personal dashboard)", url], capture_output=True)
    try:
        return json.loads(r.stdout or b"{}")
    except json.JSONDecodeError:
        return {}


def _google(title: str, author: str) -> dict | None:
    q = f"intitle:{title}" + (f" inauthor:{author}" if author else "")
    j = _curl_json("https://www.googleapis.com/books/v1/volumes?" + urllib.parse.urlencode({"q": q, "maxResults": 3, "printType": "books"}))
    for it in j.get("items") or []:
        v = it.get("volumeInfo") or {}
        img = (v.get("imageLinks") or {}).get("thumbnail", "")
        isbn = next((i["identifier"] for i in v.get("industryIdentifiers") or [] if i.get("type") == "ISBN_13"), "")
        return {"authors": v.get("authors") or [], "year": (v.get("publishedDate") or "")[:4], "isbn": isbn,
                "pages": v.get("pageCount") or 0, "categories": v.get("categories") or [],
                "description": (v.get("description") or "")[:600], "cover": img.replace("http://", "https://")}
    return None


def _openlibrary(title: str, author: str) -> dict | None:
    params = {"title": title, "limit": 1, "fields": "title,author_name,cover_i,first_publish_year,isbn,number_of_pages_median,subject"}
    if author:
        params["author"] = author
    j = _curl_json("https://openlibrary.org/search.json?" + urllib.parse.urlencode(params))
    for doc in j.get("docs") or []:
        isbn = next((i for i in doc.get("isbn") or [] if len(i) == 13), "")
        return {"authors": doc.get("author_name") or [], "year": str(doc.get("first_publish_year") or ""), "isbn": isbn,
                "pages": doc.get("number_of_pages_median") or 0, "categories": (doc.get("subject") or [])[:4], "description": "",
                "cover": f"https://covers.openlibrary.org/b/id/{doc['cover_i']}-M.jpg" if doc.get("cover_i") else ""}
    return None


def lookup(title: str, author: str = "") -> dict | None:
    d = _load()
    k = _key(title + "|" + author)
    if k in d["lookup"] and d["lookup"][k]:
        return d["lookup"][k]
    hit = _google(title, author) or _openlibrary(title, author)
    if hit:  # misses aren't cached: the free APIs are often rate-limited, so try again next time
        d = _load()
        d["lookup"][k] = hit
        _save(d)
    return hit


def enrich(bid: str) -> None:
    """Fill a book's missing author / cover / year from the lookup (run in the background after adding)."""
    d = _load()
    b = next((x for x in d["books"] if x["id"] == bid), None)
    if not b or b.get("looked_up"):
        return
    hit = lookup(b["title"], b.get("author", ""))
    d = _load()
    b = next((x for x in d["books"] if x["id"] == bid), None)
    if not b:
        return
    if hit:
        b["author"] = b.get("author") or "、".join(hit["authors"][:2])
        for f in ("cover", "year", "isbn", "pages", "categories", "description"):
            if hit.get(f) and not b.get(f):
                b[f] = hit[f]
        b["looked_up"] = True
    _save(d)


# ── the shelf ────────────────────────────────────────────────────

def add(title: str, author: str = "", status: str = "unread", note: str = "", tags: list[str] | None = None) -> dict:
    title = title.strip()
    if not title:
        raise ValueError("請輸入書名")
    if status not in STATUSES:
        raise ValueError("未知的狀態")
    d = _load()
    if any(_key(b["title"]) == _key(title) for b in d["books"]):
        raise ValueError(f"書架上已經有《{title}》")
    b = {"id": uuid.uuid4().hex[:8], "title": title, "author": author.strip(), "status": status, "rating": 0,
         "note": note.strip(), "tags": [t.strip() for t in tags or [] if t.strip()],
         "added": datetime.now().isoformat(timespec="seconds"), "finished": ""}
    d["books"].append(b)
    _save(d)
    return b


def add_many(text: str, status: str = "unread") -> list[dict]:
    """One book per line: 「書名」 or 「書名 / 作者」 (also ｜, -, —)."""
    out = []
    for line in text.splitlines():
        line = re.sub(r"^[\s\-*•\d.、)]+", "", line).strip().strip("《》")
        if not line:
            continue
        parts = re.split(r"\s*[/／｜|]\s*|\s+[—–-]\s+", line, maxsplit=1)
        title = parts[0].strip("《》 ")
        try:
            out.append(add(title, parts[1] if len(parts) > 1 else "", status))
        except ValueError:
            continue  # duplicates are skipped
    return out


def update(bid: str, fields: dict) -> dict:
    d = _load()
    b = next((x for x in d["books"] if x["id"] == bid), None)
    if not b:
        raise ValueError("找不到這本書")
    for f in ("title", "author", "note"):
        if f in fields:
            b[f] = str(fields[f]).strip()
    if "tags" in fields:
        b["tags"] = [str(t).strip() for t in fields["tags"] if str(t).strip()]
    if "rating" in fields:
        b["rating"] = max(0, min(5, int(fields["rating"])))
    if "status" in fields:
        s = str(fields["status"])
        if s not in STATUSES:
            raise ValueError("未知的狀態")
        if s == "done" and b["status"] != "done":
            b["finished"] = datetime.now().date().isoformat()
        b["status"] = s
    _save(d)
    return b


def remove(bid: str) -> None:
    d = _load()
    d["books"] = [b for b in d["books"] if b["id"] != bid]
    _save(d)


# ── recommendations ──────────────────────────────────────────────

def _titles(folder: str, limit: int) -> list[str]:
    root = vault.VAULT / folder
    if not root.is_dir():
        return []
    files = sorted(root.rglob("*.md"), key=lambda p: p.stat().st_mtime, reverse=True)
    return [re.sub(r"^\d{12}\s+", "", p.stem) for p in files[:limit]]


def profile() -> str:
    d = _load()
    parts = []
    shelf = []
    for b in d["books"]:
        line = f"- 《{b['title']}》{(' / ' + b['author']) if b.get('author') else ''}｜{STATUSES[b['status']]}"
        if b.get("rating"):
            line += f"｜評分 {b['rating']}/5"
        if b.get("note"):
            line += f"｜心得：{b['note'][:80]}"
        shelf.append(line)
    parts.append("## 書架\n" + ("\n".join(shelf) or "（還沒有書）"))

    notes = []
    for f in USER_FOLDERS:
        t = _titles(f, 40)
        if t:
            notes.append(f"{f}：" + "、".join(t))
    if notes:
        parts.append("## 使用者自己寫的筆記標題（最近的在前）\n" + "\n".join(notes))

    idx = vault.VAULT / "AI" / "Wiki" / "index.md"
    if idx.exists():
        lines = [l for l in idx.read_text(encoding="utf-8").splitlines() if l.startswith("- [[")]
        parts.append("## 知識 Wiki 的頁面（使用者關心的主題）\n" + "\n".join(lines[:70]))

    try:
        import curriculum
        cv = curriculum.view()
        ts = cv.get("topics", [])
        known = [t["id"] for t in ts if t.get("known")]
        ready = [t["id"] for t in ts if t.get("ready")][:20]
        if known or ready:
            parts.append(f"## 知識地圖（數理化生，大學程度）\n已懂：{'、'.join(known) or '（還沒有）'}\n下一步可學：{'、'.join(ready)}")
    except Exception:  # noqa: BLE001 — the profile is best-effort
        pass

    try:
        import levelup  # what the user has been reading and making lately, from the daily notes
        from datetime import date, timedelta
        logs = levelup.logs_by_day((date.today() - timedelta(days=60)).isoformat())
        recent = [f"{k}：{x}" for day in sorted(logs, reverse=True) for k in ("新聞", "創作", "語言") for x in logs[day].get(k, [])]
        if recent:
            parts.append("## 最近每日紀錄裡讀的新聞、創作、語言練習\n" + "\n".join(f"- {x}" for x in recent[:40]))
    except Exception:  # noqa: BLE001
        pass

    src = vault.VAULT / "AI" / "來源摘要"
    if src.is_dir():
        counts = [(p.name, sum(1 for _ in p.rglob("*.md"))) for p in src.iterdir() if p.is_dir()]
        parts.append("## 使用者追蹤的電子報與來源\n" + "、".join(f"{n}（{c} 篇）" for n, c in sorted(counts, key=lambda x: -x[1])))

    try:
        import lang
        lv = lang._load().get("level", {})
        if lv:
            parts.append("## 正在學的語言\n" + "、".join(f"{lang.LANGS[k]['name']} {v}" for k, v in lv.items() if k in lang.LANGS))
    except Exception:  # noqa: BLE001
        pass

    if d["dismissed"]:
        parts.append("## 使用者說不感興趣的推薦（不要再推）\n" + "、".join(d["dismissed"][-40:]))
    return "\n\n".join(parts)


REC_PROMPT = """你是一位博學、品味好的選書人，替一位台灣讀者挑書。不要使用任何工具。
下面是他的資料：實體書架（含讀過的評分與心得）、他自己寫的筆記標題、他的知識 Wiki 主題、他在學的科目與語言、他追蹤的電子報。

{profile}

請做三件事：
1. 用 2–3 句話說出你從這些資料看到的閱讀興趣與目前的方向（具體，引用資料裡的東西）。
2. 從書架上「未讀」或「在讀」的書挑出最多 3 本，建議他接下來先讀，說明為什麼是現在。沒有就給空陣列。
3. 推薦 {n} 本他書架上沒有的書，分三類：
   - 延伸：和他讀過、喜歡的書同一路線，更深或換個角度
   - 補強：支撐他正在學或正在做的事（筆記、專案、知識地圖、語言）
   - 跨界：他還沒碰過、但從資料推得出他會喜歡的領域
規定：只推薦真實存在、確定有出版的書，不要編造書名或作者；有台灣繁體中文版的用台灣通行的中文書名，並附原文書名；
沒有中文版的用原文書名。每本的 because 要指出資料裡的哪一本書或哪一篇筆記讓你推薦它（照抄原名）。不要推薦書架上已有的書，也不要推薦不感興趣清單裡的書。

最後只輸出一個 ```json 區塊：
{{"profile": "…",
  "from_shelf": [{{"title": "書架上的書名（照抄）", "why": "…"}}],
  "recs": [{{"title": "書名", "original_title": "原文書名（同書名可留空）", "author": "作者", "year": "首次出版年",
            "group": "延伸|補強|跨界", "why": "為什麼適合他（2–3 句）", "because": ["資料裡的書名或筆記名"],
            "level": "入門|中階|進階"}}]}}"""


async def recommend(n: int = 12) -> dict:
    import agents
    import hardknow  # tolerant JSON parser
    prompt = REC_PROMPT.format(profile=profile()[:24000], n=n)
    text, err = "", None
    async for evt in agents.run_agent("claude", prompt, model="opus", readonly=True):
        if evt["type"] == "_finished":
            text, err = evt["text"] or text, evt["error"]
    if not text:
        raise RuntimeError(err or "AI 沒有回應")
    j = hardknow._parse(text)
    d = _load()
    have = {_key(b["title"]) for b in d["books"]}
    shelf_titles = {_key(b["title"]): b for b in d["books"]}
    recs = []
    for r in j.get("recs") or []:
        title = str(r.get("title", "")).strip().strip("《》")
        if not title or _key(title) in have or title in d["dismissed"]:
            continue
        g = str(r.get("group", ""))
        recs.append({"id": uuid.uuid4().hex[:8], "title": title, "original_title": str(r.get("original_title", "")).strip(),
                     "author": str(r.get("author", "")).strip(), "year": str(r.get("year", "")).strip(),
                     "group": g if g in GROUPS else "延伸", "why": str(r.get("why", "")),
                     "because": [str(x) for x in r.get("because") or []][:4], "level": str(r.get("level", "")), "cover": ""})
    from_shelf = [{"id": shelf_titles[_key(str(x.get("title", "")).strip("《》"))]["id"], "why": str(x.get("why", ""))}
                  for x in j.get("from_shelf") or [] if _key(str(x.get("title", "")).strip("《》")) in shelf_titles]
    d["recs"] = {"at": datetime.now().isoformat(timespec="seconds"), "profile": str(j.get("profile", "")),
                 "from_shelf": from_shelf[:3], "items": recs}
    _save(d)
    return d["recs"]


def rec_covers() -> None:
    """Look up covers for the current recommendations (background; misses are fine)."""
    d = _load()
    for r in (d.get("recs") or {}).get("items", []):
        if r.get("cover"):
            continue
        hit = lookup(r["original_title"] or r["title"], r["author"]) or (lookup(r["title"], "") if r["original_title"] else None)
        if hit and hit.get("cover"):
            d2 = _load()
            for x in (d2.get("recs") or {}).get("items", []):
                if x["id"] == r["id"]:
                    x["cover"] = hit["cover"]
            _save(d2)


def rec_action(rid: str, action: str) -> None:
    d = _load()
    recs = d.get("recs") or {"items": []}
    r = next((x for x in recs["items"] if x["id"] == rid), None)
    if not r:
        raise ValueError("找不到這筆推薦")
    if action in ("wish", "own"):
        b = add(r["title"], r["author"], "wish" if action == "wish" else "unread", tags=[r["group"]])
        d = _load()
        for x in d["books"]:
            if x["id"] == b["id"] and r.get("cover"):
                x["cover"] = r["cover"]
        recs = d.get("recs") or {"items": []}
    elif action == "dismiss":
        d["dismissed"].append(r["title"])
    else:
        raise ValueError("未知的動作")
    recs["items"] = [x for x in recs["items"] if x["id"] != rid]
    d["recs"] = recs
    _save(d)


def view() -> dict:
    d = _load()
    books = sorted(d["books"], key=lambda b: (list(STATUSES).index(b["status"]), b["added"]), reverse=False)
    counts = {s: sum(1 for b in d["books"] if b["status"] == s) for s in STATUSES}
    return {"books": books, "counts": counts, "statuses": STATUSES, "recs": d.get("recs")}
