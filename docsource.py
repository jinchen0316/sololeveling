"""Google Docs that act like a newsletter: a public "course sail" doc lists one article per date.

refresh(): read the doc (public export, no login), find dated article links, download new articles
as plain text, have Claude summarise them in batches, and save each as a source note in the vault.
"""

import html
import json
import re
import urllib.request
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import agents
import research
import server as vault

FILE = Path(__file__).parent / "data" / "doc_sources.json"
SOURCES = [{
    "id": "1UDOadcAU-2M0McRO06dbI3aCFXXaKqnsARuC2M-HnkE",
    "name": "多面向思維 AIXGS 日更",
    "folder": "AI/來源摘要/多面向思維日更",
    "tags": ["aixgs", "日更", "管理"],
}]
# Links that are course admin, not articles.
_SKIP = re.compile(r"思問|Q&A|教學大綱|Syllabus|這裡|學姐分享|反饋再思問|報告|說明會|申請表|報名|社群|照片|Photos|課程專頁")
_DATE = re.compile(r"(20\d{2})\s*[/.\-年]\s*(\d{1,2})\s*[/.\-月]\s*(\d{1,2})")
_DOC = re.compile(r"docs\.google\.com/document/d/([\w-]{20,})")
_BLOCKS = ("p", "li", "h1", "h2", "h3", "h4", "tr")


def _get(url: str, timeout: int = 120) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", errors="replace")


class _Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks, self.text, self.links, self.href, self.atext = [], "", [], None, ""

    def handle_starttag(self, tag, attrs):
        if tag in _BLOCKS:
            self._flush()
        if tag == "a":
            self.href, self.atext = dict(attrs).get("href"), ""

    def handle_endtag(self, tag):
        if tag == "a" and self.href:
            u = self.href
            p = urlparse(u)
            if p.netloc.endswith("google.com") and p.path == "/url":
                u = parse_qs(p.query).get("q", [u])[0]
            self.links.append((self.atext.strip(), u))
            self.href = None
        if tag in _BLOCKS:
            self._flush()

    def handle_data(self, data):
        self.text += data
        if self.href:
            self.atext += data

    def _flush(self):
        t = re.sub(r"\s+", " ", self.text).strip()
        if t or self.links:
            self.blocks.append((t, self.links))
        self.text, self.links = "", []


def articles(doc_id: str) -> list[dict]:
    """Dated article links from the course doc, oldest first, one entry per article."""
    p = _Links()
    p.feed(_get(f"https://docs.google.com/document/d/{doc_id}/export?format=html", timeout=300))
    p._flush()
    current, seen_ids, seen_titles, out = None, set(), set(), []
    for text, links in p.blocks:
        if (m := _DATE.search(text)):
            current = f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
        for label, url in links:
            m = _DOC.search(url)
            title = re.sub(r"^\s*20\d{2}/\d{1,2}/\d{1,2}\s*", "", html.unescape(label)).strip(" ：:—-【】")
            if not m or m.group(1) == doc_id or len(title) < 8 or _SKIP.search(title):
                continue
            aid = m.group(1)
            key = re.sub(r"\W", "", title)
            if aid in seen_ids:
                # A title split over two links ("Sales 2.0：" + "當買方…") belongs to the same article.
                prev = next(a for a in out if a["id"] == aid)
                if title not in prev["title"]:
                    prev["title"] = f"{prev['title']}{title}"
                continue
            if key in seen_titles:
                continue
            seen_ids.add(aid)
            seen_titles.add(key)
            out.append({"id": aid, "date": current, "title": title, "url": f"https://docs.google.com/document/d/{aid}/edit"})
    return out


def article_text(aid: str) -> str:
    return _get(f"https://docs.google.com/document/d/{aid}/export?format=txt").replace("﻿", "").strip()


# ---------- persistence ----------

def load() -> dict:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {"items": [], "checked": None}


def _save(d: dict) -> None:
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def issues() -> list[dict]:
    """Shape saved articles like newsletter issues for the 電子報 page."""
    return [{"from": i["source"], "subject": i["title"], "summary": i.get("summary", ""), "date": i["date"],
             "url": i["url"], "note": i.get("note")} for i in load()["items"]]


# ---------- summarising & saving ----------

_PROMPT = """以下是一門管理課程（多面向思維 AIXGS）每日更新的文章。請逐篇整理，全部用繁體中文（台灣用語）。
不要使用任何工具，也不要修改任何東西。最後只輸出一個 ```json 區塊：
{{"articles": [{{"id": "文章 id（照抄）", "summary": "一句話核心觀點（40 字內）", "points": ["3–5 個關鍵論點，每點一句"], "concepts": ["文中提出或使用的概念、框架名稱"], "question": "這篇留給讀者思考的一個問題"}}]}}

{articles}"""


def _summarise(batch: list[dict]) -> dict:
    import asyncio

    body = "\n\n".join(f"=== id: {a['id']}｜{a['date']}｜{a['title']} ===\n{a['text'][:7000]}" for a in batch)

    async def run() -> str:
        text = ""
        async for evt in agents.run_agent("claude", _PROMPT.format(articles=body), model="sonnet", readonly=True):
            if evt["type"] == "_finished":
                text = evt["text"] or text
        return text

    data = research.parse_json(asyncio.run(run()))
    return {a.get("id"): a for a in data.get("articles") or []}


def _note(src: dict, a: dict, s: dict) -> str:
    safe = re.sub(r'[\\/:*?"<>|#\[\]^]', " ", a["title"]).strip()[:70]
    path = f"{src['folder']}/{a['date'] or '未標日期'} {safe}.md"
    if (vault.VAULT / path).exists():
        return path
    concepts = "、".join(s.get("concepts") or [])
    body = (f"# {a['title']}\n\n> {s.get('summary', '')}\n\n"
            f"來源：[{src['name']}]({a['url']})｜{a['date'] or ''}\n\n"
            "## 重點\n" + "\n".join(f"- {p}" for p in s.get("points") or []) + "\n\n"
            + (f"**概念**：{concepts}\n\n" if concepts else "")
            + (f"**思考題**：{s['question']}\n\n" if s.get("question") else "")
            + "## 我的想法\n\n\n## 原文\n\n" + a["text"].strip() + "\n")
    result = vault.create_note(path, body, tags=src["tags"], note_type="source", source=a["url"])
    if not result.startswith("Created"):
        raise RuntimeError(result)
    return path


def refresh(log=print, batch_size: int = 5) -> dict:
    """Pick up new articles from every doc source. Safe to re-run: done articles are skipped."""
    d = load()
    done = {i["id"] for i in d["items"]}
    added = 0
    for src in SOURCES:
        new = [a for a in articles(src["id"]) if a["id"] not in done]
        log(f"{src['name']}：{len(new)} 篇新文章")
        for a in new:
            try:
                a["text"] = article_text(a["id"])
            except Exception as e:  # noqa: BLE001 — a private or deleted article shouldn't stop the rest
                log(f"  無法讀取 {a['title']}：{e}")
                a["text"] = ""
        new = [a for a in new if len(a["text"]) > 200]
        for start in range(0, len(new), batch_size):
            batch = new[start:start + batch_size]
            log(f"  整理 {start + 1}–{start + len(batch)} / {len(new)}")
            summaries = _summarise(batch)
            for a in batch:
                s = summaries.get(a["id"], {})
                note = _note(src, a, s)
                d["items"].append({"id": a["id"], "source": src["name"], "date": a["date"], "title": a["title"],
                                   "url": a["url"], "summary": s.get("summary", ""), "note": note})
                added += 1
            d["items"].sort(key=lambda i: i["date"] or "", reverse=True)
            _save(d)  # save after every batch so a later failure keeps earlier work
    d["checked"] = date.today().isoformat()
    _save(d)
    return {"added": added, "total": len(d["items"])}


if __name__ == "__main__":
    print(refresh())
