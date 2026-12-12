"""全站搜尋 (Ctrl+K): one query across notes, cards, books, companies, cars and drinks, knowledge-map topics,
backtest symbols and saved entries. Everything is local except Taiwan company names (cached exchange data).

Notes are indexed by title and the first part of their text; the index is rebuilt at most once a minute.
"""

import re
import time

import server as vault

_index: dict = {"at": 0.0, "notes": []}
SKIP = ("AI/Skills/", "AI/Wiki/log.md", "AI/Wiki/index.md")


def _notes() -> list[dict]:
    if time.time() - _index["at"] < 60 and _index["notes"]:
        return _index["notes"]
    out = []
    for p in vault._all_notes():
        rel = str(p.relative_to(vault.VAULT)).replace("\\", "/")
        if rel.startswith(SKIP):
            continue
        try:
            head = p.read_text(encoding="utf-8", errors="ignore")[:1500]
        except OSError:
            continue
        head = re.sub(r"(?s)^---.*?---", "", head)
        out.append({"path": rel, "title": re.sub(r"^\d{12}\s+", "", p.stem), "text": head.lower(), "mtime": p.stat().st_mtime})
    _index.update(at=time.time(), notes=out)
    return out


def _kind(path: str) -> str:
    if path.startswith("卡片盒/"):
        return "卡片"
    if path.startswith("Daily/"):
        return "日記"
    if path.startswith("AI/Wiki/"):
        return "Wiki"
    if path.startswith("AI/來源摘要/"):
        return "摘要"
    if path.startswith("AI/"):
        return "AI"
    return "筆記"


def _score(q: str, low: str, *names: str) -> float:
    """3 exact, 2.5 prefix, 2 contains — for an entity's name(s)."""
    best = 0.0
    for n in names:
        n2 = n.lower()
        best = max(best, 3 if n2 == low else 2.5 if n2.startswith(low) else 2 if low in n2 or q in n else 0)
    return best


def search(q: str, limit: int = 40) -> list[dict]:
    q = q.strip()
    if not q:
        return []
    low = q.lower()
    out: list[dict] = []

    # notes and cards: title hits first, then text hits; user notes before AI pages
    hits = []
    for n in _notes():
        t = n["title"].lower()
        score = 3 if t == low else 2.4 if t.startswith(low) else 1.8 if low in t else 0.5 if low in n["text"] else 0
        if score:
            mine = 0 if n["path"].startswith("AI/") else 0.3  # the user's own notes rank above AI pages
            hits.append((score + mine, n))
    hits.sort(key=lambda x: (-x[0], -x[1]["mtime"]))
    for sc, n in hits[:15]:
        out.append({"score": sc, "group": _kind(n["path"]), "title": n["title"], "sub": n["path"], "action": "note", "target": n["path"]})

    # books
    try:
        import books
        for b in books.view()["books"]:
            sc = _score(q, low, b["title"], b.get("author") or "")
            if sc:
                out.append({"score": sc, "group": "書架", "title": f"《{b['title']}》", "sub": f"{b.get('author') or ''} · {books.STATUSES[b['status']]}",
                            "action": "route", "target": "#/books"})
    except Exception:  # noqa: BLE001
        pass

    # knowledge-map topics (science, cars, drinks)
    try:
        import curriculum
        for domain, label, route in (("science", "書庫", "#/hardknow"), ("car", "汽車知識", "#/carknow"), ("drink", "酒類知識", "#/drinkknow")):
            for t in curriculum.topics(domain):
                sc = _score(q, low, t["id"])
                if sc:
                    out.append({"score": sc, "group": "知識主題", "title": t["id"], "sub": f"{label} · {t['field']} · {t['area']}", "action": "route", "target": route})
    except Exception:  # noqa: BLE001
        pass

    # cars and drinks: catalog labels and English titles
    try:
        import hobby
        for domain, route, label in (("car", "#/cars", "車款"), ("drink", "#/drinks", "酒款")):
            for g, items in hobby.CATALOG[domain].items():
                for title, zh in items:
                    sc = _score(q, low, title, zh)
                    if sc:
                        out.append({"score": sc, "group": label, "title": zh if zh != title else title, "sub": f"{title} · {g}", "action": "route",
                                    "target": f"{route}/{title}"})
    except Exception:  # noqa: BLE001
        pass

    # Taiwan companies (local cache) and the backtest symbols
    try:
        import company
        for code, (board, p) in company._tw_profiles().items():
            short = company._pick(p, "公司簡稱", "CompanyAbbreviation")
            if q == code or (len(q) >= 2 and q in short):
                out.append({"score": 3 if q in (code, short) else 2.6, "group": "公司", "title": f"{code} {short}", "sub": f"台股{board}", "action": "route", "target": f"#/company/tw:{code}"})
        import quant
        for sym, name in quant.POPULAR:
            sc = _score(q, low, sym, name)
            if not sym.endswith((".TW", ".TWO")) and sc:
                out.append({"score": sc, "group": "公司", "title": f"{sym} {name}", "sub": "策略回測", "action": "route", "target": "#/quant"})
    except Exception:  # noqa: BLE001
        pass

    out.sort(key=lambda r: -r.pop("score"))
    seen, uniq = set(), []
    for r in out:
        k = (r["group"], r["title"])
        if k not in seen:
            seen.add(k)
            uniq.append(r)
    return uniq[:limit]



def warm() -> None:
    """Build the note index ahead of the first Ctrl+K."""
    _notes()
