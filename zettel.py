"""卡片盒 (Zettelkasten): the user's permanent notes — one idea per card, each linked to others.

Cards live in 卡片盒/ (a user folder: the AI never writes cards, it only suggests links and asks
questions). A card is  "<id> <claim>.md"  with id = YYYYMMDDHHMM. Every card after the first must
link to at least one existing card, so the box grows as a network rather than a pile.

Link suggestions are local and instant (keyword overlap with cards, the user's notes, and the AI Wiki);
"AI 找連結" re-ranks those candidates with reasons and asks one question about the draft.
"""

import re
from collections import Counter
from datetime import datetime
from pathlib import Path

import frontmatter

import server as vault

FOLDER = "卡片盒"
LINK = re.compile(r"\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]")
SEARCH_ROOTS = [FOLDER, "30-Resources", "00-Inbox", "20-Areas", "10-Projects", "MOC", "AI/Wiki"]


def _root() -> Path:
    return vault.VAULT / FOLDER


def _title_of(stem: str) -> tuple[str, str]:
    m = re.match(r"(\d{12})\s+(.*)", stem)
    return (m.group(1), m.group(2)) if m else ("", stem)


def cards() -> list[dict]:
    root = _root()
    out = []
    for p in sorted(root.glob("*.md")) if root.exists() else []:
        try:
            post = frontmatter.load(p)
        except Exception:  # noqa: BLE001
            continue
        cid, claim = _title_of(p.stem)
        links = sorted({l.strip() for l in LINK.findall(post.content)})
        out.append({"path": f"{FOLDER}/{p.name}", "stem": p.stem, "id": cid, "title": claim,
                    "links": links, "source": post.get("source") or "", "words": len(re.sub(r"\s", "", post.content)),
                    "mtime": p.stat().st_mtime, "body": post.content})
    stems = {c["stem"] for c in out}
    back: dict[str, list[str]] = {c["stem"]: [] for c in out}
    for c in out:
        for l in c["links"]:
            if l in back:
                back[l].append(c["stem"])
    for c in out:
        c["backlinks"] = back[c["stem"]]
        c["card_links"] = [l for l in c["links"] if l in stems]
    return out


def view() -> dict:
    cs = cards()
    for c in cs:
        c.pop("body", None)
    orphans = [c["stem"] for c in cs if not c["card_links"] and not c["backlinks"]]
    hubs = sorted(cs, key=lambda c: len(c["backlinks"]) + len(c["card_links"]), reverse=True)[:5]
    return {"cards": sorted(cs, key=lambda c: c["id"] or c["stem"], reverse=True), "orphans": orphans,
            "hubs": [h["stem"] for h in hubs if h["backlinks"] or h["card_links"]], "folder": FOLDER}


def read(stem: str) -> dict:
    c = next((c for c in cards() if c["stem"] == stem), None)
    if not c:
        raise ValueError("找不到這張卡片")
    return c


# ---------- writing ----------

def _safe(s: str) -> str:
    return re.sub(r'[\\/:*?"<>|#\[\]^]', " ", s).strip()[:70]


def new_id() -> str:
    cid = datetime.now().strftime("%Y%m%d%H%M")
    taken = {c["id"] for c in cards()}
    while cid in taken:  # two cards in the same minute
        cid = str(int(cid) + 1)
    return cid


def save(claim: str, body: str, links: list[str], source: str = "", stem: str | None = None) -> dict:
    claim = claim.strip()
    if not claim:
        raise ValueError("先寫下這張卡的主張（一句話）")
    links = [l.strip() for l in links if l.strip()]
    existing = cards()
    if not links and existing and not stem:
        raise ValueError("卡片盒的關鍵是連結：至少連到一張已有的筆記或卡片")
    link_block = "\n".join(f"- [[{l}]]" for l in dict.fromkeys(links))
    text = f"# {claim}\n\n{body.strip()}\n\n## 連結\n{link_block}\n"
    if stem:
        p = _root() / f"{stem}.md"
        if not p.exists():
            raise ValueError("找不到這張卡片")
        post = frontmatter.load(p)
        post.content = text
        if source:
            post["source"] = source
        p.write_text(frontmatter.dumps(post) + "\n", encoding="utf-8")
        return read(stem)
    cid = new_id()
    stem = f"{cid} {_safe(claim)}"
    vault.create_note(f"{FOLDER}/{stem}.md", text, tags=["卡片"], note_type="permanent", source=source)
    return read(stem)


# ---------- link suggestions ----------

def _terms(text: str) -> Counter:
    text = text.lower()
    words = re.findall(r"[a-z][a-z0-9\-]{2,}", text)
    cjk = re.findall(r"[一-鿿぀-ヿ]+", text)
    grams = [run[i:i + 2] for run in cjk for i in range(len(run) - 1)]
    stop = {"一個", "我們", "可以", "這個", "因為", "所以", "就是", "沒有", "什麼", "如果", "但是", "自己", "the", "and", "for", "that", "with"}
    return Counter(t for t in words + grams if t not in stop)


def _corpus() -> list[dict]:
    out = []
    for root in SEARCH_ROOTS:
        base = vault.VAULT / root
        for p in base.rglob("*.md") if base.exists() else []:
            rel = p.relative_to(vault.VAULT).as_posix()
            if rel in ("AI/Wiki/index.md", "AI/Wiki/log.md", "10-Projects/Vault Agent 改進清單.md"):
                continue
            try:
                text = p.read_text(encoding="utf-8")
            except OSError:
                continue
            kind = "卡片" if root == FOLDER else "Wiki" if root.startswith("AI/") else "我的筆記"
            out.append({"stem": p.stem, "path": rel, "kind": kind, "text": text})
    return out


def suggest(text: str, exclude: str | None = None, limit: int = 8) -> list[dict]:
    q = _terms(text)
    if not q:
        return []
    scored = []
    for d in _corpus():
        if d["stem"] == exclude:
            continue
        t = _terms(d["stem"] + " " + d["stem"] + " " + d["text"][:4000])  # title counts double
        score = sum(min(n, t[k]) for k, n in q.items() if k in t)
        if score >= 2:  # a single shared character pair is noise
            body = re.sub(r"^---.*?---\s*", "", d["text"], flags=re.S)
            body = re.sub(r"^#.*\n", "", body).strip()
            scored.append({"stem": d["stem"], "path": d["path"], "kind": d["kind"], "score": score,
                           "snippet": re.sub(r"\s+", " ", body)[:120]})
    scored.sort(key=lambda x: (x["kind"] != "卡片", -x["score"]))  # cards first, then best matches
    return sorted(scored, key=lambda x: -x["score"] * (1.4 if x["kind"] == "卡片" else 1))[:limit]


AI_PROMPT = """這是使用者正在寫的一張卡片盒筆記（永久筆記，一張卡一個想法）。不要使用任何工具，不要改寫他的卡片。

主張：{claim}
內容：{body}

下面是知識庫裡可能相關的筆記（標題｜類型｜開頭）：
{cands}

請做兩件事：
1. 從上面挑出最值得連結的 3–5 篇（只能從清單裡挑），每篇用一句話說明「為什麼該連」：是支持、反對、延伸、舉例、還是前提。
2. 問使用者一個能讓這張卡更深入的問題（例如：它和哪個舊觀點矛盾？在什麼條件下不成立？）。

最後只輸出一個 ```json 區塊：{{"links": [{{"stem": "照抄標題", "relation": "支持|反對|延伸|例子|前提", "why": "一句話"}}], "question": "一個問題"}}"""


async def ai_suggest(claim: str, body: str, exclude: str | None = None) -> dict:
    import agents
    import hardknow  # JSON parser that copes with stray backslashes
    cands = suggest(f"{claim}\n{body}", exclude, limit=25)
    if not cands:
        return {"links": [], "question": "目前知識庫裡找不到相關的筆記。這張卡的想法是從哪裡來的？可以先寫一篇文獻筆記當它的出處。"}
    listing = "\n".join(f"- {c['stem']}｜{c['kind']}｜{c['snippet'][:80]}" for c in cands)
    text, err = "", None
    async for evt in agents.run_agent("claude", AI_PROMPT.format(claim=claim, body=body[:2000], cands=listing),
                                      model="sonnet", readonly=True):
        if evt["type"] == "_finished":
            text, err = evt["text"] or text, evt["error"]
    if not text:
        raise RuntimeError(err or "AI 沒有回應")
    j = hardknow._parse(text)
    valid = {c["stem"]: c for c in cands}
    links = [{**valid[l["stem"]], "relation": str(l.get("relation", "")), "why": str(l.get("why", ""))}
             for l in j.get("links") or [] if l.get("stem") in valid]
    return {"links": links, "question": str(j.get("question", ""))}
