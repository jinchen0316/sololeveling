"""硬知識: collect research-grade math / physics / chemistry / biology material and make it readable.

Sources: Quanta Magazine (RSS), APS Physics Magazine (RSS), Annual Reviews (via the Crossref API,
because annualreviews.org blocks feed readers). Anything the user pastes (URL / arXiv id) too.

Each item gets: a one-line "what is this about", key points, subject / field / level, and the
prerequisite concepts. A concept is explained on demand as its own vault note, with its own
prerequisites, so the user can follow the chain down to what they already know.
"""

import asyncio
import html
import json
import re
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import parsedate_to_datetime
from pathlib import Path

import agents
import research
import server as vault
import wiki

DATA = Path(__file__).parent / "data"
ITEMS_FILE = DATA / "hardknow.json"
CONCEPTS_FILE = DATA / "concepts.json"
BASE = "AI/來源摘要/硬知識"
CONCEPT_DIR = "AI/Wiki/概念"  # concept pages are wiki pages (see wiki.py)
OLD_CONCEPT_DIR = f"{BASE}/概念"
SUBJECTS = ["數學", "物理", "化學", "生物", "其他"]
LEVELS = ["科普", "大學", "研究所", "研究前沿"]
UA = {"User-Agent": "Mozilla/5.0 (VaultAgent)"}

FEEDS = [
    {"id": "quanta", "name": "Quanta Magazine", "kind": "rss", "url": "https://www.quantamagazine.org/feed/", "take": 10},
    {"id": "aps", "name": "APS Physics Magazine", "kind": "rss", "url": "https://feeds.aps.org/rss/recent/physics.xml",
     "take": 12, "subject": "物理"},
    *[{"id": f"ar-{issn}", "name": f"Annual Review of {name}", "kind": "crossref", "issn": issn, "subject": subj, "take": 3}
      for name, issn, subj in [
          ("Condensed Matter Physics", "1947-5454", "物理"),
          ("Nuclear and Particle Science", "1545-4134", "物理"),
          ("Astronomy and Astrophysics", "1545-4282", "物理"),
          ("Physical Chemistry", "1545-1593", "化學"),
          ("Biochemistry", "1545-4509", "生物"),
          ("Biophysics", "1936-1238", "生物"),
          ("Cell and Developmental Biology", "1530-8995", "生物"),
      ]],
]
TEXTBOOKS = ("David Tong 劍橋講義（damtp.cam.ac.uk/user/tong）、MIT OpenCourseWare、LibreTexts、"
             "費曼物理學講義（feynmanlectures.caltech.edu）、Axler《Linear Algebra Done Right》、3Blue1Brown")


# ---------- fetching ----------

def _get(url: str, timeout: int = 40) -> str:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read().decode("utf-8", errors="replace")


def _strip(s: str) -> str:
    s = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", s or "")
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def page_text(url: str, limit: int = 9000) -> str:
    h = re.sub(r"(?is)<(script|style|nav|footer|header|aside|form)[^>]*>.*?</\1>", " ", _get(url))
    paras = [_strip(p) for p in re.findall(r"(?is)<p[^>]*>(.*?)</p>", h)]
    junk = ("Read Later", "Copy link", "Sign up for", "newsletter", "All rights reserved")
    return "\n".join(p for p in paras if len(p) > 60 and not any(j in p for j in junk))[:limit]


def _rss(feed: dict) -> list[dict]:
    root = ET.fromstring(_get(feed["url"]).encode("utf-8"))
    ns = "{http://purl.org/rss/1.0/}"
    items = root.findall(".//item") or root.findall(f".//{ns}item")
    out = []
    for it in items[: feed["take"]]:
        def f(tag):
            return (it.findtext(tag) or it.findtext(ns + tag) or "").strip()
        cats = [c.text or "" for c in it.findall("category")]
        raw_date = f("pubDate") or it.findtext("{http://purl.org/dc/elements/1.1/}date") or ""
        try:
            day = parsedate_to_datetime(raw_date).strftime("%Y-%m-%d") if "," in raw_date else raw_date[:10]
        except (TypeError, ValueError):
            day = ""
        out.append({"url": f("link"), "title": f("title"), "blurb": _strip(f("description"))[:600],
                    "categories": cats, "date": day})
    return out


def _crossref(feed: dict) -> list[dict]:
    since = f"{datetime.now().year - 1}-01-01"
    u = (f"https://api.crossref.org/journals/{feed['issn']}/works?filter=from-pub-date:{since}"
         f"&rows=20&select=title,abstract,DOI,published")
    items = json.loads(_get(u, timeout=60))["message"]["items"]
    items.sort(key=lambda i: i.get("published", {}).get("date-parts", [[0]])[0], reverse=True)
    out = []
    for i in items:
        if not i.get("abstract") or not i.get("title"):
            continue  # front matter, errata
        parts = i["published"]["date-parts"][0]
        out.append({"url": f"https://doi.org/{i['DOI']}", "title": i["title"][0], "blurb": _strip(i["abstract"]),
                    "categories": [], "date": "-".join(f"{p:02d}" for p in parts)})
        if len(out) >= feed["take"]:
            break
    return out


def arxiv_text(arxiv_id: str) -> dict:
    root = ET.fromstring(_get(f"http://export.arxiv.org/api/query?id_list={arxiv_id}").encode("utf-8"))
    a = "{http://www.w3.org/2005/Atom}"
    e = root.find(f"{a}entry")
    if e is None or not e.findtext(f"{a}title"):
        raise ValueError("找不到這篇 arXiv 論文")
    return {"title": re.sub(r"\s+", " ", e.findtext(f"{a}title")).strip(),
            "text": re.sub(r"\s+", " ", e.findtext(f"{a}summary") or "").strip(),
            "date": (e.findtext(f"{a}published") or "")[:10], "url": f"https://arxiv.org/abs/{arxiv_id}"}


# ---------- persistence ----------

def _load(path: Path, empty):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return empty


def _save(path: Path, data) -> None:
    DATA.mkdir(exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def load() -> dict:
    return _load(ITEMS_FILE, {"items": [], "checked": None})


def concepts() -> dict:
    return _load(CONCEPTS_FILE, {})


def _key(name: str) -> str:
    return re.sub(r"[\s（）()·\-_]", "", name).lower()


# ---------- summarising ----------

_SUMMARY = """你是理工科的研究型導讀編輯。以下是數篇數學／物理／化學／生物的文章（新聞、導讀或綜述摘要）。
請逐篇整理給一位想觸及大學以上程度、但不一定具備所有先備知識的讀者。全部用繁體中文（台灣用語），
專有名詞第一次出現時附英文。數學式可以用 LaTeX（行內 $...$）。不要使用任何工具。

每篇輸出：
- title_zh：中文標題
- one_line：一句話說清楚「這篇在寫什麼、結論是什麼」（50 字內，不要空話）
- points：3–5 個重點，每點一句，具體（結果、方法、數字、為什麼重要）
- subject：只能是 {subjects} 之一
- field：細分領域（例如 數論、凝態物理、量子資訊、蛋白質摺疊）
- level：讀懂原文需要的程度，只能是 {levels} 之一
- type：新聞 / 導讀 / 綜述 / 論文
- prerequisites：讀懂它需要的 3–6 個先備概念，name 用最通用的繁體中文名稱（不要加括號英文），
  english 放英文名，why 用一句話說明這篇哪裡用到它。由淺入深排列。

最後只輸出一個 ```json 區塊：
{{"items": [{{"id": "照抄", "title_zh": "", "one_line": "", "points": [], "subject": "", "field": "", "level": "", "type": "",
  "prerequisites": [{{"name": "", "english": "", "why": ""}}]}}]}}

{body}"""


_NEWLINE_OK = re.compile(r"n(?!abla|eq|ot|u\b|i\b|e\b|ewline)")


def _fix_escape(m: re.Match) -> str:
    seq = m.group(1)
    if seq in ('\\', '"', "/") or re.fullmatch(r"u[0-9a-fA-F]{4}", seq):
        return m.group(0)  # valid JSON escape
    if seq in ("n", "r", "t", "b", "f") or _NEWLINE_OK.match(seq):
        return m.group(0)  # a real control escape, e.g. "\n" or "\nNext line"
    return "\\\\" + seq  # LaTeX: \frac, \beta, \{, \, ...


def _parse(text: str) -> dict:
    # LaTeX inside JSON strings: the AI often writes \frac, \{ or \, where JSON needs a doubled
    # backslash. Those are invalid escapes, or worse, \f, \b, \t silently become control
    # characters. Double every backslash that isn't a real JSON escape; \n and \t stay newlines and
    # tabs unless they start a LaTeX command (\nabla, \neq, \theta, \times ...).
    return research.parse_json(re.sub(r'\\(\\|"|/|u[0-9a-fA-F]{4}|[A-Za-z]+|.)', _fix_escape, text))


async def _claude(prompt: str, on_spawn=None) -> str:
    text, error = "", None
    async for evt in agents.run_agent("claude", prompt, model="sonnet", readonly=True, on_spawn=on_spawn):
        if evt["type"] == "_finished":
            text, error = evt["text"] or text, evt["error"]
    if not text:
        raise RuntimeError(error or "AI 沒有回應")
    return text


async def _summarise(batch: list[dict], on_spawn=None) -> dict:
    body = "\n\n".join(f"=== id: {b['id']}｜{b['source']}｜{b['title']} ===\n{b['text'][:6000]}" for b in batch)
    data = _parse(await _claude(_SUMMARY.format(subjects="、".join(SUBJECTS), levels="、".join(LEVELS),
                                                              body=body), on_spawn))
    return {i.get("id"): i for i in data.get("items") or []}


def _clean(raw: dict, s: dict) -> dict:
    prereq = [{"name": str(p.get("name", "")).strip(), "english": str(p.get("english", "")).strip(),
               "why": str(p.get("why", "")).strip()} for p in s.get("prerequisites") or [] if p.get("name")]
    return {**raw, "title_zh": s.get("title_zh") or raw["title"], "one_line": s.get("one_line", ""),
            "points": [str(p) for p in s.get("points") or []][:5],
            "subject": s.get("subject") if s.get("subject") in SUBJECTS else raw.get("subject_hint") or "其他",
            "field": s.get("field", ""), "level": s.get("level") if s.get("level") in LEVELS else "大學",
            "type": s.get("type", ""), "prerequisites": prereq[:6]}


def _collect(seen: set[str]) -> tuple[list[dict], list[str]]:
    """Blocking: read every feed and the article bodies (run in a thread)."""
    fresh, errors = [], []
    for feed in FEEDS:
        try:
            got = _rss(feed) if feed["kind"] == "rss" else _crossref(feed)
        except Exception as e:  # noqa: BLE001 — one source down shouldn't stop the rest
            errors.append(f"{feed['name']}：{e}")
            continue
        for g in got:
            if g["url"] in seen:
                continue
            seen.add(g["url"])
            cats = " ".join(g["categories"]).lower()
            hint = feed.get("subject") or ("數學" if "math" in cats else "物理" if "physics" in cats
                                           else "生物" if "biology" in cats else "其他")
            if feed["id"] == "quanta" and "computer" in cats and hint == "其他":
                continue  # Quanta's CS section is out of scope here
            fresh.append({**g, "id": uuid.uuid4().hex[:10], "source": feed["name"], "subject_hint": hint})
    for f in fresh:
        f["text"] = f["blurb"]
        if f["source"] in ("Quanta Magazine", "APS Physics Magazine"):
            try:
                f["text"] = page_text(f["url"]) or f["blurb"]
            except Exception:  # noqa: BLE001 — fall back to the feed blurb
                pass
    return fresh, errors


async def refresh(log=None, on_spawn=None, batch_size: int = 4) -> dict:
    """Pull new items from every feed, summarise them, and queue them for keep/skip."""
    d = load()
    if log:
        await log("讀取來源…")
    fresh, errors = await asyncio.to_thread(_collect, {i["url"] for i in d["items"]})
    if log:
        await log(f"找到 {len(fresh)} 篇新文章")
    added = 0
    for start in range(0, len(fresh), batch_size):
        batch = fresh[start:start + batch_size]
        if log:
            await log(f"整理 {start + 1}–{start + len(batch)} / {len(fresh)}")
        try:
            sums = await _summarise(batch, on_spawn)
        except (RuntimeError, ValueError, json.JSONDecodeError) as e:
            errors.append(str(e)[:200])
            continue
        d = load()  # the user may have kept/skipped items meanwhile
        for b in batch:
            if b["id"] in sums:
                item = _clean({k: b[k] for k in ("id", "url", "title", "source", "date", "subject_hint")}, sums[b["id"]])
                item.update(status="unset", added=datetime.now().isoformat(timespec="seconds"), note=None)
                d["items"].insert(0, item)
                added += 1
        _save(ITEMS_FILE, d)
    d = load()
    d["checked"] = datetime.now().isoformat(timespec="seconds")
    _save(ITEMS_FILE, d)
    return {"added": added, "errors": errors}


async def add_url(url: str, on_spawn=None) -> dict:
    raw = await asyncio.to_thread(_read_url, url.strip())
    s = (await _summarise([raw], on_spawn)).get(raw["id"])
    if not s:
        raise RuntimeError("AI 沒有整理出結果")
    item = _clean({k: raw[k] for k in ("id", "url", "title", "source", "date", "subject_hint")}, s)
    item.update(status="unset", added=datetime.now().isoformat(timespec="seconds"), note=None, mine=True)
    d = load()
    d["items"].insert(0, item)
    _save(ITEMS_FILE, d)
    return item


def _read_url(url: str) -> dict:
    m = re.search(r"(\d{4}\.\d{4,5})(v\d+)?", url) if ("arxiv" in url.lower() or re.fullmatch(r"\d{4}\.\d{4,5}(v\d+)?", url)) else None
    if m:
        a = arxiv_text(m.group(1))
        raw = {"id": uuid.uuid4().hex[:10], "url": a["url"], "title": a["title"], "source": "arXiv",
               "date": a["date"], "subject_hint": "其他", "text": a["text"]}
    else:
        if not url.startswith("http"):
            raise ValueError("請貼上網址或 arXiv 編號（例如 2401.12345）")
        text = page_text(url)
        if len(text) < 200:
            raise ValueError("讀不到這個網頁的內文（可能需要登入或是 PDF）")
        title = re.search(r"(?is)<title[^>]*>(.*?)</title>", _get(url))
        raw = {"id": uuid.uuid4().hex[:10], "url": url, "title": _strip(title.group(1)) if title else url,
               "source": re.sub(r"^www\.", "", url.split("/")[2]), "date": datetime.now().strftime("%Y-%m-%d"),
               "subject_hint": "其他", "text": text}
    return raw


# ---------- keep / skip ----------

def _safe(s: str) -> str:
    return re.sub(r'[\\/:*?"<>|#\[\]^]', " ", s).strip()[:80] or "未命名"


def concept_link(name: str) -> str:
    return f"[[{_safe(name)}]]"


def set_status(item_id: str, status: str) -> dict:
    if status not in ("keep", "skip", "unset"):
        raise ValueError("status 只能是 keep、skip 或 unset")
    d = load()
    item = next((i for i in d["items"] if i["id"] == item_id), None)
    if not item:
        raise ValueError("找不到這篇")
    item["status"] = status
    if status == "keep" and not item.get("note"):
        path = f"{BASE}/{item['subject']}/{_safe(item['title_zh'])}.md"
        if not (vault.VAULT / path).exists():
            pre = "\n".join(f"- {concept_link(p['name'])}（{p['english']}）— {p['why']}" for p in item["prerequisites"])
            body = (f"# {item['title_zh']}\n\n> {item['one_line']}\n\n"
                    f"原文：[{item['title']}]({item['url']})｜{item['source']}｜{item.get('date', '')[:10]}\n"
                    f"領域：{item['field']}｜程度：{item['level']}｜{item['type']}\n\n"
                    "## 重點\n" + "\n".join(f"- {p}" for p in item["points"]) + "\n\n"
                    f"## 先備知識\n{pre}\n\n## 我的想法\n\n")
            vault.create_note(path, body, tags=["硬知識", item["subject"], item["field"]] if item["field"] else ["硬知識", item["subject"]],
                              note_type="source", source=item["url"])
        item["note"] = path
    _save(ITEMS_FILE, d)
    return item


# ---------- concepts ----------

_CONCEPT = """請為一位想學到大學以上程度的讀者，解釋這個概念：「{name}」{english}。
{context}全部用繁體中文（台灣用語），數學式用 LaTeX（行內 $...$，獨立式 $$...$$）。不要使用任何工具。
要精確：寧可少講，不要講錯；沒有把握的地方明說。

最後只輸出一個 ```json 區塊：
{{"name": "通用繁體中文名稱", "english": "英文名", "subject": "{subjects} 之一",
  "one_line": "一句話定義（40 字內）",
  "intuition": "直覺：用類比或圖像說明它在描述什麼、為什麼需要它（Markdown，3–6 句）",
  "definition": "正式定義與關鍵公式（Markdown + LaTeX）",
  "example": "一個具體例子（Markdown）",
  "prerequisites": [{{"name": "繁體中文名稱（不加括號）", "english": "", "why": "一句話說明為什麼要先懂它"}}],
  "reading": ["從這些教材中挑 1–3 個最適合的章節或段落：{textbooks}"]}}
prerequisites 列 2–5 個直接前置概念（不要列太基礎的，例如加減法）。"""


def cached(name: str) -> dict | None:
    c = concepts().get(_key(name))
    if c and c.get("one_line") and (vault.VAULT / c["note"]).exists():
        return {**c, "markdown": (vault.VAULT / c["note"]).read_text(encoding="utf-8")}
    return None


async def explain(name: str, context: str = "", on_spawn=None) -> dict:
    hit = cached(name)
    if hit:
        return hit
    c = concepts()
    k = _key(name)
    prompt = _CONCEPT.format(name=name, english="", subjects="、".join(SUBJECTS), textbooks=TEXTBOOKS,
                             context=f"讀者是在讀這段內容時遇到它的：{context}\n" if context else "")
    s = _parse(await _claude(prompt, on_spawn))
    prereq = [{"name": str(p.get("name", "")).strip(), "english": str(p.get("english", "")).strip(),
               "why": str(p.get("why", "")).strip()} for p in s.get("prerequisites") or [] if p.get("name")]
    title = name  # keep the name the user clicked so links resolve; the AI's canonical name goes in aliases
    path = f"{CONCEPT_DIR}/{_safe(title)}.md"
    pre = "\n".join(f"- {concept_link(p['name'])}（{p['english']}）— {p['why']}" for p in prereq) or "（無）"
    reading = "\n".join(f"- {r}" for r in s.get("reading") or [])
    body = (f"# {title}\n\n> {s.get('one_line', '')}\n\n英文：{s.get('english', '')}\n\n"
            f"## 直覺\n{s.get('intuition', '')}\n\n## 定義\n{s.get('definition', '')}\n\n"
            f"## 例子\n{s.get('example', '')}\n\n## 先備概念\n{pre}\n\n## 在來源中\n\n## 延伸閱讀\n{reading}\n\n"
            "_由 AI 依教材整理，數學細節請以原教材為準。_\n")
    if not (vault.VAULT / path).exists():
        wiki.ensure()
        vault.create_note(path, body, tags=["概念", s.get("subject") or "其他"], note_type="concept")
        wiki.index_add("概念", _safe(title), s.get("one_line", ""))
        wiki.log_add("concept", _safe(title), [f"建立 [[{_safe(title)}]]" + (f"（{context[:60]}）" if context else "")])
    entry = {"name": title, "english": s.get("english", ""), "one_line": s.get("one_line", ""),
             "subject": s.get("subject", ""), "prerequisites": prereq, "note": path,
             "known": c.get(k, {}).get("known", False)}
    c[k] = entry
    _save(CONCEPTS_FILE, c)
    return {**entry, "markdown": (vault.VAULT / path).read_text(encoding="utf-8")}


def migrate_concepts() -> int:
    """Move concept notes from the old 硬知識/概念 folder into the wiki (links are updated)."""
    old = vault.VAULT / OLD_CONCEPT_DIR
    if not old.exists():
        return 0
    wiki.ensure()
    c = concepts()
    moved = 0
    for p in sorted(old.glob("*.md")):
        new = f"{CONCEPT_DIR}/{p.name}"
        if (vault.VAULT / new).exists():
            continue
        vault.move_note(f"{OLD_CONCEPT_DIR}/{p.name}", new)
        for v in c.values():
            if v.get("note") == f"{OLD_CONCEPT_DIR}/{p.name}":
                v["note"] = new
        one = next((v.get("one_line", "") for v in c.values() if v.get("note") == new), "")
        wiki.index_add("概念", p.stem, one)
        moved += 1
    for v in c.values():  # entries made by set_known before a page existed
        if v.get("note", "").startswith(OLD_CONCEPT_DIR + "/"):
            v["note"] = CONCEPT_DIR + v["note"][len(OLD_CONCEPT_DIR):]
    _save(CONCEPTS_FILE, c)
    try:
        if not any(old.iterdir()):
            old.rmdir()
    except OSError:
        pass  # OneDrive may hold the empty folder; it's harmless
    return moved


def set_known(name: str, known: bool) -> dict:
    c = concepts()
    k = _key(name)
    c.setdefault(k, {"name": name, "note": f"{CONCEPT_DIR}/{_safe(name)}.md", "prerequisites": []})
    c[k]["known"] = known
    if known:
        c[k].setdefault("known_at", __import__("datetime").date.today().isoformat())
    else:
        c[k].pop("known_at", None)
    _save(CONCEPTS_FILE, c)
    return c[k]


def known_map() -> dict[str, bool]:
    return {k: v.get("known", False) for k, v in concepts().items()}


def view() -> dict:
    d = load()
    km = known_map()
    have = {k for k, v in concepts().items() if v.get("one_line")}
    for i in d["items"]:
        for p in i.get("prerequisites", []):
            p["known"] = km.get(_key(p["name"]), False)
            p["explained"] = _key(p["name"]) in have
    return {**d, "subjects": SUBJECTS, "levels": LEVELS, "feeds": [f["name"] for f in FEEDS]}
