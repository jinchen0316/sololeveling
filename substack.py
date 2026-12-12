"""Walk a Substack publication's whole archive and file an AI summary of every post into the vault.

Only summaries in the AI's own words, the title, date, and a link to the original are stored — never
the article text itself (it's the author's copyrighted work, and the link is right there). Paid posts
are summarised from their public preview only, and say so.

Resumable: progress lives in data/substack.json, so the job can be stopped and started again.
Run:  uv run python substack.py [notboring|lenny|all] [--limit N] [--workers 3]
"""

import asyncio
import html
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import agents
import research
import server as vault

DATA = Path(__file__).parent / "data"
STATE = DATA / "substack.json"
ROOT = "AI/來源摘要"
SITES = {
    "notboring": {"host": "www.notboring.co", "name": "Not Boring", "author": "Packy McCormick", "tag": "not-boring"},
    "lenny": {"host": "www.lennysnewsletter.com", "name": "Lenny's Newsletter", "author": "Lenny Rachitsky", "tag": "lennys-newsletter"},
}
BATCH = 5
TEXT_CAP = 5000


def _curl(url: str) -> bytes:
    # curl rather than urllib: this machine's Python rejects some valid certificate chains.
    for _ in range(4):
        r = subprocess.run(["curl", "-sfL", "-m", "60", "-A", "VaultAgent/0.1", url], capture_output=True)
        if r.returncode == 0:
            return r.stdout
    raise RuntimeError(f"無法讀取 {url}")


def _text(body: str) -> str:
    body = re.sub(r"(?is)<(script|style|figure|figcaption)[^>]*>.*?</\1>", " ", body or "")
    body = re.sub(r"(?i)</(p|h[1-6]|li|blockquote)>", "\n", body)
    return re.sub(r"[ \t]+", " ", html.unescape(re.sub(r"<[^>]+>", " ", body))).strip()


def _load() -> dict:
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _save(d: dict) -> None:
    DATA.mkdir(exist_ok=True)
    STATE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def archive(site: str) -> list[dict]:
    host = SITES[site]["host"]
    posts, off = {}, 0
    while True:
        page = json.loads(_curl(f"https://{host}/api/v1/archive?sort=new&offset={off}&limit=20") or b"[]")
        if not page:
            break
        for p in page:
            posts[p["id"]] = {"id": p["id"], "slug": p["slug"], "title": p["title"], "subtitle": p.get("subtitle") or "",
                              "date": (p.get("post_date") or "")[:10], "url": p.get("canonical_url"),
                              "paid": p.get("audience") == "only_paid", "type": p.get("type") or "newsletter"}
        off += 20
    return sorted(posts.values(), key=lambda p: p["date"], reverse=True)  # newest first


def body(site: str, slug: str) -> str:
    d = json.loads(_curl(f"https://{SITES[site]['host']}/api/v1/posts/{slug}"))
    return _text(d.get("body_html") or d.get("truncated_body_text") or d.get("description") or "")


PROMPT = """你是使用者的研究助理。以下是 {name}（{author}）的數篇文章內容（付費文只有公開的開頭）。
請逐篇用**你自己的話**以繁體中文（台灣用語）整理重點，給一位想吸收高品質商業與科技觀點的讀者。
規則：不要翻譯或改寫原文段落，不要長篇引用（真的需要引用時每句不超過 15 個英文字，最多一句）；
寫具體的論點、框架、數字與例子，不要空話。付費文只根據看得到的部分寫，不要猜測看不到的內容。不要使用任何工具。

每篇輸出：
- title_zh：中文標題
- one_line：一句話說清楚這篇的核心主張（50 字內）
- points：3–5 個重點，每點一句、具體
- takeaway：讀者可以怎麼用或該記住什麼（一句）
- concepts：2–5 個關鍵概念或框架（名詞即可）
- tags：2–4 個英文小寫主題標籤（例如 ai、strategy、growth、product、fintech、crypto、venture、hiring）

最後只輸出一個 ```json 區塊：
{{"items": [{{"id": "照抄", "title_zh": "", "one_line": "", "points": [], "takeaway": "", "concepts": [], "tags": []}}]}}

{body}"""


async def _summarise(site: str, batch: list[dict]) -> dict:
    s = SITES[site]
    text = "\n\n".join(f"=== id: {p['id']}｜{p['date']}｜{p['title']}｜{p['subtitle']}"
                       f"{'｜付費文（只有開頭）' if p['paid'] else ''} ===\n{p['text'][:TEXT_CAP]}" for p in batch)
    out, err = "", None
    async for evt in agents.run_agent("claude", PROMPT.format(name=s["name"], author=s["author"], body=text),
                                      model="sonnet", readonly=True):
        if evt["type"] == "_finished":
            out, err = evt["text"] or out, evt["error"]
    if not out:
        raise RuntimeError(err or "AI 沒有回應")
    import hardknow  # its JSON parser copes with stray backslashes
    return {str(i.get("id")): i for i in hardknow._parse(out).get("items") or []}


def _safe(s: str) -> str:
    return re.sub(r'[\\/:*?"<>|#\[\]^]', " ", s).strip()[:90] or "untitled"


def _write(site: str, p: dict, s: dict) -> str:
    meta = SITES[site]
    path = f"{ROOT}/{meta['name']}/{p['date']} {_safe(p['title'])}.md"
    if (vault.VAULT / path).exists():
        return path
    kind = "Podcast" if p["type"] == "podcast" else "文章"
    tags = [meta["tag"], *[re.sub(r"[^a-z0-9/\-]", "", str(t).lower()) for t in s.get("tags") or []]]
    body = (f"# {s.get('title_zh') or p['title']}\n\n> {s.get('one_line', '')}\n\n"
            f"原文：[{p['title']}]({p['url']})｜{meta['name']}｜{p['date']}｜{kind}"
            + ("｜付費文，摘要只根據公開段落" if p["paid"] else "") + "\n\n"
            + "## 重點\n" + "\n".join(f"- {x}" for x in s.get("points") or []) + "\n\n"
            + f"## 可以怎麼用\n{s.get('takeaway', '')}\n\n"
            + "## 關鍵概念\n" + "、".join(str(c) for c in s.get("concepts") or []) + "\n\n"
            + "_AI 摘要，非原文；細節請讀原文。_\n")
    vault.create_note(path, body, tags=[t for t in dict.fromkeys(tags) if t], note_type="source", source=p["url"])
    return path


def _commit(msg: str) -> None:
    subprocess.run(["git", "add", "--", ROOT], cwd=vault.VAULT, capture_output=True)
    subprocess.run(["git", "commit", "-q", "-m", msg, "--", ROOT], cwd=vault.VAULT, capture_output=True)


async def run(site: str, limit: int | None, workers: int) -> None:
    st = _load()
    done = st.setdefault(site, {})
    posts = [p for p in archive(site) if str(p["id"]) not in done]
    if limit:
        posts = posts[:limit]
    print(f"{SITES[site]['name']}: {len(posts)} to go ({len(done)} done)", flush=True)
    sem = asyncio.Semaphore(workers)
    lock = asyncio.Lock()
    count = 0

    async def one(batch):
        nonlocal count
        async with sem:
            for p in batch:
                try:
                    p["text"] = await asyncio.to_thread(body, site, p["slug"])
                except Exception:  # noqa: BLE001
                    p["text"] = p["subtitle"]
            sums = None
            for attempt in range(4):  # failures are usually rate limits: back off and retry
                try:
                    sums = await _summarise(site, batch)
                    break
                except Exception as e:  # noqa: BLE001 — after the last try, skip; the next run retries it
                    print(f"  batch failed (try {attempt + 1}):", str(e)[:120], flush=True)
                    await asyncio.sleep(60 * (attempt + 1))
            if not sums:
                return
            async with lock:
                for p in batch:
                    s = sums.get(str(p["id"]))
                    if s:
                        done[str(p["id"])] = _write(site, p, s)
                        count += 1
                _save(st)
                print(f"  {count}/{len(posts)}  {batch[-1]['date']}", flush=True)
                if count % 50 < BATCH:
                    _commit(f"agent: {datetime.now():%Y-%m-%d %H:%M} ({SITES[site]['name']} 摘要 {len(done)} 篇)")

    await asyncio.gather(*(one(posts[i:i + BATCH]) for i in range(0, len(posts), BATCH)))
    _commit(f"agent: {datetime.now():%Y-%m-%d %H:%M} ({SITES[site]['name']} 摘要 {len(done)} 篇)")
    print(f"{SITES[site]['name']}: finished, {len(done)} total", flush=True)


def status() -> dict:
    st = _load()
    return {k: {"name": v["name"], "done": len(st.get(k, {}))} for k, v in SITES.items()}


if __name__ == "__main__":
    args = sys.argv[1:]
    which = args[0] if args and not args[0].startswith("--") else "all"
    lim = int(args[args.index("--limit") + 1]) if "--limit" in args else None
    w = int(args[args.index("--workers") + 1]) if "--workers" in args else 3
    for name in (SITES if which == "all" else [which]):
        asyncio.run(run(name, lim, w))
